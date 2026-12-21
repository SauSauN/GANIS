import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import i18n from "@/i18n";
import { loose } from "@/i18n/loose";
import {
  applyPackage,
  buildPackageContent,
  exportableSections,
  isContentEmpty,
  levelsInput,
  mergeTypes,
  mergeValues,
  packageSections,
  SHEET_MODULES,
  structureSection,
  type PackageSources,
} from "@/lib/ganixpkg";
import { normalizeCoherenceSettings } from "@/lib/coherence/settings";
import { sectionLabel, sectionReplaces } from "@/components/projects/ganixPackageSummary";
import type { Structure, WorldSettings } from "@/types";

const structure: Structure = {
  template: "novel",
  templateChosen: true,
  levels: [
    { id: "l0", one: "Livre", other: "Livres", numbering: "continuous", start: 1, digits: 1, color: null },
    { id: "l1", one: "Chapitre", other: "Chapitres", numbering: "perParent", start: 1, digits: 2, color: "#ff0000" },
  ],
  levelsCustom: true,
  autoNumbering: true,
  manuscriptGoal: 80000,
} as Structure;

const world = (enabled: boolean): WorldSettings => ({ enabled, categories: ["weapon"], detailLevel: null, customTypes: [], lists: {} });

function sources(): PackageSources {
  return {
    projectType: "novel",
    structure,
    character: { detailLevel: "advanced", lists: { role: ["Héros", "Mentor"] }, powersEnabled: true },
    location: { detailLevel: null, customTypes: [{ id: "t1", name: "Forêt sacrée", category: "nature" }], lists: {} },
    world: { item: world(true), species: world(false), faction: world(false), people: world(false), magic: world(true) },
    display: [{ module: "character", showStory: true, showPlot: false, panelTree: true }],
    glossary: [
      { id: "g1", term: "Ki", definition: "Énergie", category: "Magie", links: [{ kind: "character", id: "c1" }], createdAt: "", updatedAt: "" },
      { id: "g2", term: "Sans-Lune", definition: "", category: "", links: [], createdAt: "", updatedAt: "" },
    ] as PackageSources["glossary"],
    coherence: { ...normalizeCoherenceSettings(""), disabledRules: ["family.cycle"] },
    manga: null,
  };
}

