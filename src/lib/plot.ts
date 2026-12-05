/*
 * Trame du projet : plateau vertical des intrigues parallèles.
 *
 * - une colonne par trame (intrigue principale, intrigues parallèles,
 *   trame d'un personnage, passé…) ;
 * - une ligne par moment de l'histoire, le temps s'écoule vers le bas ;
 *   le moment 0 est le début de l'histoire principale, les moments
 *   négatifs forment le passé narratif (flash-back, souvenirs, événements
 *   antérieurs), affiché au-dessus du début ;
 * - des événements dans les cases, reliés par des liens de cause à effet
 *   (impact, influence, croisement) ;
 * - des actes, une courbe de tension, un ordre de lecture, des questions
 *   à régler, des mystères et leurs indices.
 *
 * Les événements sont reliés aux autres tables du projet : personnages
 * présents et point de vue, lieu, élément du découpage (chapitre, scène…),
 * notes. Ces liens sont des identifiants : un élément supprimé est ignoré
 * tant qu'il n'existe pas (il revient s'il est restauré depuis la corbeille).
 *
 * Ce fichier ne contient que des fonctions pures (testées) ; l'état et
 * l'enregistrement sont dans `stores/plotStore.ts`. Il réexporte ses
 * sous-modules : types et constantes (`plotTypes.ts`), calendrier et frise
 * (`plotTime.ts`), plateau (`plotBoard.ts`) ; on importe toujours `@/lib/plot`.
 */

import { eventOf, laneIndex, laneOf, momentNumber, reach } from "./plotBoard";
import { clamp, COLOR, idOrNull, ids, MAX_TITLE, str } from "./plotClean";
import { timelineOf, yearsOf } from "./plotTime";
import {
  LINK_KINDS,
  MAX_ROW,
  MIN_ROW,
  MYSTERY_STATUSES,
  newId,
  PLOT_PALETTE,
  STATUS_ORDER,
  type MysteryStatus,
  type PlotCustomTemplate,
  type PlotData,
  type PlotEntryRef,
  type PlotEvent,
  type PlotLane,
  type PlotLink,
  type PlotLinkKind,
  type PlotStatus,
} from "./plotTypes";

export * from "./plotTypes";
export * from "./plotTime";
export * from "./plotBoard";

const ENTRY_KINDS: ReadonlySet<string> = new Set(["item", "species", "faction", "people", "magic"]);

/** Fiches du monde d'un événement enregistré : sortes connues, sans doublon, 50 au plus. */
function cleanEntries(value: unknown): PlotEntryRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: PlotEntryRef[] = [];
  for (const item of value) {
    const ref = (item ?? {}) as Record<string, unknown>;
    if (typeof ref.kind !== "string" || !ENTRY_KINDS.has(ref.kind) || typeof ref.id !== "string" || !ref.id) continue;
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: ref.kind as PlotEntryRef["kind"], id: ref.id });
    if (out.length >= 50) break;
  }
  return out;
}

// ----------------------------------------------------------------------------
// Création et lecture
// ----------------------------------------------------------------------------

/** Trame vide : une seule trame, principale. */
export function blankPlot(mainName: string): PlotData {
  return {
    version: 1,
    lanes: [{ id: newId(), name: mainName, color: PLOT_PALETTE[0], main: true, hidden: false, characterId: null }],
    events: [],
    links: [],
    rowLabels: {},
    acts: {},
    tension: {},
    readingOrder: [],
    readingFollowsStructure: true,
    questions: [],
    mysteries: [],
    clues: [],
    goal: 0,
    templates: [],
    sceneOrder: {},
    eras: [],
    yearLabel: "",
    timePrecision: "year",
  };
}

