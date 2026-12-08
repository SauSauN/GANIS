import { computeIssues, readingOrder, type PlotEvent } from "@/lib/plot";
import type { FamilyLink, WorldLinkKind } from "@/types";
import { overlaps, type CoherenceContext, type Span } from "./context";
import { DATA_RULES } from "./rulesData";
import { TIME_RULES } from "./rulesTime";
import { UNIVERSE_RULES } from "./rulesUniverse";
import { WORLD_RULES } from "./rulesWorld";
import type { CoherenceRule, CoherenceTarget, IssueDraft } from "./types";

/*
 * Règles du moteur de cohérence. Chaque règle est une fonction pure de
 * l'instantané. Celles de ce fichier n'ont besoin que des données déjà
 * saisies ; les autres sont dans `rulesTime.ts` (temps, personnages),
 * `rulesWorld.ts` (objets, lieux) et `rulesUniverse.ts` (pouvoirs, règles
 * de l'univers).
 *
 * Les bornes des liens (`since_node` / `until_node`) se posent sur l'ordre
 * du récit (le découpage) : c'est sur lui que se comparent les périodes.
 */

// ----------------------------------------------------------------------------
// Temps
// ----------------------------------------------------------------------------

/** Un lien qui commence après avoir fini. */
const boundsReversed: CoherenceRule = {
  id: "time.boundsReversed",
  family: "time",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    const reversed = (link: { sinceNode: string | null; untilNode: string | null }) => {
      if (!link.sinceNode || !link.untilNode) return false;
      const { from, to } = ctx.spanOf(link);
      return Number.isFinite(from) && Number.isFinite(to) && from > to;
    };
    const bounds = (link: { sinceNode: string | null; untilNode: string | null }) => ({
      since: ctx.nodeLabel(link.sinceNode!),
      until: ctx.nodeLabel(link.untilNode!),
    });

    for (const r of ctx.snapshot.relations) {
      if (!reversed(r)) continue;
      out.push({
        targets: [
          { kind: "character", id: r.sourceId },
          { kind: "relation", id: r.id },
        ],
        params: { from: ctx.nameOf("character", r.sourceId), to: ctx.nameOf("character", r.targetId), ...bounds(r) },
      });
    }
    for (const l of ctx.snapshot.placeLinks) {
      if (!reversed(l)) continue;
      out.push({
        targets: [
          { kind: "character", id: l.characterId },
          { kind: "placeLink", id: l.id },
        ],
        params: { from: ctx.nameOf("character", l.characterId), to: ctx.nameOf("location", l.locationId), ...bounds(l) },
      });
    }
    for (const w of ctx.snapshot.worldLinks) {
      if (!reversed(w)) continue;
      out.push({
        targets: [
          { kind: w.sourceKind, id: w.sourceId },
          { kind: "worldLink", id: w.id },
        ],
        params: { from: ctx.nameOf(w.sourceKind, w.sourceId), to: ctx.nameOf(w.targetKind, w.targetId), ...bounds(w) },
      });
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Famille
// ----------------------------------------------------------------------------

/**
 * Écart de génération de chaque lien familial, de la source vers la cible
 * (1 : la source a une génération de plus). Le couple n'en a pas.
 */
const GENERATION: Partial<Record<FamilyLink, number>> = { parent: 1, grandparent: 2, auntUncle: 1, sibling: 0, cousin: 0 };

/** Généalogie qui tourne en rond : quelqu'un finit par être son propre ancêtre. */
const familyCycle: CoherenceRule = {
  id: "family.cycle",
  family: "family",
  severity: "error",
  check(ctx) {
    // Arête « plus âgé que » : parent, grand-parent, oncle ou tante → la cible.
    const older = new Map<string, string[]>();
    for (const r of ctx.snapshot.relations) {
      if (r.type !== "family" || !r.familyLink || !GENERATION[r.familyLink]) continue;
      older.set(r.sourceId, [...(older.get(r.sourceId) ?? []), r.targetId]);
    }

    const out: IssueDraft[] = [];
    const reported = new Set<string>();
    const state = new Map<string, "open" | "done">();
    const path: string[] = [];

    const visit = (id: string) => {
      state.set(id, "open");
      path.push(id);
      for (const next of older.get(id) ?? []) {
        if (state.get(next) === "open") {
          const cycle = path.slice(path.indexOf(next));
          const key = [...cycle].sort().join("|");
          if (!reported.has(key)) {
            reported.add(key);
            out.push({
              targets: cycle.map((c) => ({ kind: "character" as const, id: c })),
              params: { names: [...cycle, next].map((c) => ctx.nameOf("character", c)).join(" → ") },
            });
          }
        } else if (!state.has(next)) {
          visit(next);
        }
      }
      path.pop();
      state.set(id, "done");
    };
    for (const id of [...older.keys()].sort()) if (!state.has(id)) visit(id);
    return out;
  },
};

/** Deux personnages reliés par des liens familiaux qui s'excluent (parent et frère, parent et cousin…). */
const familyConflict: CoherenceRule = {
  id: "family.conflictingLinks",
  family: "family",
  severity: "warning",
  check(ctx) {
    const byPair = new Map<string, { a: string; b: string; links: Set<FamilyLink> }>();
    for (const r of ctx.snapshot.relations) {
      if (r.type !== "family" || !r.familyLink || GENERATION[r.familyLink] === undefined) continue;
      const [a, b] = [r.sourceId, r.targetId].sort();
      const entry = byPair.get(`${a}|${b}`) ?? { a, b, links: new Set<FamilyLink>() };
      entry.links.add(r.familyLink);
      byPair.set(`${a}|${b}`, entry);
    }
    const out: IssueDraft[] = [];
    for (const { a, b, links } of byPair.values()) {
      // Un seul lien, même posé dans les deux sens (A parent de B et B parent
      // de A) : c'est un cycle, signalé par la règle précédente.
      if (links.size < 2) continue;
      out.push({
        targets: [
          { kind: "character", id: a },
          { kind: "character", id: b },
        ],
        params: { a: ctx.nameOf("character", a), b: ctx.nameOf("character", b), links: [...links].sort().join(", ") },
      });
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Relations
// ----------------------------------------------------------------------------

const WARM = new Set(["love", "friendship", "alliance"]);

/** Amour, amitié ou alliance et inimitié entre les deux mêmes personnages, au même moment. */
const opposedRelations: CoherenceRule = {
  id: "relations.opposed",
  family: "relations",
  severity: "info",
  check(ctx) {
    const out: IssueDraft[] = [];
    const relations = ctx.snapshot.relations;
    const pair = (a: string, b: string) => [a, b].sort().join("|");
    const seen = new Set<string>();
    for (const warm of relations) {
      if (!WARM.has(warm.type)) continue;
      for (const cold of relations) {
        if (cold.type !== "enmity" || pair(cold.sourceId, cold.targetId) !== pair(warm.sourceId, warm.targetId)) continue;
        if (!overlaps(ctx.spanOf(warm), ctx.spanOf(cold))) continue;
        const key = `${warm.id}|${cold.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          targets: [
            { kind: "character", id: warm.sourceId },
            { kind: "character", id: warm.targetId },
            { kind: "relation", id: warm.id },
            { kind: "relation", id: cold.id },
          ],
          params: { a: ctx.nameOf("character", warm.sourceId), b: ctx.nameOf("character", warm.targetId), warm: warm.type },
        });
      }
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Objets
// ----------------------------------------------------------------------------

/** Un objet possédé par deux propriétaires différents au même moment. */
const sharedOwnership: CoherenceRule = {
  id: "items.multipleOwners",
  family: "items",
  severity: "warning",
  check(ctx) {
    const owns = ctx.snapshot.worldLinks.filter((w) => w.type === "owns" && w.targetKind === "item");
    const out: IssueDraft[] = [];
    for (let i = 0; i < owns.length; i++) {
      for (let j = i + 1; j < owns.length; j++) {
        const a = owns[i];
        const b = owns[j];
        if (a.targetId !== b.targetId || (a.sourceKind === b.sourceKind && a.sourceId === b.sourceId)) continue;
        if (!overlaps(ctx.spanOf(a), ctx.spanOf(b))) continue;
        out.push({
          // Objet marqué unique dans sa fiche : ce n'est plus un partage possible.
          severity: ctx.facts("item", a.targetId).unique ? "error" : undefined,
          targets: [
            { kind: "item", id: a.targetId },
            { kind: a.sourceKind, id: a.sourceId },
            { kind: b.sourceKind, id: b.sourceId },
          ],
          params: {
            item: ctx.nameOf("item", a.targetId),
            a: ctx.nameOf(a.sourceKind, a.sourceId),
            b: ctx.nameOf(b.sourceKind, b.sourceId),
          },
        });
      }
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Pouvoirs
// ----------------------------------------------------------------------------

/** Liens qui font appartenir à un groupe (faction, peuple). */
const MEMBERSHIP = new Set(["memberOf", "belongsTo", "leads", "founded"]);
/** Liens qui font pratiquer une magie. */
const PRACTICE = new Set(["masters", "teaches"]);

/** Un personnage pratique une magie que son groupe interdit. */
const forbiddenMagic: CoherenceRule = {
  id: "powers.forbiddenMagic",
  family: "powers",
  severity: "info",
  check(ctx) {
    const links = ctx.snapshot.worldLinks;
    const forbids = links.filter((w) => w.type === "forbids" && w.targetKind === "magic");
    if (!forbids.length) return [];
    const out: IssueDraft[] = [];
    const common = (...spans: Span[]) => Math.max(...spans.map((s) => s.from)) <= Math.min(...spans.map((s) => s.to));

    for (const practice of links) {
      if (!PRACTICE.has(practice.type) || practice.targetKind !== "magic") continue;
      const who = { kind: practice.sourceKind, id: practice.sourceId };
      for (const member of links) {
        if (!MEMBERSHIP.has(member.type) || member.sourceKind !== who.kind || member.sourceId !== who.id) continue;
        for (const ban of forbids) {
          if (ban.targetId !== practice.targetId || ban.sourceKind !== member.targetKind || ban.sourceId !== member.targetId) continue;
          if (!common(ctx.spanOf(practice), ctx.spanOf(member), ctx.spanOf(ban))) continue;
          out.push({
            targets: [who, { kind: "magic", id: practice.targetId }, { kind: ban.sourceKind, id: ban.sourceId }],
            params: {
              who: ctx.nameOf(who.kind, who.id),
              magic: ctx.nameOf("magic", practice.targetId),
              group: ctx.nameOf(ban.sourceKind, ban.sourceId),
            },
          });
        }
      }
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Lieux
// ----------------------------------------------------------------------------

/** Le lieu d'un événement n'est pas celui de la scène où il est raconté (ni un lieu qui le contient ou qu'il contient). */
const eventPlaceNotInScene: CoherenceRule = {
  id: "places.eventNotInScene",
  family: "places",
  severity: "info",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const parentOf = new Map(ctx.snapshot.locations.map((l) => [l.id, l.parentId]));
    const chain = (id: string) => {
      const out = new Set<string>();
      for (let at: string | null | undefined = id; at && !out.has(at); at = parentOf.get(at)) out.add(at);
      return out;
    };
    const related = (a: string, b: string) => chain(a).has(b) || chain(b).has(a);

    const out: IssueDraft[] = [];
    for (const event of plot.events) {
      if (!event.locationId || !event.nodeId || !ctx.order.has(event.nodeId) || !ctx.exists("location", event.locationId)) continue;
      const places = ctx.snapshot.links.locations.filter((l) => l.nodeId === event.nodeId && ctx.exists("location", l.locationId)).map((l) => l.locationId);
      if (!places.length || places.some((p) => related(p, event.locationId!))) continue;
      out.push({
        targets: [
          { kind: "event", id: event.id },
          { kind: "node", id: event.nodeId },
          { kind: "location", id: event.locationId },
        ],
        params: {
          event: eventTitle(ctx, event),
          place: ctx.nameOf("location", event.locationId),
          scene: ctx.nodeLabel(event.nodeId),
          scenePlaces: places.map((p) => ctx.nameOf("location", p)).join(", "),
        },
      });
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Trame
// ----------------------------------------------------------------------------

function eventTitle(ctx: CoherenceContext, event: PlotEvent): string {
  return event.title.trim() || ctx.snapshot.untitled;
}

/** Les repères de la trame (`computeIssues`), repris tels quels. */
const plotBoard: CoherenceRule = {
  id: "plot.board",
  family: "plot",
  severity: "info",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const kinds = { event: "event", lane: "lane", link: "plotLink", mystery: "mystery" } as const;
    return computeIssues(plot, ctx.snapshot.untitled).map((issue) => ({
      rule: `plot.${issue.key}`,
      message: `plot:issues.${issue.key}`,
      severity: issue.severity,
      params: issue.params,
      targets: issue.target ? [{ kind: kinds[issue.target.type], id: issue.target.id }] : [],
    }));
  },
};

/** Un indice planté après la révélation de son mystère, dans l'ordre de lecture. */
const clueAfterReveal: CoherenceRule = {
  id: "plot.clueAfterReveal",
  family: "plot",
  severity: "warning",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const rank = new Map(readingOrder(plot, ctx.order).map((event, index) => [event.id, index]));
    const out: IssueDraft[] = [];
    for (const clue of plot.clues) {
      const mystery = plot.mysteries.find((m) => m.id === clue.mysteryId);
      if (!mystery?.payoffEventId || !clue.eventId) continue;
      const planted = rank.get(clue.eventId);
      const revealed = rank.get(mystery.payoffEventId);
      if (planted === undefined || revealed === undefined || planted <= revealed) continue;
      out.push({
        targets: [
          { kind: "event", id: clue.eventId },
          { kind: "mystery", id: mystery.id },
        ],
        params: { clue: clue.text.trim() || ctx.snapshot.untitled, question: mystery.question.trim() || ctx.snapshot.untitled },
      });
    }
    return out;
  },
};

/** Un personnage présent dans un événement mais absent de la scène qui le raconte. */
const characterMissingFromScene: CoherenceRule = {
  id: "plot.characterNotInScene",
  family: "plot",
  severity: "info",
  check(ctx) {
    const plot = ctx.snapshot.plot;
    if (!plot) return [];
    const out: IssueDraft[] = [];
    for (const event of plot.events) {
      if (!event.nodeId || !ctx.order.has(event.nodeId)) continue;
      const present = new Set(ctx.snapshot.links.characters.filter((l) => l.nodeId === event.nodeId).map((l) => l.characterId));
      // Personne n'est encore lié à la scène : l'auteur ne s'en sert pas, rien à comparer.
      if (!present.size) continue;
      for (const id of event.characterIds) {
        if (present.has(id) || !ctx.exists("character", id)) continue;
        out.push({
          targets: [
            { kind: "event", id: event.id },
            { kind: "node", id: event.nodeId },
            { kind: "character", id },
          ],
          params: { name: ctx.nameOf("character", id), event: eventTitle(ctx, event), scene: ctx.nodeLabel(event.nodeId) },
        });
      }
    }
    return out;
  },
};

// ----------------------------------------------------------------------------
// Registre
// ----------------------------------------------------------------------------

export const RULES: CoherenceRule[] = [
  ...DATA_RULES,
  boundsReversed,
  ...TIME_RULES,
  familyCycle,
  familyConflict,
  opposedRelations,
  eventPlaceNotInScene,
  sharedOwnership,
  ...WORLD_RULES,
  forbiddenMagic,
  ...UNIVERSE_RULES,
  clueAfterReveal,
  characterMissingFromScene,
  plotBoard,
];

/** Sortes de fiches qui s'ouvrent dans un onglet. */
export const SHEET_KINDS: ReadonlySet<CoherenceTarget["kind"]> = new Set<WorldLinkKind | "node">([
  "character",
  "location",
  "item",
  "species",
  "faction",
  "people",
  "magic",
  "node",
]);
