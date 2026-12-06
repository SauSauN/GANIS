import { spanHas, overlaps, type CoherenceContext, type Span } from "./context";
import { comesBefore } from "./time";
import type { CoherenceRule, CoherenceTarget, IssueDraft, UniverseRule } from "./types";

/*
 * Règles de la phase 3 : les pouvoirs et les règles de l'univers.
 *
 * Les pouvoirs passent par les liens du monde (« maîtrise », « enseigne »
 * une magie), directement ou par un groupe (faction, peuple) dont le
 * personnage est membre. Les règles de l'univers sont posées par l'auteur
 * dans l'écran Cohérence (voir `UniverseRule`).
 */

const PRACTICE = new Set(["masters", "teaches"]);
const MEMBERSHIP = new Set(["memberOf", "belongsTo", "leads", "founded"]);

/** Liens par lesquels un personnage appartient à un groupe (`kind:id` → périodes). */
function memberships(ctx: CoherenceContext, characterId: string): Map<string, Span[]> {
  const out = new Map<string, Span[]>();
  for (const w of ctx.snapshot.worldLinks) {
    if (w.sourceKind !== "character" || w.sourceId !== characterId || !MEMBERSHIP.has(w.type)) continue;
    const key = `${w.targetKind}:${w.targetId}`;
    out.set(key, [...(out.get(key) ?? []), ctx.spanOf(w)]);
  }
  return out;
}

/** Le personnage maîtrise-t-il la magie à cette place de lecture (directement ou par un groupe) ? */
function masters(ctx: CoherenceContext, characterId: string, magicId: string, read: number | null): boolean {
  const groups = memberships(ctx, characterId);
  return ctx.snapshot.worldLinks.some((w) => {
    if (!PRACTICE.has(w.type) || w.targetKind !== "magic" || w.targetId !== magicId || !spanHas(ctx.spanOf(w), read)) return false;
    if (w.sourceKind === "character") return w.sourceId === characterId;
    return (groups.get(`${w.sourceKind}:${w.sourceId}`) ?? []).some((span) => spanHas(span, read));
  });
}

/** Une scène ou un événement où une magie est utilisée, avec les personnages présents. */
interface MagicUse {
  target: CoherenceTarget;
  label: string;
  read: number | null;
  people: string[];
  locations: string[];
  /** Personnage → état noté dans la scène (scènes seulement). */
  states: Map<string, string>;
}

function magicUses(ctx: CoherenceContext, magicId: string): MagicUse[] {
  const out: MagicUse[] = [];
  for (const link of ctx.snapshot.links.entries) {
    if (link.kind !== "magic" || link.entryId !== magicId || link.role === "mentioned") continue;
    const read = ctx.order.get(link.nodeId);
    if (read === undefined) continue;
    const cast = ctx.snapshot.links.characters.filter((c) => c.nodeId === link.nodeId && c.role !== "mentioned" && ctx.exists("character", c.characterId));
    out.push({
      target: { kind: "node", id: link.nodeId },
      label: ctx.nodeLabel(link.nodeId),
      read,
      people: cast.map((c) => c.characterId),
      locations: ctx.snapshot.links.locations.filter((l) => l.nodeId === link.nodeId && l.role !== "mentioned").map((l) => l.locationId),
      states: new Map(cast.map((c) => [c.characterId, c.state.trim()])),
    });
  }
  for (const event of ctx.snapshot.plot?.events ?? []) {
    if (!event.entries.some((e) => e.kind === "magic" && e.id === magicId)) continue;
    out.push({
      target: { kind: "event", id: event.id },
      label: ctx.eventLabel(event.id),
      read: ctx.time.ofEvent(event.id)?.read ?? null,
      people: [...new Set([...event.characterIds, ...(event.povId ? [event.povId] : [])])].filter((id) => ctx.exists("character", id)),
      locations: event.locationId ? [event.locationId] : [],
      states: new Map(),
    });
  }
  return out;
}

