import { describe, expect, it } from "vitest";
import { blankPlot, type PlotData, type PlotEvent } from "@/lib/plot";
import fr from "@/i18n/locales/fr/coherence.json";
import en from "@/i18n/locales/en/coherence.json";
import type { CharacterLocation, NodeCharacterLink, NodeLocationLink, Relation, StructureNode, WorldLink, WorldLinkKind } from "@/types";
import { issueKey, runCoherence, runRules } from "./engine";
import { RULES } from "./rules";
import { comparableName, editDistance, MISSING_KINDS } from "./rulesData";
import { deleteUniverseRule, dismiss, normalizeCoherenceSettings, pruneDismissed, restore, saveUniverseRule, setFacts, setRuleEnabled } from "./settings";
import { buildTimeResolver, comesAfter, dateInterval } from "./time";
import type { CoherenceSnapshot, EntityFacts, UniverseRule } from "./types";

const at = "2026-11-28T00:00:00Z";

const node = (id: string, parentId: string | null, level: number, position: number): StructureNode => ({
  id,
  parentId,
  level,
  title: id,
  summary: "",
  position,
  numbered: true,
  number: null,
  contentWords: 0,
  wordGoal: null,
  writingStatus: null,
  narrativePerson: null,
  narrativeTense: null,
  narrativeGoal: "",
  pageGoal: null,
  scriptStatus: null,
  rhythm: null,
  pageTurn: false,
  productionStage: null,
  logline: "",
  runtimeGoal: null,
  episodeStatus: null,
  writer: "",
  scenePlace: null,
  sceneLocationId: null,
  sceneTime: null,
  createdAt: at,
  updatedAt: at,
});