/** Étiquettes : sans doublon (accents et majuscules ignorés), sans vide. */
export function cleanTags(values: unknown): string[] {
  const list = Array.isArray(values) ? values : typeof values === "string" ? values.split(",") : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of list) {
    if (typeof value !== "string") continue;
    const tag = value.trim().slice(0, 60);
    const key = fold(tag);
    if (tag && !seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

function dict<T>(value: unknown, read: (v: unknown) => T | undefined): Record<number, T> {
  const out: Record<number, T> = {};
  if (value && typeof value === "object") {
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const row = Number.parseInt(key, 10);
      const v = read(raw);
      if (Number.isFinite(row) && row >= MIN_ROW && row <= MAX_ROW && v !== undefined) out[row] = v;
    }
  }
  return out;
}

/**
 * Trame lisible et cohérente à partir de n'importe quel JSON (document
 * enregistré, version restaurée…). Un document vide donne une trame vide.
 */
export function normalizePlot(raw: unknown, mainName: string): PlotData {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Jamais enregistrée : une trame principale pour commencer. Une liste vide
  // enregistrée est respectée (l'auteur a supprimé toutes les trames).
  if (!Array.isArray(o.lanes)) return { ...blankPlot(mainName), ...keepExtras(o) };
  const rawLanes: unknown[] = o.lanes;

  const seenLanes = new Set<string>();
  const lanes: PlotLane[] = [];
  rawLanes.forEach((value, index) => {
    const l = (value ?? {}) as Record<string, unknown>;
    let id = idOrNull(l.id) ?? newId();
    if (seenLanes.has(id)) id = newId();
    seenLanes.add(id);
    lanes.push({
      id,
      name: str(l.name, 80) || mainName,
      color: typeof l.color === "string" && COLOR.test(l.color) ? l.color : PLOT_PALETTE[index % PLOT_PALETTE.length],
      main: l.main === true,
      hidden: l.hidden === true,
      characterId: idOrNull(l.characterId),
    });
  });
  // Une seule trame principale, au moins une trame visible.
  let found = false;
  for (const lane of lanes) {
    if (lane.main && found) lane.main = false;
    if (lane.main) found = true;
  }
  if (!found && lanes.length) lanes[0].main = true;
  if (lanes.length && lanes.every((lane) => lane.hidden)) lanes[0].hidden = false;

  const laneIds = new Set(lanes.map((lane) => lane.id));
  const occupied = new Set<string>();
  const seenEvents = new Set<string>();
  const events: PlotEvent[] = [];
  for (const value of Array.isArray(o.events) ? o.events : []) {
    const e = (value ?? {}) as Record<string, unknown>;
    const laneId = typeof e.laneId === "string" ? e.laneId : "";
    if (!laneIds.has(laneId)) continue;
    let id = idOrNull(e.id) ?? newId();
    if (seenEvents.has(id)) id = newId();
    seenEvents.add(id);
    let row = clamp(Number.parseInt(String(e.row), 10) || 0, MIN_ROW, MAX_ROW);
    // Case déjà prise (document abîmé) : on s'éloigne du début de l'histoire.
    while (occupied.has(`${laneId}:${row}`)) row += row < 0 ? -1 : 1;
    occupied.add(`${laneId}:${row}`);
    events.push({
      id,
      laneId,
      row,
      title: str(e.title, MAX_TITLE),
      note: str(e.note),
      pivot: e.pivot === true,
      status: STATUS_ORDER.includes(e.status as PlotStatus) ? (e.status as PlotStatus) : "idea",
      tags: cleanTags(e.tags),
      characterIds: ids(e.characterIds),
      povId: idOrNull(e.povId),
      locationId: idOrNull(e.locationId),
      entries: cleanEntries(e.entries),
      nodeId: idOrNull(e.nodeId),
      alsoNodeIds: ids(e.alsoNodeIds)
        .filter((x) => x !== idOrNull(e.nodeId))
        .slice(0, 20),
      noteIds: ids(e.noteIds),
      date: str(e.date, 80),
      ...yearsOf(e),
      words: clamp(Number.parseInt(String(e.words), 10) || 0, 0, 10_000_000),
    });
  }
  const eventIds = new Set(events.map((e) => e.id));

  const links: PlotLink[] = [];
  const seenPairs = new Set<string>();
  for (const value of Array.isArray(o.links) ? o.links : []) {
    const k = (value ?? {}) as Record<string, unknown>;
    const from = String(k.from ?? "");
    const to = String(k.to ?? "");
    if (!eventIds.has(from) || !eventIds.has(to) || from === to || seenPairs.has(`${from}>${to}`)) continue;
    seenPairs.add(`${from}>${to}`);
    links.push({
      id: idOrNull(k.id) ?? newId(),
      from,
      to,
      kind: LINK_KINDS.includes(k.kind as PlotLinkKind) ? (k.kind as PlotLinkKind) : "impact",
      label: str(k.label, 80),
      note: str(k.note),
    });
  }

  return {
    version: 1,
    lanes,
    events,
    links,
    rowLabels: dict(o.rowLabels, (v) => (typeof v === "string" && v.trim() ? v.slice(0, 60) : undefined)),
    acts: dict(o.acts, (v) => (typeof v === "string" && v.trim() ? v.slice(0, 80) : undefined)),
    tension: dict(o.tension, (v) => (typeof v === "number" && Number.isFinite(v) ? clamp(Math.round(v), 0, 10) : undefined)),
    readingOrder: ids(o.readingOrder).filter((id) => eventIds.has(id)),
    readingFollowsStructure: o.readingFollowsStructure !== false,
    questions: (Array.isArray(o.questions) ? o.questions : [])
      .map((value) => {
        const q = (value ?? {}) as Record<string, unknown>;
        const eventId = idOrNull(q.eventId);
        return {
          id: idOrNull(q.id) ?? newId(),
          text: str(q.text, 500),
          done: q.done === true,
          eventId: eventId && eventIds.has(eventId) ? eventId : null,
        };
      })
      .filter((q) => q.text.trim()),
    mysteries: (Array.isArray(o.mysteries) ? o.mysteries : []).map((value) => {
      const m = (value ?? {}) as Record<string, unknown>;
      const payoffEventId = idOrNull(m.payoffEventId);
      return {
        id: idOrNull(m.id) ?? newId(),
        question: str(m.question, 500),
        status: MYSTERY_STATUSES.includes(m.status as MysteryStatus) ? (m.status as MysteryStatus) : "open",
        answer: str(m.answer, 2000),
        payoff: str(m.payoff),
        payoffEventId: payoffEventId && eventIds.has(payoffEventId) ? payoffEventId : null,
      };
    }),
    goal: clamp(Number.parseInt(String(o.goal), 10) || 0, 0, 100_000_000),
    templates: templatesOf(o),
    sceneOrder: sceneOrderOf(o, events),
    ...timelineOf(o),
    ...cluesOf(o, eventIds),
  };
}

/** Ordre dans chaque scène : seulement des événements qui y sont racontés (scène principale). */
function sceneOrderOf(o: Record<string, unknown>, events: PlotEvent[]): Record<string, string[]> {
  const raw = (o.sceneOrder && typeof o.sceneOrder === "object" ? o.sceneOrder : {}) as Record<string, unknown>;
  const nodeOf = new Map(events.map((e) => [e.id, e.nodeId]));
  const out: Record<string, string[]> = {};
  for (const [nodeId, list] of Object.entries(raw)) {
    const kept = ids(list).filter((id) => nodeOf.get(id) === nodeId);
    if (kept.length) out[nodeId] = kept;
  }
  return out;
}

const MAX_TEMPLATES = 30;
const MAX_STEPS = 24;

function templatesOf(o: Record<string, unknown>): PlotCustomTemplate[] {
  return (Array.isArray(o.templates) ? o.templates : [])
    .map((value) => {
      const t = (value ?? {}) as Record<string, unknown>;
      return {
        id: idOrNull(t.id) ?? newId(),
        name: str(t.name, 80).trim(),
        steps: (Array.isArray(t.steps) ? t.steps : [])
          .map((step) => str(step, 80).trim())
          .filter(Boolean)
          .slice(0, MAX_STEPS),
      };
    })
    .filter((t) => t.name && t.steps.length)
    .slice(0, MAX_TEMPLATES);
}

/** Étapes d'un modèle de l'auteur, réparties régulièrement du début à la fin. */
export function customBeats(steps: string[]): number[] {
  const n = steps.length;
  return steps.map((_, index) => (n <= 1 ? 0 : index / (n - 1)));
}

/** Étapes saisies (une par ligne) : nettoyées, sans doublon vide. */
export function parseSteps(text: string): string[] {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
        .trim()
        .slice(0, 80),
    )
    .filter(Boolean)
    .slice(0, MAX_STEPS);
}

