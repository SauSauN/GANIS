import { fold } from "@/lib/glossary";
import type { WorldLinkKind, WorldModule } from "@/types";
import type { CoherenceContext } from "./context";
import type { CoherenceRule, CoherenceTarget, CoherenceTargetKind, IssueDraft, MomentRef } from "./types";

/*
 * Règles sur les données elles-mêmes : références vers des éléments qui
 * n'existent plus, et fiches qui semblent en double.
 *
 * Les liens enregistrés en base (relations, liens du monde, bornes dans le
 * temps) sont tenus par des clés étrangères : une suppression les retire ou
 * les vide. Une référence ne peut rester orpheline que dans les documents
 * enregistrés d'un bloc : la trame, les règles de l'univers et les repères
 * datés. C'est là qu'on la cherche.
 */

const WORLD_MODULES: WorldModule[] = ["item", "species", "faction", "people", "magic"];

/** Sortes d'éléments qu'une référence peut désigner (une clé de message par sorte). */
export type MissingKind = "character" | "location" | WorldModule | "node" | "event" | "era";

export const MISSING_KINDS: MissingKind[] = ["character", "location", ...WORLD_MODULES, "node", "event", "era"];

/** Fiches qui peuvent porter des repères datés. */
const ENTITY_KINDS: WorldLinkKind[] = ["character", "location", ...WORLD_MODULES];

// ----------------------------------------------------------------------------
// Références vers des éléments disparus
// ----------------------------------------------------------------------------

/**
 * Existence d'un élément, ou `null` si on ne peut pas le savoir (module du
 * monde absent de l'instantané : on ne signale rien plutôt qu'à tort).
 */
function existence(ctx: CoherenceContext): (kind: MissingKind, id: string) => boolean | null {
  const { snapshot } = ctx;
  const nodes = new Set(snapshot.nodes.map((n) => n.id));
  const events = new Set((snapshot.plot?.events ?? []).map((e) => e.id));
  const eras = new Set((snapshot.plot?.eras ?? []).map((e) => e.id));
  return (kind, id) => {
    switch (kind) {
      case "node":
        return nodes.has(id);
      case "event":
        return events.has(id);
      case "era":
        return eras.has(id);
      case "character":
      case "location":
        return ctx.exists(kind, id);
      default:
        return snapshot.world[kind] ? ctx.exists(kind, id) : null;
    }
  };
}

const missingReference: CoherenceRule = {
  id: "data.missingReference",
  family: "data",
  severity: "warning",
  check(ctx) {
    const { snapshot } = ctx;
    const exists = existence(ctx);
    const out: IssueDraft[] = [];

    /** Signale `ref` si l'élément qu'elle désigne n'existe plus. */
    const check = (source: CoherenceTarget, label: string, kind: MissingKind, id: string | null | undefined) => {
      if (!id || exists(kind, id) !== false) return;
      out.push({
        // L'élément disparu fait partie de la clé : deux références cassées
        // d'un même événement sont deux signalements distincts.
        targets: [source, { kind, id }],
        message: `coherence:rules.data.missingReference.missing.${kind}`,
        params: { source: label },
      });
    };

    const plot = snapshot.plot;
    for (const event of plot?.events ?? []) {
      const source: CoherenceTarget = { kind: "event", id: event.id };
      const label = ctx.eventLabel(event.id);
      for (const id of event.characterIds) check(source, label, "character", id);
      check(source, label, "character", event.povId);
      check(source, label, "location", event.locationId);
      for (const entry of event.entries) check(source, label, entry.kind, entry.id);
      check(source, label, "node", event.nodeId);
      for (const id of event.alsoNodeIds) check(source, label, "node", id);
    }
    for (const lane of plot?.lanes ?? []) {
      check({ kind: "lane", id: lane.id }, lane.name.trim() || snapshot.untitled, "character", lane.characterId);
    }

    for (const rule of snapshot.universeRules) {
      const source: CoherenceTarget = { kind: "universeRule", id: rule.id };
      const label = rule.note.trim() || snapshot.untitled;
      switch (rule.kind) {
        case "onlyGroup":
          check(source, label, rule.subjectKind, rule.subjectId);
          check(source, label, rule.groupKind, rule.groupId);
          break;
        case "forbiddenPlace":
          check(source, label, "magic", rule.magicId);
          check(source, label, "location", rule.locationId);
          break;
        case "forbiddenEra":
          check(source, label, "magic", rule.magicId);
          check(source, label, "era", rule.eraId);
          break;
        case "cost":
          check(source, label, "magic", rule.magicId);
          break;
        case "noEntryBefore":
          check(source, label, "character", rule.characterId);
          check(source, label, "location", rule.locationId);
          check(source, label, "node", rule.nodeId);
          break;
      }
    }

    // Repères datés (naissance, mort, statut depuis…) d'une fiche qui existe
    // encore : le moment désigné a pu disparaître. Les repères d'une fiche
    // supprimée ne servent plus à rien et ne sont pas signalés.
    for (const [key, facts] of Object.entries(snapshot.facts)) {
      const at = key.indexOf(":");
      const kind = key.slice(0, at) as WorldLinkKind;
      const id = key.slice(at + 1);
      if (!ENTITY_KINDS.includes(kind) || exists(kind, id) !== true) continue;
      const source: CoherenceTarget = { kind, id };
      const label = ctx.nameOf(kind, id);
      for (const ref of [facts.birth, facts.death, facts.statusSince] as Array<MomentRef | undefined>) {
        check(source, label, "event", ref?.eventId);
        check(source, label, "node", ref?.nodeId);
      }
    }

    return out;
  },
};

