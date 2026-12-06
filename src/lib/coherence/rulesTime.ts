import { timeline } from "@/lib/plot";
import type { FamilyLink } from "@/types";
import type { CoherenceContext } from "./context";
import { comesAfter, comesBefore, eventInterval, sameTime, type Basis } from "./time";
import type { CoherenceRule, IssueDraft } from "./types";

/*
 * Règles de la phase 1 : le temps de l'histoire et la vie des personnages.
 *
 * Elles comparent des moments (voir `time.ts`) : sur la chronologie quand
 * les deux sont datés, sinon sur l'ordre de lecture. Une contradiction sur
 * la chronologie est sûre (`error`) ; sur la lecture seule, ce peut être un
 * retour en arrière non daté (`warning`, avec un message qui le dit).
 */

const bySeverity = (basis: Basis) => (basis === "chronology" ? "error" : "warning");

/** Événement dont la fin est datée avant le début. */
const endBeforeStart: CoherenceRule = {
  id: "time.endBeforeStart",
  family: "time",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const event of ctx.snapshot.plot?.events ?? []) {
      if (event.year === null || event.yearEnd === null) continue;
      const from = eventInterval({ ...event, yearEnd: null, yearEndDetail: null }, ctx.time.precision);
      const to = eventInterval({ ...event, year: event.yearEnd, yearDetail: event.yearEndDetail, yearEnd: null, yearEndDetail: null }, ctx.time.precision);
      if (from && to && to.interval.end <= from.interval.start) {
        out.push({ targets: [{ kind: "event", id: event.id }], params: { event: ctx.eventLabel(event.id) } });
      }
    }
    return out;
  },
};

/** Une cause datée après son effet (liens d'impact et d'influence de la trame). */
const causeAfterEffect: CoherenceRule = {
  id: "time.causeAfterEffect",
  family: "time",
  severity: "warning",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const out: IssueDraft[] = [];
    for (const link of plot.links) {
      if (link.kind === "meeting") continue;
      const cause = ctx.time.ofEvent(link.from);
      const effect = ctx.time.ofEvent(link.to);
      if (!cause?.time || !effect?.time) continue;
      if (cause.time.start < effect.time.end) continue;
      out.push({
        targets: [
          { kind: "event", id: link.from },
          { kind: "event", id: link.to },
          { kind: "plotLink", id: link.id },
        ],
        params: { cause: ctx.eventLabel(link.from), effect: ctx.eventLabel(link.to) },
      });
    }
    return out;
  },
};

/** Un personnage présent dans une scène ou un événement après sa mort. */
const afterDeath: CoherenceRule = {
  id: "characters.afterDeath",
  family: "characters",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const character of ctx.snapshot.characters) {
      const ref = ctx.facts("character", character.id).death;
      const death = ctx.time.ofRef(ref);
      if (!death) continue;
      for (const seen of ctx.appearancesOf(character.id)) {
        // L'événement ou la scène de la mort elle-même n'est pas « après ».
        if (seen.target.kind === "event" && seen.target.id === ref?.eventId) continue;
        if (seen.target.kind === "node" && seen.target.id === ref?.nodeId) continue;
        const basis = comesAfter(seen.moment, death);
        if (!basis) continue;
        out.push({
          targets: [{ kind: "character", id: character.id }, seen.target],
          severity: bySeverity(basis),
          message: basis === "reading" ? "coherence:rules.characters.afterDeath.reading" : undefined,
          params: { name: ctx.nameOf("character", character.id), where: seen.label },
        });
      }
    }
    return out;
  },
};

/** Un personnage présent avant sa naissance. */
const beforeBirth: CoherenceRule = {
  id: "characters.beforeBirth",
  family: "characters",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const character of ctx.snapshot.characters) {
      const birth = ctx.birthOf(character.id);
      if (!birth) continue;
      const ref = ctx.facts("character", character.id).birth;
      for (const seen of ctx.appearancesOf(character.id)) {
        if (seen.target.kind === "event" && seen.target.id === ref?.eventId) continue;
        if (seen.target.kind === "node" && seen.target.id === ref?.nodeId) continue;
        const basis = comesBefore(seen.moment, birth.moment);
        if (!basis) continue;
        out.push({
          targets: [{ kind: "character", id: character.id }, seen.target],
          // Année lue dans un texte libre, ou comparaison sur la lecture : moins sûr.
          severity: basis === "chronology" && !birth.parsed ? "error" : "warning",
          params: { name: ctx.nameOf("character", character.id), where: seen.label },
        });
      }
    }
    return out;
  },
};