/** Actes actuels du plateau, dans l'ordre (pour en faire un modèle). */
export function actsInOrder(data: PlotData): string[] {
  return Object.entries(data.acts)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, name]) => name);
}

function cluesOf(o: Record<string, unknown>, eventIds: Set<string>): Pick<PlotData, "clues"> {
  const mysteryIds = new Set((Array.isArray(o.mysteries) ? o.mysteries : []).map((m) => (m as Record<string, unknown>)?.id).filter(Boolean));
  return {
    clues: (Array.isArray(o.clues) ? o.clues : [])
      .map((value) => {
        const c = (value ?? {}) as Record<string, unknown>;
        const eventId = idOrNull(c.eventId);
        const mysteryId = idOrNull(c.mysteryId);
        return {
          id: idOrNull(c.id) ?? newId(),
          text: str(c.text, 500),
          eventId: eventId && eventIds.has(eventId) ? eventId : null,
          mysteryId: mysteryId && mysteryIds.has(mysteryId) ? mysteryId : null,
        };
      })
      .filter((c) => c.text.trim()),
  };
}

/** Réglages gardés même quand la trame n'a encore aucune colonne. */
function keepExtras(o: Record<string, unknown>): Partial<PlotData> {
  return { goal: clamp(Number.parseInt(String(o.goal), 10) || 0, 0, 100_000_000), templates: templatesOf(o), ...timelineOf(o) };
}

