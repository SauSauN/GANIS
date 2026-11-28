import { daysInMonth, instantOf, isLeapYear, type PlotData, type PlotEvent, type TimePrecision, type YearDetail } from "@/lib/plot";
import type { StructureNode } from "@/types";
import type { MomentRef } from "./types";

/*
 * Résolveur de temps du moteur de cohérence.
 *
 * GANIS a trois façons de dire « quand » :
 * - la lecture : la place d'une scène dans le découpage ;
 * - le moment de la trame (la ligne du plateau) ;
 * - la chronologie : la date d'un événement sur la frise.
 *
 * Un `Moment` réunit ce qu'on sait d'un instant de l'histoire : sa place
 * dans la lecture (si l'on connaît sa scène) et son intervalle sur la
 * chronologie (si l'on connaît sa date). Une scène prend la date des
 * événements qu'elle raconte (ou, à défaut, de ceux de ses sous-éléments).
 *
 * Pour comparer deux moments, la chronologie l'emporte quand les deux sont
 * datés : un flash-back lu au chapitre 10 mais daté vingt ans plus tôt est
 * bien avant. Sinon, on compare la lecture, en le disant (`basis`) : la
 * conclusion est alors moins sûre.
 */

/** Intervalle sur la chronologie, en années (fin exclue). */
export interface Interval {
  start: number;
  end: number;
}

export interface Moment {
  /** Place dans l'ordre de lecture (`null` : inconnue). */
  read: number | null;
  /**
   * Dernière place couverte : un chapitre va jusqu'à sa dernière scène. Une
   * mort « dans la partie 1 » n'est donc pas avant les scènes de cette partie.
   */
  readEnd?: number | null;
  /** Intervalle sur la chronologie (`null` : non daté). */
  time: Interval | null;
  /** Précision à l'heure près : seule une heure donnée permet de dire « au même moment ». */
  fine: boolean;
}

export type Basis = "chronology" | "reading";

const daysInYear = (year: number) => (isLeapYear(year) ? 366 : 365);

/**
 * Intervalle couvert par une date saisie : l'année entière sans mois, le
 * mois entier sans jour, le jour entier sans heure, sinon l'heure.
 */
export function dateInterval(year: number, detail: YearDetail | null, precision: TimePrecision): { interval: Interval; fine: boolean } {
  const start = instantOf(year, detail, precision);
  const year365 = daysInYear(year);
  if (!detail || precision === "year") return { interval: { start, end: start + 1 }, fine: false };
  if (precision === "month" || detail.day === null) return { interval: { start, end: start + daysInMonth(year, detail.month) / year365 }, fine: false };
  if (precision === "day" || detail.hour === null) return { interval: { start, end: start + 1 / year365 }, fine: false };
  return { interval: { start, end: start + 1 / (24 * year365) }, fine: true };
}

/** Intervalle d'un événement daté (de son début à sa fin, s'il dure). */
export function eventInterval(event: PlotEvent, precision: TimePrecision): { interval: Interval; fine: boolean } | null {
  if (event.year === null) return null;
  const from = dateInterval(event.year, event.yearDetail, precision);
  if (event.yearEnd === null) return from;
  const to = dateInterval(event.yearEnd, event.yearEndDetail, precision);
  return { interval: { start: from.interval.start, end: Math.max(from.interval.end, to.interval.end) }, fine: from.fine && to.fine };
}

export interface TimeResolver {
  precision: TimePrecision;
  ofNode: (id: string) => Moment | null;
  ofEvent: (id: string) => Moment | null;
  ofRef: (ref: MomentRef | undefined) => Moment | null;
}

