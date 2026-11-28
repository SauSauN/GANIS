import { storyOrder } from "@/lib/relations";
import { yearInText } from "@/lib/plot";
import type { WorldLinkKind, WorldModule } from "@/types";
import { buildTimeResolver, type Moment, type TimeResolver } from "./time";
import { factKey, type CoherenceSnapshot, type CoherenceTarget, type EntityFacts } from "./types";

/*
 * Contexte d'une analyse : l'instantané et ce qu'on en déduit une fois pour
 * toutes (ordre du récit, noms, temps, lieux imbriqués, apparitions).
 */

/** Bornes d'un lien dans l'ordre du récit ; `-Infinity` / `Infinity` : dès le début / jusqu'à la fin. */
export interface Span {
  from: number;
  to: number;
}

/** Une apparition d'une fiche : dans une scène ou dans un événement de la trame. */
export interface Appearance {
  target: CoherenceTarget;
  moment: Moment;
  /** Nom de la scène ou titre de l'événement. */
  label: string;
}

export interface CoherenceContext {
  snapshot: CoherenceSnapshot;
  /** Position de chaque élément du découpage dans l'ordre du récit. */
  order: Map<string, number>;
  time: TimeResolver;
  /** Nom d'une fiche, quelle que soit sa sorte ; le texte « sans nom » si elle n'existe plus. */
  nameOf: (kind: WorldLinkKind, id: string) => string;
  /** Vrai si la fiche existe encore (pas supprimée ni dans un module non chargé). */
  exists: (kind: WorldLinkKind, id: string) => boolean;
  /** Statut d'une fiche (lieu, fiche du monde) ; vide si inconnu. */
  statusOf: (kind: "location" | WorldModule, id: string) => string;
  /** Bornes d'un lien (`since_node` / `until_node`) ; une borne disparue compte comme absente. */
  spanOf: (link: { sinceNode: string | null; untilNode: string | null }) => Span;
  nodeLabel: (id: string) => string;
  eventLabel: (id: string) => string;
  facts: (kind: string, id: string) => EntityFacts;
  /** Naissance d'un personnage : le repère saisi, sinon l'année lue dans « Date de naissance ». */
  birthOf: (characterId: string) => { moment: Moment; year: number | null; parsed: boolean } | null;
  /** Le lieu `inner` est-il `outer` ou contenu dans `outer` ? */
  within: (inner: string, outer: string) => boolean;
  /** Deux lieux sont-ils le même, ou l'un dans l'autre ? */
  related: (a: string, b: string) => boolean;
  /** Scènes où un personnage est présent (pas seulement cité) et événements où il figure. */
  appearancesOf: (characterId: string) => Appearance[];
  /** Scènes où une fiche du monde est présente (pas seulement citée) et événements qui la citent. */
  entryAppearances: (kind: WorldModule, id: string) => Appearance[];
}

