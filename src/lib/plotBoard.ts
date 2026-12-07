/** Trame : plateau (trames, moments, cases, liens, mise en avant) (voir `plot.ts`). */

import { clamp } from "./plotClean";
import { MAX_ROW, MIN_ROW, PAST_MIN_ROWS, type PlotData, type PlotEvent } from "./plotTypes";

// ----------------------------------------------------------------------------
// Plateau
// ----------------------------------------------------------------------------

export const visibleLanes = (data: PlotData) => data.lanes.filter((lane) => !lane.hidden);
export const laneOf = (data: PlotData, id: string) => data.lanes.find((lane) => lane.id === id);
export const eventOf = (data: PlotData, id: string) => data.events.find((event) => event.id === id);
export const linkOf = (data: PlotData, id: string) => data.links.find((link) => link.id === id);

/**
 * Événement à montrer quand on ouvre le panneau sans rien de choisi : le
 * premier de la trame principale (le plus haut sur le plateau), sinon le
 * premier des autres pistes affichées, dans leur ordre ; aucun s'il n'y en a pas.
 */
export function firstPlotEvent(data: PlotData): PlotEvent | null {
  const lanes = visibleLanes(data);
  const firstIn = (laneIds: string[]) => {
    let best: PlotEvent | null = null;
    for (const event of data.events) {
      const column = laneIds.indexOf(event.laneId);
      if (column < 0) continue;
      const bestColumn = best ? laneIds.indexOf(best.laneId) : 0;
      if (!best || event.row < best.row || (event.row === best.row && column < bestColumn)) best = event;
    }
    return best;
  };
  return firstIn(lanes.filter((lane) => lane.main).map((lane) => lane.id)) ?? firstIn(lanes.map((lane) => lane.id));
}
export const laneIndex = (data: PlotData, id: string) => data.lanes.findIndex((lane) => lane.id === id);

/** Nombre de lignes affichées : au moins 8, et deux de marge sous le dernier moment utilisé. */
export function rowsCount(data: PlotData): number {
  let max = 8;
  for (const event of data.events) max = Math.max(max, event.row + 1);
  for (const dict of [data.acts, data.tension, data.rowLabels]) {
    for (const key of Object.keys(dict)) max = Math.max(max, Number(key) + 1);
  }
  return max + 2;
}

/**
 * Nombre de lignes de passé affichées au-dessus du début de l'histoire :
 * au moins `PAST_MIN_ROWS`, et deux de marge au-dessus du moment le plus
 * ancien utilisé.
 */
export function pastRowsCount(data: PlotData): number {
  let min = 0;
  for (const event of data.events) min = Math.min(min, event.row);
  for (const dict of [data.acts, data.tension, data.rowLabels]) {
    for (const key of Object.keys(dict)) min = Math.min(min, Number(key));
  }
  return Math.max(PAST_MIN_ROWS, -min + 2);
}

/**
 * Numéro affiché d'un moment : 1, 2, 3… pour l'histoire principale,
 * −1, −2… pour le passé narratif (−1 juste avant le début).
 */
export function momentNumber(row: number): string {
  return row >= 0 ? String(row + 1) : `\u2212${-row}`;
}

/** Moment saisi par l'auteur (1, 2… ou -1, -2…) ; `null` si invalide (0, vide). */
export function rowFromMoment(value: string): number | null {
  const n = Number.parseInt(value.replace("\u2212", "-"), 10);
  if (!Number.isFinite(n) || n === 0) return null;
  return clamp(n > 0 ? n - 1 : n, MIN_ROW, MAX_ROW);
}

export function occupant(data: PlotData, laneId: string, row: number, exceptId?: string): PlotEvent | undefined {
  return data.events.find((event) => event.laneId === laneId && event.row === row && event.id !== exceptId);
}

/**
 * Place un événement dans une case ; ceux qui l'occupaient s'écartent d'un
 * moment, en cascade, en s'éloignant du début de l'histoire : vers le bas
 * dans l'histoire principale, vers le haut (plus loin dans le passé) dans
 * le passé narratif. Le début de l'histoire ne bouge donc jamais. Modifie
 * `data`.
 */
export function placeEvent(data: PlotData, event: PlotEvent, laneId: string, row: number) {
  row = clamp(Math.round(row), MIN_ROW, MAX_ROW);
  const step = row < 0 ? -1 : 1;
  const bump = (r: number) => {
    const other = occupant(data, laneId, r, event.id);
    if (other) {
      bump(r + step);
      other.row = r + step;
    }
  };
  bump(row);
  event.laneId = laneId;
  event.row = row;
}

