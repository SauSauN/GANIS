/*
 * Arcs de saison (série) : quelles intrigues avancent dans quel épisode.
 *
 * Les intrigues sont les trames du module Trame, et un événement avance
 * dans un épisode quand il est « raconté dans » une scène de cet épisode
 * (ou dans l'épisode lui-même). La grille ne fait que montrer ces liens :
 * on crée les trames et les événements dans la Trame, on les relie aux
 * scènes depuis leur fiche.
 */

import type { PlotData, PlotEvent, PlotLane } from "@/lib/plotTypes";
import { buildStructureTree, flattenVisible } from "@/lib/structure";
import type { StructureNode } from "@/types";

export interface SeasonArcRow {
  lane: PlotLane;
  /** Événements de la trame dans chaque épisode (même ordre que `episodes`). */
  cells: PlotEvent[][];
  /** Épisodes où la trame n'avance pas, entre son premier et son dernier épisode. */
  gaps: number;
}

export interface SeasonArcGrid {
  episodes: StructureNode[];
  rows: SeasonArcRow[];
  /** Événements de la saison racontés nulle part (ou hors des épisodes). */
  unplaced: number;
}

/** Épisode (nœud du niveau `episodeLevel`) qui contient ce nœud, ou lui-même. */
function episodeOf(byId: Map<string, StructureNode>, nodeId: string, episodeLevel: number): StructureNode | null {
  let current = byId.get(nodeId);
  while (current && current.level > episodeLevel) current = current.parentId ? byId.get(current.parentId) : undefined;
  return current?.level === episodeLevel ? current : null;
}

/** Saison (nœud du niveau juste au-dessus des épisodes) d'un épisode ; `null` : pas de saisons. */
export function seasonOf(byId: Map<string, StructureNode>, episode: StructureNode, episodeLevel: number): StructureNode | null {
  if (episodeLevel === 0) return null;
  let current = episode.parentId ? byId.get(episode.parentId) : undefined;
  while (current && current.level > episodeLevel - 1) current = current.parentId ? byId.get(current.parentId) : undefined;
  return current?.level === episodeLevel - 1 ? current : null;
}

/**
 * Grille des arcs d'une saison (`seasonId` : `null` pour une série sans
 * saisons ou les épisodes hors saison). Les trames masquées sont ignorées ;
 * une trame qui n'avance dans aucun épisode de la saison n'a pas de ligne.
 */
export function seasonArcGrid(nodes: StructureNode[], episodeLevel: number, plot: PlotData, seasonId: string | null): SeasonArcGrid {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ordered = flattenVisible(buildStructureTree(nodes), new Set());
  const episodes = ordered.filter((node) => node.level === episodeLevel && (seasonOf(byId, node, episodeLevel)?.id ?? null) === seasonId);
  const column = new Map(episodes.map((episode, index) => [episode.id, index]));

  const rows: SeasonArcRow[] = [];
  let unplaced = 0;
  for (const lane of plot.lanes) {
    if (lane.hidden) continue;
    const cells: PlotEvent[][] = episodes.map(() => []);
    for (const event of plot.events) {
      if (event.laneId !== lane.id) continue;
      const episode = event.nodeId ? episodeOf(byId, event.nodeId, episodeLevel) : null;
      const index = episode ? column.get(episode.id) : undefined;
      if (index !== undefined) cells[index].push(event);
      else if (!episode) unplaced += 1;
    }
    const used = cells.map((list, index) => (list.length ? index : -1)).filter((index) => index >= 0);
    if (!used.length) continue;
    const span = used[used.length - 1] - used[0] + 1;
    rows.push({ lane, cells, gaps: span - used.length });
  }
  // La trame principale d'abord, les autres dans l'ordre du plateau.
  rows.sort((a, b) => Number(b.lane.main) - Number(a.lane.main));
  return { episodes, rows, unplaced };
}