export function buildTimeResolver(nodes: StructureNode[], order: Map<string, number>, plot: PlotData | null): TimeResolver {
  const precision = plot?.timePrecision ?? "year";
  const events = new Map((plot?.events ?? []).map((e) => [e.id, e]));

  // Dates des événements racontés dans chaque élément. Une scène qui
  // raconte « aussi » un événement (`alsoNodeIds`) n'en prend la date que si
  // aucun événement ne lui est rattaché en propre.
  const own = new Map<string, Interval>();
  const also = new Map<string, Interval>();
  for (const event of plot?.events ?? []) {
    const dated = eventInterval(event, precision);
    if (!dated) continue;
    if (event.nodeId) own.set(event.nodeId, union(own.get(event.nodeId), dated.interval));
    for (const id of event.alsoNodeIds ?? []) if (id !== event.nodeId) also.set(id, union(also.get(id), dated.interval));
  }
  const children = new Map<string, string[]>();
  for (const node of nodes) if (node.parentId) children.set(node.parentId, [...(children.get(node.parentId) ?? []), node.id]);

  const nodeTime = new Map<string, Interval | null>();
  const timeOfNode = (id: string, depth = 0): Interval | null => {
    if (nodeTime.has(id)) return nodeTime.get(id)!;
    let interval = own.get(id) ?? also.get(id) ?? null;
    if (!interval && depth < 10) {
      for (const child of children.get(id) ?? []) {
        const t = timeOfNode(child, depth + 1);
        if (t) interval = union(interval ?? undefined, t);
      }
    }
    nodeTime.set(id, interval);
    return interval;
  };

  const lastPlace = new Map<string, number>();
  const lastOf = (id: string, depth = 0): number => {
    if (lastPlace.has(id)) return lastPlace.get(id)!;
    let last = order.get(id) ?? -1;
    if (depth < 10) for (const child of children.get(id) ?? []) last = Math.max(last, lastOf(child, depth + 1));
    lastPlace.set(id, last);
    return last;
  };

  const ofNode = (id: string): Moment | null => {
    const read = order.get(id);
    if (read === undefined) return null;
    return { read, readEnd: lastOf(id), time: timeOfNode(id), fine: false };
  };

  const ofEvent = (id: string): Moment | null => {
    const event = events.get(id);
    if (!event) return null;
    const dated = eventInterval(event, precision);
    const read = event.nodeId ? (order.get(event.nodeId) ?? null) : null;
    if (!dated && read === null) return null;
    return { read, time: dated?.interval ?? null, fine: dated?.fine ?? false };
  };

  const ofRef = (ref: MomentRef | undefined): Moment | null => {
    if (!ref) return null;
    if (ref.eventId) {
      const moment = ofEvent(ref.eventId);
      if (moment) return moment;
    }
    if (ref.nodeId) {
      const moment = ofNode(ref.nodeId);
      if (moment) return moment;
    }
    if (ref.year !== null) return { read: null, time: { start: ref.year, end: ref.year + 1 }, fine: false };
    return null;
  };

  return { precision, ofNode, ofEvent, ofRef };
}

function union(a: Interval | undefined, b: Interval): Interval {
  return a ? { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) } : b;
}

/**
 * `later` vient-il après la fin de `earlier` ? Sur la chronologie si les deux
 * sont datés (un retour en arrière reste avant), sinon sur la lecture.
 * `null` : on ne peut pas le dire, ou non.
 */
export function comesAfter(later: Moment, earlier: Moment): Basis | null {
  if (later.time && earlier.time) return later.time.start >= earlier.time.end ? "chronology" : null;
  const earlierEnd = earlier.readEnd ?? earlier.read;
  if (later.read !== null && earlierEnd !== null) return later.read > earlierEnd ? "reading" : null;
  return null;
}

/** `earlier` finit-il avant le début de `later` ? (symétrique de `comesAfter`) */
export function comesBefore(earlier: Moment, later: Moment): Basis | null {
  return comesAfter(later, earlier);
}

/** Deux moments précis à l'heure se chevauchent-ils ? */
export function sameTime(a: Moment, b: Moment): boolean {
  return Boolean(a.fine && b.fine && a.time && b.time && a.time.start < b.time.end && b.time.start < a.time.end);
}