function shiftDict<T>(dict: Record<number, T>, from: number, delta: number): Record<number, T> {
  const out: Record<number, T> = {};
  for (const [key, value] of Object.entries(dict)) {
    const row = Number(key);
    out[row >= from ? row + delta : row] = value;
  }
  return out;
}

/** Insère (`delta` = 1) ou retire (`delta` = -1) un moment à partir de `from`. Modifie `data`. */
export function shiftRows(data: PlotData, from: number, delta: number) {
  for (const event of data.events) if (event.row >= from) event.row += delta;
  data.rowLabels = shiftDict(data.rowLabels, from, delta);
  data.acts = shiftDict(data.acts, from, delta);
  data.tension = shiftDict(data.tension, from, delta);
}

/** Décale de `delta` les moments du passé jusqu'à `upTo` inclus. Modifie `data`. */
function shiftPast(data: PlotData, upTo: number, delta: number) {
  const move = <T>(dict: Record<number, T>) => {
    const out: Record<number, T> = {};
    for (const [key, value] of Object.entries(dict)) {
      const row = Number(key);
      out[row <= upTo ? row + delta : row] = value;
    }
    return out;
  };
  for (const event of data.events) if (event.row <= upTo) event.row += delta;
  data.rowLabels = move(data.rowLabels);
  data.acts = move(data.acts);
  data.tension = move(data.tension);
}

/**
 * Insère un moment vide juste avant ou juste après `row` et renvoie sa
 * place. Dans l'histoire principale, ce qui suit descend ; dans le passé,
 * ce qui précède remonte : le début de l'histoire (moment 0) reste fixe.
 * Modifie `data`.
 */
export function insertMoment(data: PlotData, row: number, side: "before" | "after"): number {
  if (side === "before") {
    if (row >= 0) {
      shiftRows(data, row, 1);
      return row;
    }
    // Dans le passé : nouveau moment juste au-dessus, plus ancien.
    shiftPast(data, row - 1, -1);
    return row - 1;
  }
  if (row >= 0) {
    shiftRows(data, row + 1, 1);
    return row + 1;
  }
  shiftPast(data, row, -1);
  return row;
}

/**
 * Retire un moment (vide) : dans l'histoire principale, ce qui suit
 * remonte ; dans le passé, ce qui précède se rapproche du début. Modifie
 * `data`.
 */
export function removeMoment(data: PlotData, row: number) {
  delete data.rowLabels[row];
  delete data.acts[row];
  delete data.tension[row];
  if (row >= 0) shiftRows(data, row + 1, -1);
  else shiftPast(data, row - 1, 1);
}

/** Événements atteints en suivant les liens (vers l'aval ou vers l'amont). */
export function reach(data: PlotData, id: string, direction: "out" | "in"): string[] {
  const seen = new Set<string>([id]);
  const stack = [id];
  const out: string[] = [];
  while (stack.length) {
    const current = stack.pop()!;
    for (const link of data.links) {
      const a = direction === "out" ? link.from : link.to;
      const b = direction === "out" ? link.to : link.from;
      if (a === current && !seen.has(b)) {
        seen.add(b);
        out.push(b);
        stack.push(b);
      }
    }
  }
  return out;
}

export type PlotSelection = { type: "event"; id: string } | { type: "link"; id: string } | { type: "lane"; id: string } | { type: "row"; id: number } | null;

/** Ce qui reste net quand un événement ou un lien est choisi (le reste s'estompe). */
export function computeFocus(data: PlotData, selection: PlotSelection): { nodes: Set<string>; links: Set<string> } | null {
  if (!selection) return null;
  if (selection.type === "event") {
    const nodes = new Set<string>([selection.id]);
    const links = new Set<string>();
    for (const direction of ["out", "in"] as const) {
      const seen = new Set<string>([selection.id]);
      const stack = [selection.id];
      while (stack.length) {
        const current = stack.pop()!;
        for (const link of data.links) {
          const a = direction === "out" ? link.from : link.to;
          const b = direction === "out" ? link.to : link.from;
          if (a === current) {
            links.add(link.id);
            nodes.add(b);
            if (!seen.has(b)) {
              seen.add(b);
              stack.push(b);
            }
          }
        }
      }
    }
    return { nodes, links };
  }
  if (selection.type === "link") {
    const link = linkOf(data, selection.id);
    if (!link) return null;
    return { nodes: new Set([link.from, link.to]), links: new Set([link.id]) };
  }
  return null;
}