/** Une magie utilisée dans une scène ou un événement où personne ne la maîtrise. */
const unmastered: CoherenceRule = {
  id: "powers.unmastered",
  family: "powers",
  severity: "warning",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const magic of ctx.snapshot.world.magic ?? []) {
      // L'auteur ne note pas qui maîtrise cette magie : rien à comparer.
      if (!ctx.snapshot.worldLinks.some((w) => PRACTICE.has(w.type) && w.targetKind === "magic" && w.targetId === magic.id)) continue;
      for (const use of magicUses(ctx, magic.id)) {
        if (!use.people.length || use.people.some((p) => masters(ctx, p, magic.id, use.read))) continue;
        out.push({
          targets: [{ kind: "magic", id: magic.id }, use.target],
          params: { magic: ctx.nameOf("magic", magic.id), where: use.label, people: use.people.map((p) => ctx.nameOf("character", p)).join(", ") },
        });
      }
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Règles de l'univers
// ----------------------------------------------------------------------------

type RuleOf<K extends UniverseRule["kind"]> = Extract<UniverseRule, { kind: K }>;

const ruleTarget = (rule: UniverseRule): CoherenceTarget => ({ kind: "universeRule", id: rule.id });

function checkOnlyGroup(ctx: CoherenceContext, rule: RuleOf<"onlyGroup">): IssueDraft[] {
  const types = rule.subjectKind === "magic" ? PRACTICE : new Set(["owns", "uses"]);
  const group = `${rule.groupKind}:${rule.groupId}`;
  const out: IssueDraft[] = [];
  for (const w of ctx.snapshot.worldLinks) {
    if (!types.has(w.type) || w.sourceKind !== "character" || w.targetKind !== rule.subjectKind || w.targetId !== rule.subjectId) continue;
    const span = ctx.spanOf(w);
    const member = (memberships(ctx, w.sourceId).get(group) ?? []).some((m) => overlaps(m, span));
    if (member) continue;
    out.push({
      targets: [{ kind: "character", id: w.sourceId }, { kind: rule.subjectKind, id: rule.subjectId }, ruleTarget(rule)],
      params: {
        name: ctx.nameOf("character", w.sourceId),
        subject: ctx.nameOf(rule.subjectKind, rule.subjectId),
        group: ctx.nameOf(rule.groupKind, rule.groupId),
      },
    });
  }
  return out;
}

function checkForbiddenPlace(ctx: CoherenceContext, rule: RuleOf<"forbiddenPlace">): IssueDraft[] {
  return magicUses(ctx, rule.magicId)
    .filter((use) => use.locations.some((l) => ctx.within(l, rule.locationId)))
    .map((use) => ({
      targets: [{ kind: "magic", id: rule.magicId }, use.target, ruleTarget(rule)],
      params: { magic: ctx.nameOf("magic", rule.magicId), place: ctx.nameOf("location", rule.locationId), where: use.label },
    }));
}

function checkForbiddenEra(ctx: CoherenceContext, rule: RuleOf<"forbiddenEra">): IssueDraft[] {
  const era = ctx.snapshot.plot?.eras.find((e) => e.id === rule.eraId);
  if (!era) return [];
  const out: IssueDraft[] = [];
  for (const use of magicUses(ctx, rule.magicId)) {
    const moment = use.target.kind === "event" ? ctx.time.ofEvent(use.target.id) : ctx.time.ofNode(use.target.id);
    if (!moment?.time || moment.time.start >= era.to + 1 || moment.time.end <= era.from) continue;
    out.push({
      targets: [{ kind: "magic", id: rule.magicId }, use.target, ruleTarget(rule)],
      params: { magic: ctx.nameOf("magic", rule.magicId), era: era.name || ctx.snapshot.untitled, where: use.label },
    });
  }
  return out;
}

function checkCost(ctx: CoherenceContext, rule: RuleOf<"cost">): IssueDraft[] {
  const out: IssueDraft[] = [];
  for (const use of magicUses(ctx, rule.magicId)) {
    if (use.target.kind !== "node") continue;
    for (const person of use.people) {
      if (!masters(ctx, person, rule.magicId, use.read) || use.states.get(person)) continue;
      out.push({
        targets: [{ kind: "character", id: person }, use.target, ruleTarget(rule)],
        params: { name: ctx.nameOf("character", person), magic: ctx.nameOf("magic", rule.magicId), cost: rule.cost || "—", where: use.label },
      });
    }
  }
  return out;
}

function checkNoEntryBefore(ctx: CoherenceContext, rule: RuleOf<"noEntryBefore">): IssueDraft[] {
  const limit = ctx.time.ofNode(rule.nodeId);
  if (!limit) return [];
  const out: IssueDraft[] = [];
  const params = (where: string) => ({
    name: ctx.nameOf("character", rule.characterId),
    place: ctx.nameOf("location", rule.locationId),
    scene: ctx.nodeLabel(rule.nodeId),
    where,
  });
  for (const link of ctx.snapshot.links.characters) {
    if (link.characterId !== rule.characterId || link.role === "mentioned") continue;
    const here = ctx.snapshot.links.locations.some((l) => l.nodeId === link.nodeId && l.role !== "mentioned" && ctx.within(l.locationId, rule.locationId));
    const moment = here ? ctx.time.ofNode(link.nodeId) : null;
    if (!moment || !comesBefore(moment, limit)) continue;
    out.push({
      targets: [{ kind: "character", id: rule.characterId }, { kind: "node", id: link.nodeId }, ruleTarget(rule)],
      params: params(ctx.nodeLabel(link.nodeId)),
    });
  }
  for (const event of ctx.snapshot.plot?.events ?? []) {
    if (!event.locationId || !ctx.within(event.locationId, rule.locationId)) continue;
    if (!event.characterIds.includes(rule.characterId) && event.povId !== rule.characterId) continue;
    const moment = ctx.time.ofEvent(event.id);
    if (!moment || !comesBefore(moment, limit)) continue;
    out.push({
      targets: [{ kind: "character", id: rule.characterId }, { kind: "event", id: event.id }, ruleTarget(rule)],
      params: params(ctx.eventLabel(event.id)),
    });
  }
  return out;
}

/** Une règle de l'univers par sorte ; chacune garde son propre message. */
const universe: CoherenceRule = {
  id: "universe.rules",
  family: "universe",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const rule of ctx.snapshot.universeRules) {
      const drafts =
        rule.kind === "onlyGroup"
          ? checkOnlyGroup(ctx, rule)
          : rule.kind === "forbiddenPlace"
            ? checkForbiddenPlace(ctx, rule)
            : rule.kind === "forbiddenEra"
              ? checkForbiddenEra(ctx, rule)
              : rule.kind === "cost"
                ? checkCost(ctx, rule)
                : checkNoEntryBefore(ctx, rule);
      for (const draft of drafts) {
        out.push({
          ...draft,
          rule: `universe.${rule.kind}`,
          message: `coherence:universe.kinds.${rule.kind}.message`,
          // Un coût oublié est souvent un simple oubli de note.
          severity: rule.kind === "cost" ? "info" : "error",
          params: { ...draft.params, note: rule.note.trim() },
        });
      }
    }
    return out;
  },
};

export const UNIVERSE_RULES: CoherenceRule[] = [unmastered, universe];
