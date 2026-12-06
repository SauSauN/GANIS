import { spanHas, type CoherenceContext } from "./context";
import { comesAfter, type Basis } from "./time";
import type { CoherenceRule, CoherenceTarget, IssueDraft } from "./types";

/*
 * Règles de la phase 2 : objets et lieux.
 *
 * Un statut (détruit, perdu…) vaut à partir d'un moment que l'auteur note
 * dans la carte « Cohérence » de la fiche (`statusSince`). Les liens du monde
 * (possède, utilise, se trouve dans) sont bornés dans l'ordre de lecture.
 */

/** Statuts d'un objet qui le retirent de l'histoire. */
export const ITEM_GONE = new Set(["destroyed", "lost"]);
/** Statuts d'un lieu où l'on ne peut plus se trouver. */
export const PLACE_GONE = new Set(["destroyed", "lost"]);

const bySeverity = (basis: Basis) => (basis === "chronology" ? "error" : "warning");

/** Un objet détruit ou perdu qui réapparaît. */
const itemAfterLoss: CoherenceRule = {
  id: "items.afterLoss",
  family: "items",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const item of ctx.snapshot.world.item ?? []) {
      const status = ctx.statusOf("item", item.id);
      if (!ITEM_GONE.has(status)) continue;
      const ref = ctx.facts("item", item.id).statusSince;
      const since = ctx.time.ofRef(ref);
      if (!since) continue;
      for (const seen of ctx.entryAppearances("item", item.id)) {
        if ((seen.target.kind === "event" && seen.target.id === ref?.eventId) || (seen.target.kind === "node" && seen.target.id === ref?.nodeId)) continue;
        const basis = comesAfter(seen.moment, since);
        if (!basis) continue;
        out.push({
          targets: [{ kind: "item", id: item.id }, seen.target],
          severity: bySeverity(basis),
          params: { item: ctx.nameOf("item", item.id), status, where: seen.label },
        });
      }
    }
    return out;
  },
};

/** Une scène ou un événement dans un lieu détruit (ou un lieu qu'il contenait). */
const placeAfterDestruction: CoherenceRule = {
  id: "places.afterDestruction",
  family: "places",
  severity: "error",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const place of ctx.snapshot.locations) {
      if (!PLACE_GONE.has(place.status)) continue;
      const ref = ctx.facts("location", place.id).statusSince;
      const since = ctx.time.ofRef(ref);
      if (!since) continue;
      const uses: Array<{ target: CoherenceTarget; label: string; locationId: string }> = [];
      for (const link of ctx.snapshot.links.locations) {
        if (link.role === "mentioned" || !ctx.within(link.locationId, place.id)) continue;
        uses.push({ target: { kind: "node", id: link.nodeId }, label: ctx.nodeLabel(link.nodeId), locationId: link.locationId });
      }
      for (const event of ctx.snapshot.plot?.events ?? []) {
        if (!event.locationId || !ctx.within(event.locationId, place.id)) continue;
        uses.push({ target: { kind: "event", id: event.id }, label: ctx.eventLabel(event.id), locationId: event.locationId });
      }
      for (const use of uses) {
        if ((use.target.kind === "event" && use.target.id === ref?.eventId) || (use.target.kind === "node" && use.target.id === ref?.nodeId)) continue;
        const moment = use.target.kind === "node" ? ctx.time.ofNode(use.target.id) : ctx.time.ofEvent(use.target.id);
        const basis = moment && comesAfter(moment, since);
        if (!basis) continue;
        out.push({
          targets: [{ kind: "location", id: place.id }, use.target],
          severity: bySeverity(basis),
          params: { place: ctx.nameOf("location", place.id), status: place.status, where: use.label, inner: ctx.nameOf("location", use.locationId) },
        });
      }
    }
    return out;
  },
};

/** Propriétaires et usagers d'un objet à une place de lecture (liens « possède » et « utilise »). */
function holdersAt(ctx: CoherenceContext, itemId: string, read: number | null) {
  return ctx.snapshot.worldLinks.filter(
    (w) => (w.type === "owns" || w.type === "uses") && w.targetKind === "item" && w.targetId === itemId && spanHas(ctx.spanOf(w), read),
  );
}