/** L'âge saisi ne correspond pas à la naissance et au début du récit. */
const ageMismatch: CoherenceRule = {
  id: "characters.ageMismatch",
  family: "characters",
  severity: "warning",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const start = timeline(plot).storyStart;
    if (start === null) return [];
    const out: IssueDraft[] = [];
    for (const character of ctx.snapshot.characters) {
      const age = Number(/\d+/.exec(character.fields.age ?? "")?.[0] ?? NaN);
      const birth = ctx.birthOf(character.id);
      if (!Number.isFinite(age) || birth?.year == null) continue;
      const expected = Math.floor(start) - birth.year;
      if (expected < 0 || Math.abs(expected - age) <= 1) continue;
      out.push({
        targets: [{ kind: "character", id: character.id }],
        params: { name: ctx.nameOf("character", character.id), age, birth: birth.year, start: Math.floor(start), expected },
      });
    }
    return out;
  },
};

/** Un personnage dans deux lieux différents à la même heure. */
const ubiquity: CoherenceRule = {
  id: "characters.ubiquity",
  family: "characters",
  severity: "error",
  check(ctx) {
    const events = (ctx.snapshot.plot?.events ?? []).filter((e) => e.locationId && ctx.exists("location", e.locationId));
    const out: IssueDraft[] = [];
    for (const character of ctx.snapshot.characters) {
      const mine = events
        .filter((e) => e.characterIds.includes(character.id) || e.povId === character.id)
        .map((e) => ({ event: e, moment: ctx.time.ofEvent(e.id) }))
        .filter((x) => x.moment?.fine);
      for (let i = 0; i < mine.length; i++) {
        for (let j = i + 1; j < mine.length; j++) {
          const a = mine[i];
          const b = mine[j];
          if (ctx.related(a.event.locationId!, b.event.locationId!) || !sameTime(a.moment!, b.moment!)) continue;
          out.push({
            targets: [
              { kind: "character", id: character.id },
              { kind: "event", id: a.event.id },
              { kind: "event", id: b.event.id },
            ],
            params: {
              name: ctx.nameOf("character", character.id),
              a: ctx.eventLabel(a.event.id),
              placeA: ctx.nameOf("location", a.event.locationId!),
              b: ctx.eventLabel(b.event.id),
              placeB: ctx.nameOf("location", b.event.locationId!),
            },
          });
        }
      }
    }
    return out;
  },
};

/** Statut « mort » sans moment de la mort, ou l'inverse : rien n'indique quand. */
const deathUndated: CoherenceRule = {
  id: "characters.deathUndated",
  family: "characters",
  severity: "info",
  check(ctx) {
    return ctx.snapshot.characters
      .filter((c) => c.status === "dead" && !ctx.time.ofRef(ctx.facts("character", c.id).death))
      .map((c) => ({ targets: [{ kind: "character" as const, id: c.id }], params: { name: ctx.nameOf("character", c.id) } }));
  },
};

/** Écart de génération des liens de filiation (la source est l'aînée). */
const ELDER: Partial<Record<FamilyLink, number>> = { parent: 1, grandparent: 2 };

/** Un parent né après (ou en même temps que) son enfant. */
const parentYounger: CoherenceRule = {
  id: "family.parentYounger",
  family: "family",
  severity: "error",
  check(ctx: CoherenceContext) {
    const out: IssueDraft[] = [];
    for (const r of ctx.snapshot.relations) {
      if (r.type !== "family" || !r.familyLink || !ELDER[r.familyLink]) continue;
      const elder = ctx.birthOf(r.sourceId);
      const younger = ctx.birthOf(r.targetId);
      if (!elder?.moment.time || !younger?.moment.time) continue;
      if (elder.moment.time.start < younger.moment.time.start) continue;
      out.push({
        targets: [
          { kind: "character", id: r.sourceId },
          { kind: "character", id: r.targetId },
        ],
        severity: elder.parsed || younger.parsed ? "warning" : "error",
        params: {
          elder: ctx.nameOf("character", r.sourceId),
          younger: ctx.nameOf("character", r.targetId),
          elderYear: elder.year ?? "?",
          youngerYear: younger.year ?? "?",
        },
      });
    }
    return out;
  },
};

export const TIME_RULES: CoherenceRule[] = [endBeforeStart, causeAfterEffect, afterDeath, beforeBirth, ageMismatch, ubiquity, deathUndated, parentYounger];