describe("paquets .ganixpkg", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applique l'arborescence du panneau aux lieux, jamais aux personnages (refusée par Rust)", async () => {
    const src = sources();
    src.character = { detailLevel: "advanced", lists: {}, powersEnabled: false };
    src.location = { detailLevel: "basic", customTypes: [], lists: {} };
    src.display.push({ module: "location", showStory: false, showPlot: true, panelTree: false });
    vi.spyOn(api, "getCharacterSettings").mockResolvedValue(src.character);
    vi.spyOn(api, "getLocationSettings").mockResolvedValue(src.location);
    vi.spyOn(api, "setCharacterDetailLevel").mockResolvedValue(undefined as never);
    vi.spyOn(api, "setCharacterPowersEnabled").mockResolvedValue(undefined as never);
    vi.spyOn(api, "setLocationDetailLevel").mockResolvedValue(undefined as never);
    const display = vi.spyOn(api, "setSheetDisplay").mockResolvedValue(undefined as never);
    const tree = vi.spyOn(api, "setPanelTree").mockImplementation(async (_project, module) => {
      if (module === "character") throw new Error("Module inconnu.");
      return undefined as never;
    });

    const selected = new Set(["sheet:character", "sheet:location"] as const);
    const report = await applyPackage("p1", "novel", buildPackageContent(src, selected, new Set()), selected);

    expect(report.failed).toEqual([]);
    expect(report.applied).toEqual(["sheet:character", "sheet:location"]);
    expect(display).toHaveBeenCalledWith("p1", "character", true, false);
    expect(tree.mock.calls).toEqual([["p1", "location", false]]);
  });

  it("nomme chaque partie en clair, dans les deux langues", () => {
    const sections = ["structure", ...SHEET_MODULES.map((m) => `sheet:${m}` as const), "glossary", "coherence", "manga"] as const;
    for (const language of ["fr", "en"]) {
      const t = loose(i18n.getFixedT(language));
      for (const section of sections) {
        expect(i18n.exists(`projects:ganixpkg.sections.${section.replace(":", "-")}`, { lng: language })).toBe(true);
      }
      expect(t("projects:ganixpkg.sections.sheet-character")).toBe(language === "fr" ? "Fiches des personnages" : "Character sheets");
    }
    for (const section of sections) expect(sectionLabel(section)).not.toMatch(/ganixpkg|^sheet|^character$/);
  });

  it("propose les modules actifs, le glossaire et la cohérence", () => {
    expect(exportableSections(sources())).toEqual(["structure", "sheet:character", "sheet:location", "sheet:item", "sheet:magic", "glossary", "coherence"]);
  });

  it("ne met que les parties et les mots cochés, sans aucun lien vers les fiches", () => {
    const content = buildPackageContent(sources(), new Set(["sheet:character", "glossary"]), new Set(["g1"]));
    expect(content.structure).toBeNull();
    expect(content.sheets.map((s) => s.module)).toEqual(["character"]);
    expect(content.sheets[0]).toMatchObject({
      detailLevel: "advanced",
      powersEnabled: true,
      lists: [{ key: "role", values: ["Héros", "Mentor"] }],
      display: { showStory: true, showPlot: false, panelTree: true },
    });
    expect(content.glossary).toEqual([{ term: "Ki", definition: "Énergie", category: "Magie" }]);
    expect(JSON.stringify(content)).not.toContain("c1");
    expect(packageSections(content)).toEqual(["sheet:character", "glossary"]);
  });

  it("garde les niveaux personnalisés mais pas l'objectif d'écriture", () => {
    const section = structureSection(structure);
    expect(section.levels?.map((l) => l.one)).toEqual(["Livre", "Chapitre"]);
    expect(JSON.stringify(section)).not.toContain("80000");
    expect(structureSection({ ...structure, levelsCustom: false }).levels).toBeNull();
  });

  it("reconnaît un paquet vide", () => {
    expect(isContentEmpty(buildPackageContent(sources(), new Set(), new Set()))).toBe(true);
  });

  it("ajoute les valeurs absentes sans doublon ni casse différente", () => {
    expect(mergeValues(["Héros", "Mentor"], ["héros", " Rival ", "", "Mentor"])).toEqual(["Héros", "Mentor", "Rival"]);
  });

  it("ajoute les types absents de la même catégorie et garde les identifiants existants", () => {
    const merged = mergeTypes(
      [{ id: "t1", name: "Forêt", category: "nature" }],
      [
        { name: "forêt", category: "nature" },
        { name: "Forêt", category: "city" },
        { name: "Lac", category: "nature" },
      ],
    );
    expect(merged).toEqual([
      { id: "t1", name: "Forêt", category: "nature" },
      { name: "Forêt", category: "city" },
      { name: "Lac", category: "nature" },
    ]);
  });

  it("réutilise les niveaux du projet à la même place (les éléments du plan restent)", () => {
    const input = levelsInput(structure, [
      { one: "Tome", other: "Tomes", numbering: "continuous", start: 1, digits: 1, color: null },
      { one: "Chapitre", other: "Chapitres", numbering: "perParent", start: 1, digits: 2, color: null },
      { one: "Page", other: "Pages", numbering: "continuous", start: 1, digits: 2, color: null },
    ]);
    expect(input.map((l) => l.id)).toEqual(["l0", "l1", undefined]);
    expect(input[0].one).toBe("Tome");
  });

  it("signale ce qui remplace un réglage et ce qui s'ajoute", () => {
    const content = buildPackageContent(sources(), new Set(exportableSections(sources())), new Set(["g1", "g2"]));
    expect(sectionReplaces("structure", content)).toBe(true);
    expect(sectionReplaces("sheet:character", content)).toBe(true);
    expect(sectionReplaces("sheet:location", content)).toBe(false);
    expect(sectionReplaces("glossary", content)).toBe(false);
  });
});