/** Factions dont un personnage est membre à une place de lecture. */
function groupsOf(ctx: CoherenceContext, characterId: string, read: number | null): Set<string> {
  const out = new Set<string>();
  for (const w of ctx.snapshot.worldLinks) {
    if (w.sourceKind !== "character" || w.sourceId !== characterId) continue;
    if (!["memberOf", "belongsTo", "leads", "founded"].includes(w.type) || !spanHas(ctx.spanOf(w), read)) continue;
    out.add(`${w.targetKind}:${w.targetId}`);
  }
  return out;
}

/** Un objet utilisé dans un événement où ni son propriétaire ni son usager n'est présent. */
const usedWithoutHolder: CoherenceRule = {
  id: "items.usedWithoutHolder",
  family: "items",
  severity: "info",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const event of ctx.snapshot.plot?.events ?? []) {
      const people = [...new Set([...event.characterIds, ...(event.povId ? [event.povId] : [])])].filter((id) => ctx.exists("character", id));
      if (!people.length) continue;
      const read = ctx.time.ofEvent(event.id)?.read ?? null;
      for (const entry of event.entries) {
        if (entry.kind !== "item" || !ctx.exists("item", entry.id)) continue;
        const holders = holdersAt(ctx, entry.id, read);
        if (!holders.length) continue;
        const present = holders.some((h) =>
          h.sourceKind === "character" ? people.includes(h.sourceId) : people.some((p) => groupsOf(ctx, p, read).has(`${h.sourceKind}:${h.sourceId}`)),
        );
        if (present) continue;
        out.push({
          targets: [
            { kind: "event", id: event.id },
            { kind: "item", id: entry.id },
          ],
          params: {
            item: ctx.nameOf("item", entry.id),
            event: ctx.eventLabel(event.id),
            holders: holders.map((h) => ctx.nameOf(h.sourceKind, h.sourceId)).join(", "),
          },
        });
      }
    }
    return out;
  },
};

/** Un objet dans une scène alors qu'il se trouve ailleurs (lien « se trouve dans »), sans personne pour l'apporter. */
const notWhereItIs: CoherenceRule = {
  id: "items.notWhereItIs",
  family: "items",
  severity: "info",
  check(ctx) {
    const out: IssueDraft[] = [];
    for (const link of ctx.snapshot.links.entries) {
      if (link.kind !== "item" || link.role === "mentioned" || !ctx.exists("item", link.entryId)) continue;
      const read = ctx.order.get(link.nodeId);
      if (read === undefined) continue;
      const places = ctx.snapshot.links.locations.filter((l) => l.nodeId === link.nodeId && ctx.exists("location", l.locationId)).map((l) => l.locationId);
      if (!places.length) continue;
      const stored = ctx.snapshot.worldLinks.filter(
        (w) => w.type === "locatedIn" && w.sourceKind === "item" && w.sourceId === link.entryId && w.targetKind === "location" && spanHas(ctx.spanOf(w), read),
      );
      for (const where of stored) {
        if (places.some((p) => ctx.related(p, where.targetId))) continue;
        // Un propriétaire ou un usager présent dans la scène a pu l'apporter.
        const present = new Set(ctx.snapshot.links.characters.filter((c) => c.nodeId === link.nodeId).map((c) => c.characterId));
        if (holdersAt(ctx, link.entryId, read).some((h) => h.sourceKind === "character" && present.has(h.sourceId))) continue;
        out.push({
          targets: [
            { kind: "item", id: link.entryId },
            { kind: "node", id: link.nodeId },
          ],
          params: {
            item: ctx.nameOf("item", link.entryId),
            place: ctx.nameOf("location", where.targetId),
            scene: ctx.nodeLabel(link.nodeId),
          },
        });
      }
    }
    return out;
  },
};

export const WORLD_RULES: CoherenceRule[] = [itemAfterLoss, placeAfterDestruction, usedWithoutHolder, notWhereItIs];