// ----------------------------------------------------------------------------
// Mise en avant (filtres)
// ----------------------------------------------------------------------------

export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export interface PlotFilter {
  q: string;
  status: PlotStatus | "";
  characterId: string;
  tag: string;
  locationId: string;
  /** Seulement les événements racontés dans aucune scène. */
  unplaced?: boolean;
}

export const EMPTY_FILTER: PlotFilter = { q: "", status: "", characterId: "", tag: "", locationId: "" };

export const filterActive = (filter: PlotFilter) =>
  Boolean(filter.q || filter.status || filter.characterId || filter.tag || filter.locationId || filter.unplaced);

/** L'événement correspond-il à la mise en avant ? `text` : textes liés (noms des personnages, du lieu…). */
export function matchesFilter(event: PlotEvent, filter: PlotFilter, text = ""): boolean {
  if (filter.status && event.status !== filter.status) return false;
  if (filter.unplaced && event.nodeId) return false;
  if (filter.characterId && !event.characterIds.includes(filter.characterId) && event.povId !== filter.characterId) return false;
  if (filter.locationId && event.locationId !== filter.locationId) return false;
  if (filter.tag && !event.tags.some((tag) => fold(tag) === fold(filter.tag))) return false;
  if (filter.q) {
    const hay = fold([event.title, event.note, event.date, event.tags.join(" "), text].join(" "));
    if (!hay.includes(fold(filter.q))) return false;
  }
  return true;
}