// ----------------------------------------------------------------------------
// Doublons potentiels
// ----------------------------------------------------------------------------

/** Nom comparable : sans accents, sans majuscules, sans ponctuation, espaces réduits. */
export function comparableName(name: string): string {
  return fold(name)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Distance d'édition entre deux textes, arrêtée dès qu'elle dépasse `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
    previous = current;
  }
  return previous[b.length];
}

/**
 * Écart toléré pour des noms « presque identiques » : une faute de frappe
 * sur un nom moyen, deux sur un nom long. Les noms courts (« Léa », « Lia »)
 * ne sont comparés qu'à l'identique : trop de vrais noms différents se
 * ressemblent.
 */
const tolerance = (length: number) => (length >= 10 ? 2 : length >= 5 ? 1 : 0);

/** Au-delà, les noms d'un module ne sont plus comparés deux à deux (seuls les doublons exacts restent). */
const MAX_FUZZY = 1500;

const possibleDuplicate: CoherenceRule = {
  id: "data.possibleDuplicate",
  family: "data",
  severity: "warning",
  check(ctx) {
    const { snapshot } = ctx;
    const groups: Array<{ kind: CoherenceTargetKind; entries: Array<{ id: string; name: string }> }> = [
      { kind: "character", entries: snapshot.characters },
      { kind: "location", entries: snapshot.locations },
      ...WORLD_MODULES.map((kind) => ({ kind, entries: snapshot.world[kind] ?? [] })),
    ];
    const out: IssueDraft[] = [];

    for (const { kind, entries } of groups) {
      const named = entries.map((e) => ({ id: e.id, name: e.name.trim(), key: comparableName(e.name) })).filter((e) => e.key);

      // Même nom (accents, majuscules et ponctuation mis à part) : un seul
      // signalement pour tout le groupe.
      const byKey = new Map<string, typeof named>();
      for (const entry of named) byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), entry]);
      for (const same of byKey.values()) {
        if (same.length < 2) continue;
        out.push({
          targets: same.map((e) => ({ kind, id: e.id })),
          params: { names: same.map((e) => e.name).join(", "), count: same.length },
        });
      }

      // Noms presque identiques : une paire à la fois, en simple remarque.
      const distinct = [...byKey.values()].map((same) => same[0]);
      if (distinct.length > MAX_FUZZY) continue;
      distinct.sort((a, b) => a.key.length - b.key.length);
      for (let i = 0; i < distinct.length; i++) {
        const a = distinct[i];
        const max = tolerance(a.key.length);
        if (max === 0) continue;
        for (let j = i + 1; j < distinct.length && distinct[j].key.length - a.key.length <= max; j++) {
          const b = distinct[j];
          if (editDistance(a.key, b.key, max) > max) continue;
          out.push({
            targets: [
              { kind, id: a.id },
              { kind, id: b.id },
            ],
            severity: "info",
            message: "coherence:rules.data.possibleDuplicate.similar",
            params: { a: a.name, b: b.name },
          });
        }
      }
    }

    return out;
  },
};

export const DATA_RULES: CoherenceRule[] = [missingReference, possibleDuplicate];