const relation = (id: string, sourceId: string, targetId: string, extra: Partial<Relation> = {}): Relation => ({
  id,
  sourceId,
  targetId,
  type: "friendship",
  label: "",
  description: "",
  directed: false,
  intensity: 3,
  sentiment: "neutral",
  sinceNode: null,
  untilNode: null,
  familyLink: null,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const parent = (id: string, sourceId: string, targetId: string, familyLink: Relation["familyLink"] = "parent") =>
  relation(id, sourceId, targetId, { type: "family", familyLink, directed: true });

const worldLink = (
  id: string,
  sourceKind: WorldLinkKind,
  sourceId: string,
  type: string,
  targetKind: WorldLinkKind,
  targetId: string,
  extra: Partial<WorldLink> = {},
): WorldLink => ({
  id,
  sourceKind,
  sourceId,
  targetKind,
  targetId,
  type,
  label: "",
  description: "",
  sinceNode: null,
  untilNode: null,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const placeLink = (id: string, characterId: string, locationId: string, extra: Partial<CharacterLocation> = {}): CharacterLocation => ({
  id,
  characterId,
  locationId,
  type: "lives",
  label: "",
  description: "",
  sinceNode: null,
  untilNode: null,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const ev = (id: string, extra: Partial<PlotEvent> = {}): PlotEvent => ({
  id,
  laneId: "main",
  row: 0,
  title: id,
  note: "",
  pivot: true,
  status: "idea",
  tags: [],
  characterIds: [],
  povId: null,
  locationId: null,
  entries: [],
  nodeId: null,
  alsoNodeIds: [],
  noteIds: [],
  date: "",
  year: null,
  yearEnd: null,
  yearDetail: null,
  yearEndDetail: null,
  words: 0,
  ...extra,
});

const who = (nodeId: string, characterId: string): NodeCharacterLink => ({ nodeId, characterId, role: "present", state: "", createdAt: at });
const where = (nodeId: string, locationId: string): NodeLocationLink => ({ nodeId, locationId, role: "setting", createdAt: at });

/** Chapitre 1 (scènes s1, s2), chapitre 2 (scène s3). */
const NODES = [node("c1", null, 0, 0), node("s1", "c1", 1, 0), node("s2", "c1", 1, 1), node("c2", null, 0, 1), node("s3", "c2", 1, 0)];

function snapshot(extra: Partial<CoherenceSnapshot> = {}): CoherenceSnapshot {
  return {
    characters: ["lea", "marc", "orvel", "ines"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), status: "alive", fields: {} })),
    locations: [
      { id: "ville", name: "Ville", parentId: null, status: "existing" },
      { id: "taverne", name: "Taverne", parentId: "ville", status: "existing" },
      { id: "foret", name: "Forêt", parentId: null, status: "existing" },
    ],
    world: {
      item: [{ id: "epee", name: "Épée", status: "intact" }],
      faction: [{ id: "ordre", name: "Ordre", status: "active" }],
      people: [{ id: "elfes", name: "Elfes", status: "living" }],
      magic: [{ id: "feu", name: "Feu", status: "active" }],
    },
    facts: {},
    universeRules: [],
    relations: [],
    worldLinks: [],
    placeLinks: [],
    nodes: NODES,
    links: { characters: [], locations: [], entries: [] },
    plot: null,
    nodeLabel: (id) => id.toUpperCase(),
    untitled: "Sans titre",
    ...extra,
  };
}

function plot(events: PlotEvent[], patch: (data: PlotData) => void = () => {}): PlotData {
  const data = blankPlot("Principale");
  data.lanes = [{ id: "main", name: "Principale", color: "#e0483d", main: true, hidden: false, characterId: null }];
  data.events = events;
  patch(data);
  return data;
}

const rulesOf = (snap: CoherenceSnapshot) => runRules(snap).map((issue) => issue.rule);

/** Moment : une scène, une année ou un événement. */
const when = (nodeId: string | null = null, year: number | null = null, eventId: string | null = null) => ({ eventId, nodeId, year });
const withFacts = (facts: Record<string, EntityFacts>, extra: Partial<CoherenceSnapshot> = {}) => snapshot({ facts, ...extra });

describe("moteur de cohérence", () => {
  it("ne signale rien sur un projet vide", () => {
    expect(runRules(snapshot())).toEqual([]);
  });

  it("repère un lien qui finit avant de commencer", () => {
    const snap = snapshot({
      relations: [relation("r1", "lea", "marc", { sinceNode: "s3", untilNode: "s1" }), relation("r2", "lea", "orvel", { sinceNode: "s1", untilNode: "s3" })],
      placeLinks: [placeLink("p1", "lea", "ville", { sinceNode: "c2", untilNode: "c1" })],
      worldLinks: [worldLink("w1", "character", "marc", "owns", "item", "epee", { sinceNode: "s2", untilNode: "s1" })],
    });
    const issues = runRules(snap).filter((i) => i.rule === "time.boundsReversed");
    expect(issues.map((i) => i.targets[1].id).sort()).toEqual(["p1", "r1", "w1"]);
    expect(issues.every((i) => i.severity === "error")).toBe(true);
    expect(issues.find((i) => i.targets[1].id === "r1")?.params).toMatchObject({ from: "Lea", to: "Marc", since: "S3", until: "S1" });
  });

  it("ignore une borne qui n'existe plus", () => {
    const snap = snapshot({ relations: [relation("r1", "lea", "marc", { sinceNode: "disparu", untilNode: "s1" })] });
    expect(rulesOf(snap)).not.toContain("time.boundsReversed");
  });

  it("repère une généalogie qui tourne en rond, une seule fois", () => {
    const snap = snapshot({ relations: [parent("r1", "lea", "marc"), parent("r2", "marc", "orvel"), parent("r3", "orvel", "lea", "grandparent")] });
    const cycles = runRules(snap).filter((i) => i.rule === "family.cycle");
    expect(cycles).toHaveLength(1);
    expect(cycles[0].params.names).toBe("Lea → Marc → Orvel → Lea");
  });

  it("repère deux parents l'un de l'autre", () => {
    const snap = snapshot({ relations: [parent("r1", "lea", "marc"), parent("r2", "marc", "lea")] });
    expect(rulesOf(snap)).toEqual(["family.cycle"]);
  });

  it("accepte une famille ordinaire", () => {
    const snap = snapshot({
      relations: [
        parent("r1", "lea", "marc"),
        parent("r2", "lea", "orvel"),
        parent("r3", "marc", "orvel", "sibling"),
        parent("r4", "ines", "marc", "grandparent"),
      ],
    });
    expect(runRules(snap)).toEqual([]);
  });

  it("repère des liens familiaux qui s'excluent", () => {
    const snap = snapshot({ relations: [parent("r1", "lea", "marc"), parent("r2", "marc", "lea", "sibling")] });
    expect(rulesOf(snap)).toEqual(["family.conflictingLinks"]);
  });

  it("repère l'amitié et l'inimitié au même moment, pas l'une après l'autre", () => {
    const together = snapshot({ relations: [relation("r1", "lea", "marc"), relation("r2", "marc", "lea", { type: "enmity" })] });
    expect(rulesOf(together)).toEqual(["relations.opposed"]);

    const turned = snapshot({
      relations: [relation("r1", "lea", "marc", { untilNode: "s1" }), relation("r2", "marc", "lea", { type: "enmity", sinceNode: "s2" })],
    });
    expect(rulesOf(turned)).toEqual([]);
  });

  it("repère un objet à deux propriétaires au même moment", () => {
    const shared = snapshot({
      worldLinks: [
        worldLink("w1", "character", "lea", "owns", "item", "epee"),
        worldLink("w2", "faction", "ordre", "owns", "item", "epee", { sinceNode: "s2" }),
      ],
    });
    expect(rulesOf(shared)).toEqual(["items.multipleOwners"]);

    const handedOver = snapshot({
      worldLinks: [
        worldLink("w1", "character", "lea", "owns", "item", "epee", { untilNode: "s1" }),
        worldLink("w2", "character", "marc", "owns", "item", "epee", { sinceNode: "s2" }),
      ],
    });
    expect(rulesOf(handedOver)).toEqual([]);
  });

  it("repère une magie pratiquée malgré l'interdit du groupe", () => {
    const base = [worldLink("w1", "character", "lea", "memberOf", "faction", "ordre"), worldLink("w2", "faction", "ordre", "forbids", "magic", "feu")];
    expect(rulesOf(snapshot({ worldLinks: [...base, worldLink("w3", "character", "lea", "masters", "magic", "feu")] }))).toEqual(["powers.forbiddenMagic"]);
    // Elle quitte l'Ordre avant d'apprendre la magie.
    const left = [
      worldLink("w1", "character", "lea", "memberOf", "faction", "ordre", { untilNode: "s1" }),
      base[1],
      worldLink("w3", "character", "lea", "masters", "magic", "feu", { sinceNode: "s3" }),
    ];
    expect(rulesOf(snapshot({ worldLinks: left }))).toEqual([]);
  });

  it("repère un événement placé ailleurs que sa scène, en tenant compte des lieux imbriqués", () => {
    const links = { characters: [], locations: [where("s1", "ville")], entries: [] };
    expect(rulesOf(snapshot({ links, plot: plot([ev("e1", { nodeId: "s1", locationId: "taverne" })]) }))).toEqual([]);
    expect(rulesOf(snapshot({ links, plot: plot([ev("e1", { nodeId: "s1", locationId: "foret" })]) }))).toEqual(["places.eventNotInScene"]);
    // Scène sans lieu : rien à comparer.
    expect(rulesOf(snapshot({ plot: plot([ev("e1", { nodeId: "s1", locationId: "foret" })]) }))).toEqual([]);
  });

  it("repère un personnage de l'événement absent de sa scène", () => {
    const links = { characters: [who("s1", "lea")], locations: [], entries: [] };
    const data = plot([ev("e1", { nodeId: "s1", characterIds: ["lea", "marc", "fantome"] })]);
    const issues = runRules(snapshot({ links, plot: data }));
    // « fantome » n'existe plus : signalé par data.missingReference, pas ici.
    expect(issues.map((i) => i.rule).sort()).toEqual(["data.missingReference", "plot.characterNotInScene"]);
    expect(issues.find((i) => i.rule === "plot.characterNotInScene")?.params.name).toBe("Marc");
  });

  it("repère un indice planté après la révélation", () => {
    const data = plot([ev("e1", { nodeId: "s1" }), ev("e2", { nodeId: "s3" })], (d) => {
      d.mysteries = [{ id: "m1", question: "Qui ?", status: "open", answer: "", payoff: "", payoffEventId: "e1" }];
      d.clues = [{ id: "k1", text: "Une plume", eventId: "e2", mysteryId: "m1" }];
    });
    expect(rulesOf(snapshot({ plot: data }))).toContain("plot.clueAfterReveal");
  });

  it("reprend les repères de la trame avec leurs propres textes", () => {
    const data = plot([ev("e1", { title: "" })]);
    const issue = runRules(snapshot({ plot: data })).find((i) => i.rule === "plot.untitled");
    expect(issue?.message).toBe("plot:issues.untitled");
    expect(issue?.targets).toEqual([{ kind: "event", id: "e1" }]);
  });

  it("donne une clé stable, indépendante de l'ordre des éléments", () => {
    expect(
      issueKey("r", [
        { kind: "character", id: "b" },
        { kind: "character", id: "a" },
      ]),
    ).toBe(
      issueKey("r", [
        { kind: "character", id: "a" },
        { kind: "character", id: "b" },
      ]),
    );
  });

  it("met de côté les signalements ignorés et saute les règles désactivées", () => {
    const snap = snapshot({ relations: [parent("r1", "lea", "marc"), parent("r2", "marc", "lea")] });
    const [issue] = runCoherence(snap).active;
    let settings = dismiss(normalizeCoherenceSettings(""), issue.id);
    expect(runCoherence(snap, settings)).toMatchObject({ active: [], dismissed: [{ id: issue.id }] });
    settings = restore(settings, issue.id);
    expect(runCoherence(snap, settings).active).toHaveLength(1);
    settings = setRuleEnabled(settings, "family.cycle", false);
    expect(runCoherence(snap, settings)).toEqual({ active: [], dismissed: [] });
  });

  it("oublie les signalements ignorés qui ne correspondent plus à rien", () => {
    const settings = dismiss(dismiss(normalizeCoherenceSettings(""), "a"), "b");
    expect(pruneDismissed(settings, new Set(["a", "b", "c"]))).toBe(settings);
    expect(pruneDismissed(settings, new Set(["b"])).dismissed).toEqual(["b"]);
  });

  it("remet en forme des réglages abîmés", () => {
    const empty = { version: 1, dismissed: [], disabledRules: [], facts: {}, universeRules: [] };
    expect(normalizeCoherenceSettings("pas du json")).toEqual(empty);
    expect(normalizeCoherenceSettings({ dismissed: ["a", "a", 3, ""], disabledRules: "x" })).toEqual({ ...empty, dismissed: ["a"] });
    const raw = {
      facts: {
        "character:lea": { birth: { year: "290", eventId: 3 }, death: { nodeId: "" }, unique: "oui" },
        "item:epee": { unique: true },
        "pas une clé": { unique: true },
      },
      universeRules: [
        { id: "u1", kind: "forbiddenPlace", magicId: "feu", locationId: "ville", note: 4 },
        { id: "u1", kind: "forbiddenPlace", magicId: "feu", locationId: "foret" },
        { id: "u2", kind: "onlyGroup", subjectKind: "arme", subjectId: "epee", groupKind: "faction", groupId: "ordre" },
        { id: "u3", kind: "inconnue" },
      ],
    };
    expect(normalizeCoherenceSettings(raw)).toEqual({
      ...empty,
      facts: { "character:lea": { birth: { eventId: null, nodeId: null, year: 290 } }, "item:epee": { unique: true } },
      universeRules: [{ id: "u1", kind: "forbiddenPlace", magicId: "feu", locationId: "ville", note: "" }],
    });
  });

  it("met à jour les repères et les règles de l'univers", () => {
    let settings = normalizeCoherenceSettings("");
    settings = setFacts(settings, "character:lea", { birth: when(null, 290) });
    settings = setFacts(settings, "character:lea", { death: when("s2") });
    expect(settings.facts["character:lea"]).toEqual({ birth: when(null, 290), death: when("s2") });
    settings = setFacts(settings, "character:lea", { birth: undefined, death: undefined });
    expect(settings.facts).toEqual({});
    const rule: UniverseRule = { id: "u1", kind: "cost", note: "", magicId: "feu", cost: "fatigue" };
    settings = saveUniverseRule(settings, rule);
    settings = saveUniverseRule(settings, { ...rule, cost: "une année de vie" });
    expect(settings.universeRules).toEqual([{ ...rule, cost: "une année de vie" }]);
    expect(saveUniverseRule(settings, { ...rule, id: "u2", magicId: "" })).toBe(settings);
    expect(deleteUniverseRule(settings, "u1").universeRules).toEqual([]);
  });

  it("a un texte pour chaque règle, en français et en anglais", () => {
    for (const rule of RULES) {
      if (rule.id === "plot.board") continue;
      const [family, name] = rule.id.split(".");
      for (const locale of [fr, en] as const) {
        const rules = locale.rules as Record<string, Record<string, { message: string; name: string }>>;
        expect(rules[family]?.[name]?.message, `${rule.id}.message`).toBeTruthy();
        expect(rules[family]?.[name]?.name, `${rule.id}.name`).toBeTruthy();
      }
    }
    for (const kind of MISSING_KINDS) {
      for (const locale of [fr, en] as const) {
        const missing = (locale.rules.data.missingReference.missing as Record<string, string>)[kind];
        expect(missing, `missing.${kind}`).toContain("{{source}}");
      }
    }
    for (const kind of ["onlyGroup", "forbiddenPlace", "forbiddenEra", "cost", "noEntryBefore"]) {
      for (const locale of [fr, en] as const) {
        const kinds = locale.universe.kinds as Record<string, { label: string; summary: string; message: string }>;
        expect(kinds[kind]?.message && kinds[kind]?.summary && kinds[kind]?.label, kind).toBeTruthy();
      }
    }
    const flat = (o: object, prefix = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
    expect(flat(en).sort()).toEqual(flat(fr).sort());
  });
});

// ----------------------------------------------------------------------------
// Phase 1 : le temps
// ----------------------------------------------------------------------------

describe("résolveur de temps", () => {
  const order = new Map(["c1", "s1", "s2", "c2", "s3"].map((id, i) => [id, i]));

  it("couvre l'année, le mois, le jour ou l'heure saisis", () => {
    expect(dateInterval(312, null, "hour")).toMatchObject({ interval: { start: 312, end: 313 }, fine: false });
    const day = dateInterval(312, { month: 3, day: 5, hour: null }, "hour");
    expect(day.fine).toBe(false);
    expect((day.interval.end - day.interval.start) * 366).toBeCloseTo(1);
    expect(dateInterval(312, { month: 3, day: 5, hour: 9 }, "hour").fine).toBe(true);
    // Précision du projet à l'année : le mois saisi ne compte pas.
    expect(dateInterval(312, { month: 3, day: 5, hour: 9 }, "year").interval).toEqual({ start: 312, end: 313 });
  });

  it("date une scène par ses événements, ou par ceux de ses sous-éléments", () => {
    const data = plot([ev("e1", { nodeId: "s1", year: 300 }), ev("e2", { nodeId: "s3", year: 280 })]);
    const time = buildTimeResolver(NODES, order, data);
    expect(time.ofNode("s1")).toEqual({ read: 1, readEnd: 1, time: { start: 300, end: 301 }, fine: false });
    expect(time.ofNode("c1")?.time).toEqual({ start: 300, end: 301 });
    expect(time.ofNode("s2")?.time).toBeNull();
  });

  it("date une scène qui raconte aussi un événement, sauf si elle a les siens", () => {
    const data = plot([ev("e1", { nodeId: "s1", year: 300, alsoNodeIds: ["s2", "s3"] }), ev("e2", { nodeId: "s3", year: 280 })]);
    const time = buildTimeResolver(NODES, order, data);
    expect(time.ofNode("s2")?.time).toEqual({ start: 300, end: 301 });
    // s3 a son propre événement : il l'emporte.
    expect(time.ofNode("s3")?.time).toEqual({ start: 280, end: 281 });
  });

  it("étend un chapitre jusqu'à sa dernière scène", () => {
    const time = buildTimeResolver(NODES, order, null);
    expect(time.ofNode("c1")).toMatchObject({ read: 0, readEnd: 2 });
    // Les scènes du chapitre 1 ne sont pas « après » le chapitre 1 ; celles du chapitre 2, si.
    expect(comesAfter(time.ofNode("s2")!, time.ofNode("c1")!)).toBeNull();
    expect(comesAfter(time.ofNode("s3")!, time.ofNode("c1")!)).toBe("reading");
  });

  it("préfère la chronologie à la lecture : un retour en arrière reste avant", () => {
    const data = plot([ev("e1", { nodeId: "s1", year: 300 }), ev("e2", { nodeId: "s3", year: 280 })]);
    const time = buildTimeResolver(NODES, order, data);
    expect(comesAfter(time.ofNode("s3")!, time.ofNode("s1")!)).toBeNull();
    expect(comesAfter(time.ofNode("s1")!, time.ofNode("s3")!)).toBe("chronology");
    expect(comesAfter(time.ofNode("s2")!, time.ofNode("s1")!)).toBe("reading");
  });
});

describe("règles du temps et des personnages", () => {
  it("repère une fin datée avant le début et une cause datée après son effet", () => {
    const data = plot([ev("e1", { year: 310, yearEnd: 305 }), ev("e2", { year: 320 }), ev("e3", { year: 300 })], (d) => {
      d.links = [{ id: "k1", from: "e2", to: "e3", kind: "impact", label: "", note: "" }];
    });
    const rules = rulesOf(snapshot({ plot: data }));
    expect(rules).toContain("time.endBeforeStart");
    expect(rules).toContain("time.causeAfterEffect");
  });

  it("repère un personnage présent après sa mort, sauf dans un retour en arrière daté", () => {
    const links = { characters: [who("s1", "lea"), who("s3", "lea")], locations: [], entries: [] };
    // Mort en s2, réapparition en s3 : rien n'est daté, on compare la lecture.
    const undated = runRules(withFacts({ "character:lea": { death: when("s2") } }, { links }));
    expect(undated.map((i) => `${i.rule}:${i.severity}`)).toEqual(["characters.afterDeath:warning"]);
    expect(undated[0].message).toBe("coherence:rules.characters.afterDeath.reading");

    // s3 est un souvenir daté avant la mort : rien à signaler.
    const flashback = plot([ev("mort", { nodeId: "s2", year: 300 }), ev("souvenir", { nodeId: "s3", year: 290 })]);
    expect(rulesOf(withFacts({ "character:lea": { death: when(null, null, "mort") } }, { links, plot: flashback }))).toEqual([]);

    // s3 est daté après la mort : contradiction sûre.
    const after = plot([ev("mort", { nodeId: "s2", year: 300 }), ev("suite", { nodeId: "s3", year: 305 })]);
    expect(runRules(withFacts({ "character:lea": { death: when(null, null, "mort") } }, { links, plot: after })).map((i) => i.severity)).toEqual(["error"]);
  });

  it("repère un personnage présent avant sa naissance, y compris lue dans sa fiche", () => {
    const data = plot([ev("e1", { year: 280, characterIds: ["lea", "marc"] })]);
    const snap = withFacts({ "character:lea": { birth: when(null, 290) } }, { plot: data });
    snap.characters[1].fields = { birthDate: "12 mars 295" };
    const issues = runRules(snap).filter((i) => i.rule === "characters.beforeBirth");
    expect(issues.map((i) => `${i.targets[0].id}:${i.severity}`).sort()).toEqual(["lea:error", "marc:warning"]);
  });

  it("repère un âge incompatible avec la naissance et le début du récit", () => {
    const snap = withFacts({ "character:lea": { birth: when(null, 290) } }, { plot: plot([ev("e1", { year: 310 })]) });
    snap.characters[0].fields = { age: "35 ans" };
    expect(rulesOf(snap)).toEqual(["characters.ageMismatch"]);
    snap.characters[0].fields = { age: "20 ans" };
    expect(rulesOf(snap)).toEqual([]);
  });

  it("repère un personnage à deux endroits à la même heure, pas le même jour sans heure", () => {
    const hour = { month: 3, day: 5, hour: 9 };
    const sameHour = plot(
      [
        ev("e1", { year: 312, yearDetail: hour, locationId: "ville", characterIds: ["lea"] }),
        ev("e2", { year: 312, yearDetail: hour, locationId: "foret", characterIds: ["lea"] }),
        ev("e3", { year: 312, yearDetail: hour, locationId: "taverne", characterIds: ["lea"] }),
      ],
      (d) => {
        d.timePrecision = "hour";
      },
    );
    // La Taverne est dans la Ville : seule la Forêt est en conflit (avec la Ville et avec la Taverne).
    expect(rulesOf(snapshot({ plot: sameHour })).filter((r) => r === "characters.ubiquity")).toHaveLength(2);

    const day = { month: 3, day: 5, hour: null };
    const sameDay = plot(
      [
        ev("e1", { year: 312, yearDetail: day, locationId: "ville", characterIds: ["lea"] }),
        ev("e2", { year: 312, yearDetail: day, locationId: "foret", characterIds: ["lea"] }),
      ],
      (d) => {
        d.timePrecision = "hour";
      },
    );
    expect(rulesOf(snapshot({ plot: sameDay }))).toEqual([]);
  });

  it("signale un personnage mort sans moment de la mort", () => {
    const snap = snapshot();
    snap.characters[0].status = "dead";
    expect(rulesOf(snap)).toEqual(["characters.deathUndated"]);
    snap.facts = { "character:lea": { death: when(null, 300) } };
    expect(rulesOf(snap)).toEqual([]);
  });

  it("repère un parent né après son enfant", () => {
    const snap = withFacts(
      { "character:lea": { birth: when(null, 300) }, "character:marc": { birth: when(null, 290) } },
      { relations: [parent("r1", "lea", "marc")] },
    );
    expect(rulesOf(snap)).toEqual(["family.parentYounger"]);
  });
});

// ----------------------------------------------------------------------------
// Phase 2 : objets et lieux
// ----------------------------------------------------------------------------

describe("règles des objets et des lieux", () => {
  const entry = (nodeId: string, entryId: string, role: "central" | "present" | "mentioned" = "present") => ({
    nodeId,
    kind: "item" as const,
    entryId,
    role,
    createdAt: at,
  });

  it("repère un objet détruit qui réapparaît, pas s'il est seulement cité", () => {
    const links = { characters: [], locations: [], entries: [entry("s3", "epee"), entry("s2", "epee", "mentioned")] };
    const snap = withFacts({ "item:epee": { statusSince: when("s1") } }, { links });
    snap.world.item![0].status = "destroyed";
    expect(rulesOf(snap)).toEqual(["items.afterLoss"]);
    snap.world.item![0].status = "intact";
    expect(rulesOf(snap)).toEqual([]);
  });

  it("repère une scène dans un lieu détruit, ou dans un lieu qu'il contenait", () => {
    const snap = withFacts({ "location:ville": { statusSince: when("s1") } }, { links: { characters: [], locations: [where("s3", "taverne")], entries: [] } });
    snap.locations[0].status = "destroyed";
    const issues = runRules(snap);
    expect(issues.map((i) => i.rule)).toEqual(["places.afterDestruction"]);
    expect(issues[0].params.inner).toBe("Taverne");
  });

  it("fait d'un objet unique à deux propriétaires une contradiction", () => {
    const worldLinks = [worldLink("w1", "character", "lea", "owns", "item", "epee"), worldLink("w2", "character", "marc", "owns", "item", "epee")];
    expect(runRules(snapshot({ worldLinks })).map((i) => i.severity)).toEqual(["warning"]);
    expect(runRules(withFacts({ "item:epee": { unique: true } }, { worldLinks })).map((i) => i.severity)).toEqual(["error"]);
  });

  it("repère un objet utilisé sans son détenteur, pas par un membre de la faction qui le possède", () => {
    const data = plot([ev("e1", { characterIds: ["marc"], entries: [{ kind: "item", id: "epee" }] })]);
    const owned = [worldLink("w1", "character", "lea", "owns", "item", "epee")];
    expect(rulesOf(snapshot({ plot: data, worldLinks: owned }))).toEqual(["items.usedWithoutHolder"]);
    const byFaction = [worldLink("w1", "faction", "ordre", "owns", "item", "epee"), worldLink("w2", "character", "marc", "memberOf", "faction", "ordre")];
    expect(rulesOf(snapshot({ plot: data, worldLinks: byFaction }))).toEqual([]);
  });

  it("repère un objet présent loin de l'endroit où il se trouve, sauf si son détenteur l'apporte", () => {
    const links = { characters: [who("s1", "marc")], locations: [where("s1", "foret")], entries: [entry("s1", "epee")] };
    const stored = [worldLink("w1", "item", "epee", "locatedIn", "location", "ville")];
    expect(rulesOf(snapshot({ links, worldLinks: stored }))).toEqual(["items.notWhereItIs"]);
    expect(rulesOf(snapshot({ links, worldLinks: [...stored, worldLink("w2", "character", "marc", "owns", "item", "epee")] }))).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// Phase 3 : pouvoirs et règles de l'univers
// ----------------------------------------------------------------------------

describe("pouvoirs et règles de l'univers", () => {
  const magicIn = (nodeId: string) => ({ nodeId, kind: "magic" as const, entryId: "feu", role: "present" as const, createdAt: at });
  const rule = (r: UniverseRule, extra: Partial<CoherenceSnapshot> = {}) => runRules(snapshot({ universeRules: [r], ...extra }));

  it("repère une magie utilisée sans personne qui la maîtrise, directement ou par son groupe", () => {
    const links = { characters: [who("s1", "marc")], locations: [], entries: [magicIn("s1")] };
    const mastery = [worldLink("w1", "character", "lea", "masters", "magic", "feu")];
    expect(rulesOf(snapshot({ links, worldLinks: mastery }))).toEqual(["powers.unmastered"]);
    // Personne ne note qui maîtrise cette magie : rien à comparer.
    expect(rulesOf(snapshot({ links }))).toEqual([]);
    // Marc appartient aux Elfes, qui la maîtrisent.
    const viaPeople = [
      ...mastery,
      worldLink("w2", "people", "elfes", "masters", "magic", "feu"),
      worldLink("w3", "character", "marc", "belongsTo", "people", "elfes"),
    ];
    expect(rulesOf(snapshot({ links, worldLinks: viaPeople }))).toEqual([]);
  });

  it("applique « réservé à un groupe »", () => {
    const only: UniverseRule = {
      id: "u1",
      kind: "onlyGroup",
      note: "Par le sang",
      subjectKind: "magic",
      subjectId: "feu",
      groupKind: "faction",
      groupId: "ordre",
    };
    const issues = rule(only, { worldLinks: [worldLink("w1", "character", "lea", "masters", "magic", "feu")] });
    expect(issues.map((i) => `${i.rule}:${i.severity}`)).toEqual(["universe.onlyGroup:error"]);
    expect(issues[0].message).toBe("coherence:universe.kinds.onlyGroup.message");
    expect(issues[0].params.note).toBe("Par le sang");
    const member = [worldLink("w1", "character", "lea", "masters", "magic", "feu"), worldLink("w2", "character", "lea", "memberOf", "faction", "ordre")];
    expect(rule(only, { worldLinks: member })).toEqual([]);
  });

  it("applique « impossible dans un lieu » aux lieux qu'il contient", () => {
    const forbid: UniverseRule = { id: "u1", kind: "forbiddenPlace", note: "", magicId: "feu", locationId: "ville" };
    const links = { characters: [], locations: [where("s1", "taverne")], entries: [magicIn("s1")] };
    expect(rule(forbid, { links }).map((i) => i.rule)).toEqual(["universe.forbiddenPlace"]);
    expect(rule(forbid, { links: { ...links, locations: [where("s1", "foret")] } })).toEqual([]);
  });

  it("applique « impossible pendant une époque » aux usages datés", () => {
    const forbid: UniverseRule = { id: "u1", kind: "forbiddenEra", note: "", magicId: "feu", eraId: "era" };
    const data = (year: number) =>
      plot([ev("e1", { year, entries: [{ kind: "magic", id: "feu" }] })], (d) => {
        d.eras = [{ id: "era", name: "Silence", from: 300, to: 310, color: "#000000" }];
      });
    expect(rule(forbid, { plot: data(305) }).map((i) => i.params.era)).toEqual(["Silence"]);
    expect(rule(forbid, { plot: data(311) })).toEqual([]);
  });

  it("rappelle le coût d'une magie quand l'état du personnage ne le note pas", () => {
    const cost: UniverseRule = { id: "u1", kind: "cost", note: "", magicId: "feu", cost: "fatigue" };
    const worldLinks = [worldLink("w1", "character", "lea", "masters", "magic", "feu")];
    const links = { characters: [who("s1", "lea")], locations: [], entries: [magicIn("s1")] };
    expect(rule(cost, { worldLinks, links }).map((i) => `${i.rule}:${i.severity}`)).toEqual(["universe.cost:info"]);
    const noted = { ...links, characters: [{ ...who("s1", "lea"), state: "épuisée" }] };
    expect(rule(cost, { worldLinks, links: noted })).toEqual([]);
  });

  it("applique « lieu interdit avant une scène »", () => {
    const ban: UniverseRule = { id: "u1", kind: "noEntryBefore", note: "", characterId: "lea", locationId: "ville", nodeId: "s3" };
    const early = { characters: [who("s1", "lea")], locations: [where("s1", "taverne")], entries: [] };
    expect(rule(ban, { links: early }).map((i) => i.rule)).toEqual(["universe.noEntryBefore"]);
    const late = { characters: [who("s3", "lea")], locations: [where("s3", "taverne")], entries: [] };
    expect(rule(ban, { links: late })).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// Fiches et références
// ----------------------------------------------------------------------------

describe("références vers des éléments disparus", () => {
  const missing = (snap: CoherenceSnapshot) => runRules(snap).filter((i) => i.rule === "data.missingReference");

  it("repère dans la trame un personnage, un lieu, une fiche du monde et une scène disparus", () => {
    const snap = snapshot({
      plot: plot([
        ev("e1", {
          characterIds: ["lea", "fantome"],
          povId: "absent",
          locationId: "rasee",
          entries: [{ kind: "item", id: "brisee" }],
          nodeId: "s1",
          alsoNodeIds: ["s9"],
        }),
      ]),
    });
    const issues = missing(snap);
    expect(issues.map((i) => `${i.targets[1].kind}:${i.targets[1].id}`).sort()).toEqual([
      "character:absent",
      "character:fantome",
      "item:brisee",
      "location:rasee",
      "node:s9",
    ]);
    expect(issues.every((i) => i.targets[0].kind === "event" && i.targets[0].id === "e1")).toBe(true);
    expect(issues.find((i) => i.targets[1].id === "rasee")).toMatchObject({
      severity: "warning",
      family: "data",
      message: "coherence:rules.data.missingReference.missing.location",
      params: { source: "e1" },
    });
  });

  it("ne dit rien d'une trame dont tout existe", () => {
    const snap = snapshot({
      plot: plot([ev("e1", { characterIds: ["lea"], povId: "marc", locationId: "ville", entries: [{ kind: "magic", id: "feu" }], nodeId: "s2" })]),
    });
    expect(missing(snap)).toEqual([]);
  });

  it("ne signale pas une fiche d'un module absent de l'instantané", () => {
    // Pas d'espèces dans l'instantané de test : on ne peut pas savoir.
    const snap = snapshot({ plot: plot([ev("e1", { entries: [{ kind: "species", id: "dragons" }] })]) });
    expect(missing(snap)).toEqual([]);
  });

  it("repère le personnage disparu d'une trame", () => {
    const snap = snapshot({
      plot: plot([], (data) => {
        data.lanes.push({ id: "l2", name: "Trame de Zoé", color: "#000", main: false, hidden: false, characterId: "zoe" });
      }),
    });
    expect(missing(snap).map((i) => i.targets)).toEqual([
      [
        { kind: "lane", id: "l2" },
        { kind: "character", id: "zoe" },
      ],
    ]);
  });

  it("repère les éléments disparus d'une règle de l'univers", () => {
    const rules: UniverseRule[] = [
      { id: "u1", kind: "forbiddenEra", note: "Pas de feu à l'âge sombre", magicId: "feu", eraId: "age-sombre" },
      { id: "u2", kind: "noEntryBefore", note: "", characterId: "lea", locationId: "palais", nodeId: "s2" },
      { id: "u3", kind: "onlyGroup", note: "", subjectKind: "item", subjectId: "epee", groupKind: "faction", groupId: "dissoute" },
    ];
    const issues = missing(snapshot({ universeRules: rules, plot: plot([]) }));
    expect(issues.map((i) => `${i.targets[0].id}>${i.targets[1].kind}:${i.targets[1].id}`).sort()).toEqual([
      "u1>era:age-sombre",
      "u2>location:palais",
      "u3>faction:dissoute",
    ]);
    expect(issues.find((i) => i.targets[0].id === "u1")?.params).toEqual({ source: "Pas de feu à l'âge sombre" });
    expect(issues.find((i) => i.targets[0].id === "u2")?.params).toEqual({ source: "Sans titre" });
  });

  it("repère un repère daté qui désigne un moment disparu, pas les repères d'une fiche supprimée", () => {
    const snap = withFacts(
      {
        "character:lea": { birth: when("s9"), death: when(null, null, "e9") },
        "character:supprimee": { birth: when("s9") },
        "location:ville": { statusSince: when("s1") },
      },
      { plot: plot([]) },
    );
    const issues = missing(snap);
    expect(issues.map((i) => `${i.targets[0].id}>${i.targets[1].kind}:${i.targets[1].id}`).sort()).toEqual(["lea>event:e9", "lea>node:s9"]);
    expect(issues[0].params).toEqual({ source: "Lea" });
  });

  it("donne à chaque référence cassée sa propre clé", () => {
    const snap = snapshot({ plot: plot([ev("e1", { characterIds: ["a", "b"] })]) });
    const ids = missing(snap).map((i) => i.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("doublons potentiels", () => {
  const duplicates = (snap: CoherenceSnapshot) => runRules(snap).filter((i) => i.rule === "data.possibleDuplicate");

  it("rapproche les noms sans tenir compte des accents, des majuscules ni de la ponctuation", () => {
    expect(comparableName("  Élodie   d'Arcy ")).toBe("elodie d arcy");
    expect(comparableName("ELODIE D-ARCY")).toBe("elodie d arcy");
  });

  it("mesure l'écart entre deux noms, en s'arrêtant au-delà du maximum", () => {
    expect(editDistance("aldaron", "aldaran", 2)).toBe(1);
    expect(editDistance("chat", "chien", 1)).toBe(2);
    expect(editDistance("a", "abcdef", 2)).toBe(3);
  });

  it("regroupe les fiches du même nom dans un seul signalement", () => {
    const snap = snapshot({
      locations: [
        { id: "l1", name: "Château Noir", parentId: null, status: "existing" },
        { id: "l2", name: "chateau noir", parentId: null, status: "existing" },
        { id: "l3", name: "Château-Noir", parentId: null, status: "existing" },
        { id: "l4", name: "Forêt", parentId: null, status: "existing" },
      ],
    });
    const issues = duplicates(snap);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: "warning", family: "data", params: { count: 3, names: "Château Noir, chateau noir, Château-Noir" } });
    expect(issues[0].targets.map((t) => t.id)).toEqual(["l1", "l2", "l3"]);
  });

  it("signale les noms presque identiques en simple remarque", () => {
    const snap = snapshot({
      characters: ["Aldaron", "Aldaran", "Léa", "Lia", "Morgane de Kerval", "Morganne de Kervale"].map((name, i) => ({
        id: `c${i}`,
        name,
        status: "alive",
        fields: {},
      })),
    });
    const issues = duplicates(snap);
    expect(issues.map((i) => [i.params.a, i.params.b].sort().join(" ~ ")).sort()).toEqual(["Aldaran ~ Aldaron", "Morgane de Kerval ~ Morganne de Kervale"]);
    expect(issues.every((i) => i.severity === "info" && i.message === "coherence:rules.data.possibleDuplicate.similar")).toBe(true);
  });

  it("ne compare que les fiches d'un même module", () => {
    const snap = snapshot({
      characters: [{ id: "c1", name: "Épée", status: "alive", fields: {} }],
    });
    expect(duplicates(snap)).toEqual([]);
  });

  it("ignore les fiches sans nom", () => {
    const snap = snapshot({
      characters: ["", "  ", "Léa"].map((name, i) => ({ id: `c${i}`, name, status: "alive", fields: {} })),
    });
    expect(duplicates(snap)).toEqual([]);
  });
});