/** Étiquettes utilisées, les plus fréquentes d'abord. */
export function allTags(data: PlotData): Array<{ tag: string; count: number }> {
  const map = new Map<string, { tag: string; count: number }>();
  for (const event of data.events) {
    for (const tag of event.tags) {
      const key = fold(tag);
      const entry = map.get(key) ?? { tag, count: 0 };
      entry.count++;
      map.set(key, entry);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// ----------------------------------------------------------------------------
// Ordre de lecture et parcours
// ----------------------------------------------------------------------------

/** Ordre du plan : moment par moment, puis de gauche à droite. */
export function planOrder(data: PlotData): PlotEvent[] {
  return [...data.events].sort((a, b) => a.row - b.row || laneIndex(data, a.laneId) - laneIndex(data, b.laneId));
}

/**
 * Ordre dans lequel le lecteur découvre les événements.
 * - Si l'ordre suit le découpage : les événements rangés dans un élément du
 *   découpage suivent l'ordre du plan du récit (`structureOrder` : position
 *   de chaque élément) ; ceux qui n'y sont pas rangés gardent leur place
 *   relative dans l'ordre du plan, juste après l'événement qui les précède.
 * - Sinon : l'ordre choisi à la main, complété par l'ordre du plan.
 */
export function readingOrder(data: PlotData, structureOrder: Map<string, number>): PlotEvent[] {
  const plan = planOrder(data);
  if (data.readingFollowsStructure && structureOrder.size) {
    // Rang de chaque événement : celui de son élément, sinon celui du
    // dernier événement rangé qui le précède dans le plan.
    let last = -1;
    const rank = new Map<string, number>();
    plan.forEach((event) => {
      const position = event.nodeId ? structureOrder.get(event.nodeId) : undefined;
      if (position !== undefined) last = position;
      rank.set(event.id, position ?? last + 0.5);
    });
    const inScene = (event: PlotEvent) => {
      const list = event.nodeId ? data.sceneOrder[event.nodeId] : undefined;
      const index = list ? list.indexOf(event.id) : -1;
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    return plan
      .map((event, index) => ({ event, index }))
      .sort(
        (a, b) =>
          rank.get(a.event.id)! - rank.get(b.event.id)! ||
          (a.event.nodeId && a.event.nodeId === b.event.nodeId ? inScene(a.event) - inScene(b.event) : 0) ||
          a.index - b.index,
      )
      .map((item) => item.event);
  }
  const seen = new Set<string>();
  const out: PlotEvent[] = [];
  for (const id of data.readingOrder) {
    const event = eventOf(data, id);
    if (event && !seen.has(id)) {
      seen.add(id);
      out.push(event);
    }
  }
  for (const event of plan) if (!seen.has(event.id)) out.push(event);
  return out;
}

/** Déplace un événement dans l'ordre de lecture manuel. Renvoie le nouvel ordre. */
export function moveInReadingOrder(order: string[], id: string, delta: number): string[] {
  const index = order.indexOf(id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export type TourMode = "structure" | "reading" | "lane";

export function tourList(data: PlotData, mode: TourMode, laneId: string | null, structureOrder: Map<string, number>): PlotEvent[] {
  if (mode === "reading") return readingOrder(data, structureOrder);
  if (mode === "lane") return data.events.filter((event) => event.laneId === laneId).sort((a, b) => a.row - b.row);
  return planOrder(data);
}

// ----------------------------------------------------------------------------
// Repères automatiques
// ----------------------------------------------------------------------------

export interface PlotIssue {
  /** Élément à montrer (absent : remarque générale). */
  target: { type: "event" | "lane" | "link" | "mystery"; id: string } | null;
  /** Clé de traduction (`plot:issues.*`) et valeurs. */
  key: string;
  params: Record<string, string | number>;
  severity: "info" | "warning";
}

export function computeIssues(data: PlotData, untitled: string): PlotIssue[] {
  const out: PlotIssue[] = [];
  const title = (event: PlotEvent | undefined) => event?.title.trim() || untitled;
  const main = data.lanes.find((lane) => lane.main);

  for (const event of data.events) {
    if (!event.title.trim()) {
      out.push({
        target: { type: "event", id: event.id },
        key: "untitled",
        params: { lane: laneOf(data, event.laneId)?.name ?? "", moment: momentNumber(event.row) },
        severity: "warning",
      });
    }
  }

  if (main) {
    const rows = data.events.filter((e) => e.laneId === main.id).sort((a, b) => a.row - b.row);
    for (let i = 1; i < rows.length; i++) {
      const gap = rows[i].row - rows[i - 1].row - 1;
      if (gap >= 3) {
        out.push({ target: { type: "event", id: rows[i].id }, key: "mainGap", params: { count: gap, title: title(rows[i]) }, severity: "info" });
      }
    }
  }

  for (const lane of data.lanes) {
    if (lane.main) continue;
    const events = data.events.filter((e) => e.laneId === lane.id);
    if (!events.length) continue;
    const mine = new Set(events.map((e) => e.id));
    const touching = data.links.filter((link) => mine.has(link.from) || mine.has(link.to));
    if (!touching.length) {
      out.push({ target: { type: "lane", id: lane.id }, key: "laneIsolated", params: { lane: lane.name }, severity: "warning" });
      continue;
    }
    if (!main) continue;
    let reaches = events.some((e) => reach(data, e.id, "out").some((id) => eventOf(data, id)?.laneId === main.id));
    if (!reaches) {
      reaches = touching.some((link) => {
        if (link.kind !== "meeting") return false;
        const other = eventOf(data, mine.has(link.from) ? link.to : link.from);
        return other?.laneId === main.id;
      });
    }
    if (!reaches) out.push({ target: { type: "lane", id: lane.id }, key: "laneUnreached", params: { lane: lane.name }, severity: "info" });
  }

  for (const link of data.links) {
    if (link.kind === "meeting") continue;
    const a = eventOf(data, link.from);
    const b = eventOf(data, link.to);
    if (a && b && b.row < a.row) {
      out.push({ target: { type: "link", id: link.id }, key: "backInTime", params: { title: link.label || title(a) }, severity: "info" });
    }
  }

  // Frise : un événement de l'histoire placé avant un événement du passé narratif.
  for (const later of data.events) {
    if (later.year === null || later.row < 0) continue;
    const earlier = data.events.find((e) => e.year !== null && e.row < 0 && e.laneId === later.laneId && e.year > later.year!);
    if (earlier) {
      out.push({ target: { type: "event", id: later.id }, key: "pastAfterStory", params: { title: title(later), past: title(earlier) }, severity: "warning" });
    }
  }

  for (const mystery of data.mysteries) {
    if (!data.clues.some((clue) => clue.mysteryId === mystery.id)) {
      out.push({ target: { type: "mystery", id: mystery.id }, key: "mysteryNoClue", params: { question: mystery.question || untitled }, severity: "info" });
    }
    if (mystery.status === "solved" && !mystery.answer.trim()) {
      out.push({
        target: { type: "mystery", id: mystery.id },
        key: "mysteryNoAnswer",
        params: { question: mystery.question || untitled },
        severity: "warning",
      });
    }
  }

  if (data.events.length >= 5 && !data.events.some((e) => e.pivot)) {
    out.push({ target: null, key: "noPivot", params: {}, severity: "warning" });
  }
  return out;
}

// ----------------------------------------------------------------------------
// Liens avec les autres tables du projet
// ----------------------------------------------------------------------------

/** Événements où un personnage est présent ou porte le point de vue, dans l'ordre du plan. */
export function eventsOfCharacter(data: PlotData, characterId: string): PlotEvent[] {
  return planOrder(data).filter((e) => e.characterIds.includes(characterId) || e.povId === characterId);
}

export function eventsOfLocation(data: PlotData, locationId: string): PlotEvent[] {
  return planOrder(data).filter((e) => e.locationId === locationId);
}

/** Événements où apparaît une fiche du monde (objet, faction…), dans l'ordre du plan. */
export function eventsOfEntry(data: PlotData, kind: PlotEntryRef["kind"], id: string): PlotEvent[] {
  return planOrder(data).filter((e) => e.entries.some((ref) => ref.kind === kind && ref.id === id));
}

/** Événements racontés dans un élément (scène principale), dans l'ordre de la scène. */
export function eventsOfNode(data: PlotData, nodeId: string): PlotEvent[] {
  const plan = planOrder(data).filter((e) => e.nodeId === nodeId);
  const order = data.sceneOrder[nodeId] ?? [];
  const rank = (e: PlotEvent) => {
    const i = order.indexOf(e.id);
    return i < 0 ? order.length + plan.indexOf(e) : i;
  };
  return [...plan].sort((a, b) => rank(a) - rank(b));
}

/** Événements racontés à nouveau dans un élément (« Raconté aussi dans »). */
export function eventsRetoldIn(data: PlotData, nodeId: string): PlotEvent[] {
  return planOrder(data).filter((e) => e.alsoNodeIds.includes(nodeId));
}

/** Relie un événement à une scène (scène principale), à la fin de l'ordre de la scène. Modifie `data`. */
export function attachToNode(data: PlotData, eventId: string, nodeId: string | null) {
  const event = eventOf(data, eventId);
  if (!event) return;
  if (event.nodeId) {
    const list = data.sceneOrder[event.nodeId];
    if (list) data.sceneOrder[event.nodeId] = list.filter((x) => x !== eventId);
  }
  event.nodeId = nodeId;
  event.alsoNodeIds = event.alsoNodeIds.filter((x) => x !== nodeId);
  if (nodeId) {
    const current = eventsOfNode(data, nodeId)
      .map((e) => e.id)
      .filter((x) => x !== eventId);
    data.sceneOrder[nodeId] = [...current, eventId];
  }
}

/** Déplace un événement dans l'ordre de sa scène (`delta` : -1 plus tôt, +1 plus tard). Modifie `data`. */
export function moveInScene(data: PlotData, nodeId: string, eventId: string, delta: number) {
  const order = eventsOfNode(data, nodeId).map((e) => e.id);
  data.sceneOrder[nodeId] = moveInReadingOrder(order, eventId, delta);
}

/** Retire les liens vers des éléments qui n'existent plus (nettoyage volontaire). Modifie `data`. */
export function dropMissing(
  data: PlotData,
  exists: { character: (id: string) => boolean; location: (id: string) => boolean; node: (id: string) => boolean; note: (id: string) => boolean },
): number {
  let removed = 0;
  for (const event of data.events) {
    const characters = event.characterIds.filter(exists.character);
    removed += event.characterIds.length - characters.length;
    event.characterIds = characters;
    const notes = event.noteIds.filter(exists.note);
    removed += event.noteIds.length - notes.length;
    event.noteIds = notes;
    if (event.povId && !exists.character(event.povId)) {
      event.povId = null;
      removed++;
    }
    if (event.locationId && !exists.location(event.locationId)) {
      event.locationId = null;
      removed++;
    }
    if (event.nodeId && !exists.node(event.nodeId)) {
      event.nodeId = null;
      removed++;
    }
    const also = event.alsoNodeIds.filter(exists.node);
    removed += event.alsoNodeIds.length - also.length;
    event.alsoNodeIds = also;
  }
  for (const lane of data.lanes) {
    if (lane.characterId && !exists.character(lane.characterId)) {
      lane.characterId = null;
      removed++;
    }
  }
  return removed;
}

// ----------------------------------------------------------------------------
// Texte
// ----------------------------------------------------------------------------

/** Résumé lisible pour comparer deux versions de la trame. */
export function plotSummary(raw: unknown, untitled: string): string {
  let data: PlotData;
  try {
    data = normalizePlot(typeof raw === "string" ? (raw ? JSON.parse(raw) : {}) : raw, "—");
  } catch {
    return "";
  }
  const lines: string[] = [];
  for (const lane of data.lanes) lines.push(`▥ ${lane.name}`);
  for (const event of planOrder(data)) {
    lines.push(`${momentNumber(event.row)}. [${laneOf(data, event.laneId)?.name ?? ""}] ${event.title || untitled}${event.note ? ` — ${event.note}` : ""}`);
  }
  for (const [row, act] of Object.entries(data.acts)) lines.push(`§ ${momentNumber(Number(row))} ${act}`);
  return lines.join("\n");
}

/** Applique un modèle : un acte au début de chaque étape, sur `rows` moments. Modifie `data`. */
export function applyTemplate(data: PlotData, beats: number[], names: string[], rows: number, replace: boolean) {
  if (replace) data.acts = {};
  const n = Math.max(4, rows);
  beats.forEach((fraction, index) => {
    const row = clamp(Math.round(fraction * (n - 1)), 0, n - 1);
    if (names[index]) data.acts[row] = names[index];
  });
}

/** Couleur libre pour une nouvelle trame. */
export function nextColor(data: PlotData): string {
  const used = new Set(data.lanes.map((lane) => lane.color.toLowerCase()));
  return PLOT_PALETTE.find((color) => !used.has(color)) ?? PLOT_PALETTE[data.lanes.length % PLOT_PALETTE.length];
}