export function buildContext(snapshot: CoherenceSnapshot): CoherenceContext {
  const order = new Map(storyOrder(snapshot.nodes).map((node, index) => [node.id, index]));
  const time = buildTimeResolver(snapshot.nodes, order, snapshot.plot);

  const names = new Map<string, string>();
  const statuses = new Map<string, string>();
  const key = (kind: string, id: string) => `${kind}:${id}`;
  for (const c of snapshot.characters) names.set(key("character", c.id), c.name);
  for (const l of snapshot.locations) {
    names.set(key("location", l.id), l.name);
    statuses.set(key("location", l.id), l.status);
  }
  for (const [module, entries] of Object.entries(snapshot.world)) {
    for (const entry of entries ?? []) {
      names.set(key(module, entry.id), entry.name);
      if (entry.status) statuses.set(key(module, entry.id), entry.status);
    }
  }

  const untitled = snapshot.untitled;
  const nodeLabel = (id: string) => snapshot.nodeLabel(id) || untitled;
  const events = new Map((snapshot.plot?.events ?? []).map((e) => [e.id, e]));
  const eventLabel = (id: string) => events.get(id)?.title.trim() || untitled;

  const parentOf = new Map(snapshot.locations.map((l) => [l.id, l.parentId]));
  const ancestors = (id: string) => {
    const out = new Set<string>();
    for (let at: string | null | undefined = id; at && !out.has(at); at = parentOf.get(at)) out.add(at);
    return out;
  };
  const within = (inner: string, outer: string) => ancestors(inner).has(outer);

  const characters = new Map(snapshot.characters.map((c) => [c.id, c]));
  const facts = (kind: string, id: string) => snapshot.facts[factKey(kind, id)] ?? {};

  const birthOf = (characterId: string) => {
    const set = facts("character", characterId).birth;
    const moment = time.ofRef(set);
    if (moment) return { moment, year: set?.year ?? (moment.time ? Math.floor(moment.time.start) : null), parsed: false };
    const year = yearInText(characters.get(characterId)?.fields.birthDate);
    return year === null ? null : { moment: { read: null, time: { start: year, end: year + 1 }, fine: false }, year, parsed: true };
  };

  const appearancesOf = (characterId: string): Appearance[] => {
    const out: Appearance[] = [];
    const seen = new Set<string>();
    for (const link of snapshot.links.characters) {
      if (link.characterId !== characterId || link.role === "mentioned" || seen.has(link.nodeId)) continue;
      const moment = time.ofNode(link.nodeId);
      if (!moment) continue;
      seen.add(link.nodeId);
      out.push({ target: { kind: "node", id: link.nodeId }, moment, label: nodeLabel(link.nodeId) });
    }
    for (const event of snapshot.plot?.events ?? []) {
      if (!event.characterIds.includes(characterId) && event.povId !== characterId) continue;
      const moment = time.ofEvent(event.id);
      if (moment) out.push({ target: { kind: "event", id: event.id }, moment, label: eventLabel(event.id) });
    }
    return out;
  };

  const entryAppearances = (kind: WorldModule, id: string): Appearance[] => {
    const out: Appearance[] = [];
    for (const link of snapshot.links.entries) {
      if (link.kind !== kind || link.entryId !== id || link.role === "mentioned") continue;
      const moment = time.ofNode(link.nodeId);
      if (moment) out.push({ target: { kind: "node", id: link.nodeId }, moment, label: nodeLabel(link.nodeId) });
    }
    for (const event of snapshot.plot?.events ?? []) {
      if (!event.entries.some((e) => e.kind === kind && e.id === id)) continue;
      const moment = time.ofEvent(event.id);
      if (moment) out.push({ target: { kind: "event", id: event.id }, moment, label: eventLabel(event.id) });
    }
    return out;
  };

  return {
    snapshot,
    order,
    time,
    nameOf: (kind, id) => names.get(key(kind, id))?.trim() || untitled,
    exists: (kind, id) => names.has(key(kind, id)),
    statusOf: (kind, id) => statuses.get(key(kind, id)) ?? "",
    spanOf: (link) => {
      const since = link.sinceNode ? order.get(link.sinceNode) : undefined;
      const until = link.untilNode ? order.get(link.untilNode) : undefined;
      return { from: since ?? -Infinity, to: until ?? Infinity };
    },
    nodeLabel,
    eventLabel,
    facts,
    birthOf,
    within,
    related: (a, b) => within(a, b) || within(b, a),
    appearancesOf,
    entryAppearances,
  };
}

/** Deux périodes ont-elles un moment en commun ? */
export function overlaps(a: Span, b: Span): boolean {
  return a.from <= b.to && b.from <= a.to;
}

/** Une période contient-elle une place de lecture ? (place inconnue : on ne peut pas exclure) */
export function spanHas(span: Span, read: number | null): boolean {
  return read === null || (span.from <= read && read <= span.to);
}
