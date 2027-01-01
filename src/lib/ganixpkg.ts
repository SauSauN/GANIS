import i18n from "@/i18n";
import { api } from "@/lib/api";
import { readStoredDocument } from "@/lib/storedDocument";
import { listValues } from "@/lib/characters";
import { statusValues as locationStatusValues } from "@/lib/locations";
import { enabledCategories, statusValues as worldStatusValues, WORLD_MODULES } from "@/lib/world";
import { normalizeCoherenceSettings } from "@/lib/coherence/settings";
import type { CoherenceSettings } from "@/lib/coherence/types";
import { usesMangaTools } from "@/types";
import type {
  CharacterListKey,
  CharacterSettings,
  CustomLocationType,
  GlossaryTerm,
  LocationSettings,
  MangaSettings,
  ProjectType,
  SheetDisplay,
  SheetModule,
  Structure,
  StructureLevelInput,
  WorldModule,
  WorldSettings,
} from "@/types";

/*
 * Paquets `.ganixpkg` : modèles et réglages réutilisables d'un projet
 * (découpage, modèles de fiches, listes, glossaire…), sans aucun contenu
 * (ni personnage, ni lieu, ni texte, ni image).
 *
 * Le fichier est écrit et contrôlé par Rust (`ganix_service::package`).
 * Ici : lecture des réglages du projet, choix des éléments, puis
 * application à un autre projet par les commandes habituelles (qui
 * revalident tout).
 */

// ----------------------------------------------------------------------------
// Format (correspond à `PackageFile` en Rust)
// ----------------------------------------------------------------------------

export interface PackageLevel {
  one: string;
  other: string;
  numbering: string;
  start: number;
  digits: number;
  color: string | null;
}

export interface PackageStructure {
  template: string;
  /** Niveaux personnalisés (`null` : ceux du modèle). */
  levels: PackageLevel[] | null;
  autoNumbering: boolean;
}

export interface PackageSheet {
  module: SheetModule;
  detailLevel: string | null;
  enabled: boolean | null;
  powersEnabled: boolean | null;
  categories: string[];
  customTypes: Array<{ name: string; category: string }>;
  lists: Array<{ key: string; values: string[] }>;
  display: { showStory: boolean; showPlot: boolean; panelTree: boolean } | null;
}

export interface PackageTerm {
  term: string;
  definition: string;
  category: string;
}

export interface PackageContent {
  structure: PackageStructure | null;
  sheets: PackageSheet[];
  glossary: PackageTerm[];
  coherence: { disabledRules: string[] } | null;
  manga: { panelWordsMax: number | null; pageWordsMax: number | null } | null;
}

export interface PackageInfo {
  id: string;
  name: string;
  description: string;
  author: string | null;
  createdAt: string;
  createdWith: string;
  sourceProjectType: string | null;
}

export interface PackageFile {
  info: PackageInfo;
  content: PackageContent;
}

export interface PackageDraft {
  name: string;
  description: string;
  author: string | null;
  sourceProjectType: string | null;
  content: PackageContent;
}

/** Partie d'un paquet que l'on coche ou décoche. */
export type PackageSectionId = "structure" | `sheet:${SheetModule}` | "glossary" | "coherence" | "manga";

export const SHEET_MODULES: SheetModule[] = ["character", "location", ...WORLD_MODULES];

const CHARACTER_LISTS: CharacterListKey[] = ["gender", "status", "role", "build"];

// ----------------------------------------------------------------------------
// Lecture des réglages du projet
// ----------------------------------------------------------------------------

/** Réglages actuels du projet, d'où l'on tire le paquet. */
export interface PackageSources {
  projectType: ProjectType;
  structure: Structure;
  character: CharacterSettings;
  location: LocationSettings;
  world: Record<WorldModule, WorldSettings>;
  display: SheetDisplay[];
  glossary: GlossaryTerm[];
  coherence: CoherenceSettings;
  manga: MangaSettings | null;
}

export async function loadPackageSources(projectId: string, projectType: ProjectType): Promise<PackageSources> {
  const [structure, character, location, display, glossary, coherence, manga, ...world] = await Promise.all([
    api.getStructure(projectId),
    api.getCharacterSettings(projectId),
    api.getLocationSettings(projectId),
    api.getSheetDisplay(projectId),
    api.listGlossaryTerms(projectId),
    api.getCoherenceSettings(projectId).then((s) => normalizeCoherenceSettings(s.data)),
    usesMangaTools(projectType) ? api.getMangaSettings(projectId) : Promise.resolve(null),
    ...WORLD_MODULES.map((module) => api.getWorldSettings(projectId, module)),
  ]);

  return {
    projectType,
    structure,
    character,
    location,
    display,
    glossary,
    coherence,
    manga,
    world: Object.fromEntries(WORLD_MODULES.map((module, i) => [module, world[i]])) as Record<WorldModule, WorldSettings>,
  };
}

function displayOf(sources: PackageSources, module: SheetModule): PackageSheet["display"] {
  const display = sources.display.find((d) => d.module === module);
  return display ? { showStory: display.showStory, showPlot: display.showPlot, panelTree: display.panelTree } : null;
}

function listsOf(lists: Partial<Record<string, string[]>>): PackageSheet["lists"] {
  return Object.entries(lists)
    .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]))
    .map(([key, values]) => ({ key, values }));
}

function typesOf(types: CustomLocationType[]): PackageSheet["customTypes"] {
  return types.map(({ name, category }) => ({ name, category }));
}

/** Modèle de fiche d'un module, tel qu'il partirait dans le paquet. */
export function sheetSection(sources: PackageSources, module: SheetModule): PackageSheet {
  const base: PackageSheet = {
    module,
    detailLevel: null,
    enabled: null,
    powersEnabled: null,
    categories: [],
    customTypes: [],
    lists: [],
    display: displayOf(sources, module),
  };

  if (module === "character") {
    const s = sources.character;
    return { ...base, detailLevel: s.detailLevel, powersEnabled: s.powersEnabled, lists: listsOf(s.lists) };
  }
  if (module === "location") {
    const s = sources.location;
    return { ...base, detailLevel: s.detailLevel, customTypes: typesOf(s.customTypes), lists: listsOf(s.lists) };
  }
  const s = sources.world[module];
  return {
    ...base,
    enabled: s.enabled,
    detailLevel: s.detailLevel,
    categories: s.categories,
    customTypes: typesOf(s.customTypes),
    lists: listsOf(s.lists),
  };
}

export function structureSection(structure: Structure): PackageStructure {
  const custom = structure.levelsCustom && structure.levels.every((level) => level.one?.trim());
  return {
    template: structure.template,
    levels: custom
      ? structure.levels.map((level) => ({
          one: level.one ?? "",
          other: level.other ?? level.one ?? "",
          numbering: level.numbering,
          start: level.start,
          digits: level.digits,
          color: level.color,
        }))
      : null,
    autoNumbering: structure.autoNumbering,
  };
}

/** Modules proposés à l'export : personnages, lieux et modules du monde activés. */
/** Fiches dont les réglages sont illisibles : leur modèle partirait vide. */
export function unreadableModules(sources: PackageSources): SheetModule[] {
  return SHEET_MODULES.filter((module) => {
    const settings = module === "character" || module === "location" ? sources[module] : sources.world[module];
    return (settings.damaged?.length ?? 0) > 0;
  });
}

export function exportableModules(sources: PackageSources): SheetModule[] {
  const unreadable = unreadableModules(sources);
  return SHEET_MODULES.filter(
    (module) => !unreadable.includes(module) && (module === "character" || module === "location" || sources.world[module as WorldModule].enabled),
  );
}

/** Parties proposées à l'export, dans l'ordre d'affichage. */
export function exportableSections(sources: PackageSources): PackageSectionId[] {
  const sections: PackageSectionId[] = ["structure", ...exportableModules(sources).map((m) => `sheet:${m}` as const)];
  if (sources.glossary.length > 0) sections.push("glossary");
  if (sources.coherence.disabledRules.length > 0) sections.push("coherence");
  if (sources.manga && (sources.manga.panelWordsMax !== null || sources.manga.pageWordsMax !== null)) sections.push("manga");
  return sections;
}

/** Contenu du paquet pour les parties et les mots choisis. */
export function buildPackageContent(sources: PackageSources, selected: ReadonlySet<PackageSectionId>, terms: ReadonlySet<string>): PackageContent {
  return {
    structure: selected.has("structure") ? structureSection(sources.structure) : null,
    sheets: SHEET_MODULES.filter((module) => selected.has(`sheet:${module}`)).map((module) => sheetSection(sources, module)),
    glossary: selected.has("glossary")
      ? sources.glossary.filter((t) => terms.has(t.id)).map(({ term, definition, category }) => ({ term, definition, category }))
      : [],
    coherence: selected.has("coherence") ? { disabledRules: [...sources.coherence.disabledRules] } : null,
    manga: selected.has("manga") && sources.manga ? { ...sources.manga } : null,
  };
}

export function isContentEmpty(content: PackageContent): boolean {
  return !content.structure && content.sheets.length === 0 && content.glossary.length === 0 && !content.coherence && !content.manga;
}

/** Parties présentes dans un paquet reçu. */
export function packageSections(content: PackageContent): PackageSectionId[] {
  const sections: PackageSectionId[] = [];
  if (content.structure) sections.push("structure");
  for (const sheet of content.sheets) sections.push(`sheet:${sheet.module}`);
  if (content.glossary.length > 0) sections.push("glossary");
  if (content.coherence && content.coherence.disabledRules.length > 0) sections.push("coherence");
  if (content.manga) sections.push("manga");
  return sections;
}

// ----------------------------------------------------------------------------
// Application à un projet
// ----------------------------------------------------------------------------

/** Ajoute à `current` les valeurs de `extra` absentes (sans tenir compte de la casse). */
export function mergeValues(current: string[], extra: string[]): string[] {
  const seen = new Set(current.map((v) => v.trim().toLocaleLowerCase()));
  const merged = [...current];
  for (const value of extra) {
    const key = value.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(value.trim());
  }
  return merged;
}

/** Types du projet + types du paquet de même catégorie absents (par nom). */
export function mergeTypes(current: CustomLocationType[], extra: PackageSheet["customTypes"]): Array<Omit<CustomLocationType, "id"> & { id?: string }> {
  const seen = new Set(current.map((t) => `${t.category}\u0000${t.name.trim().toLocaleLowerCase()}`));
  const merged: Array<Omit<CustomLocationType, "id"> & { id?: string }> = current.map((t) => ({ ...t }));
  for (const type of extra) {
    const key = `${type.category}\u0000${type.name.trim().toLocaleLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ name: type.name.trim(), category: type.category });
  }
  return merged;
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Niveaux du paquet, en gardant les identifiants des niveaux du projet à la même place. */
export function levelsInput(current: Structure, levels: PackageLevel[]): StructureLevelInput[] {
  return levels.map((level, index) => ({
    id: current.levels[index]?.id,
    one: level.one,
    other: level.other,
    numbering: level.numbering as StructureLevelInput["numbering"],
    start: level.start,
    digits: level.digits,
    color: level.color,
  }));
}

export interface ApplyReport {
  applied: PackageSectionId[];
  failed: Array<{ section: PackageSectionId; error: unknown }>;
  /** Mots ajoutés au glossaire, et mots déjà présents (ignorés). */
  termsAdded: number;
  termsSkipped: number;
}

async function applyStructure(projectId: string, structure: PackageStructure) {
  if (structure.levels) {
    const current = await api.getStructure(projectId);
    await api.setStructureLevels(projectId, levelsInput(current, structure.levels));
  } else {
    await api.setStructureTemplate(projectId, structure.template);
  }
  await api.setStructureAutoNumbering(projectId, structure.autoNumbering);
}

async function applySheet(projectId: string, sheet: PackageSheet) {
  const lists = new Map(sheet.lists.map((list) => [list.key, list.values]));
  const module = sheet.module;

  if (module === "character") {
    const current = await api.getCharacterSettings(projectId);
    if (sheet.detailLevel) await api.setCharacterDetailLevel(projectId, sheet.detailLevel);
    if (sheet.powersEnabled !== null) await api.setCharacterPowersEnabled(projectId, sheet.powersEnabled);
    for (const key of CHARACTER_LISTS) {
      const extra = lists.get(key);
      if (!extra) continue;
      const before = listValues(current.lists, key);
      const merged = mergeValues(before, extra);
      if (!sameList(before, merged)) await api.setCharacterList(projectId, key, merged);
    }
  } else if (module === "location") {
    const current = await api.getLocationSettings(projectId);
    if (sheet.detailLevel) await api.setLocationDetailLevel(projectId, sheet.detailLevel);
    if (sheet.customTypes.length > 0) {
      const merged = mergeTypes(current.customTypes, sheet.customTypes);
      if (merged.length !== current.customTypes.length) await api.setLocationCustomTypes(projectId, merged);
    }
    const extra = lists.get("status");
    if (extra) {
      const before = locationStatusValues(current.lists);
      const merged = mergeValues(before, extra);
      if (!sameList(before, merged)) await api.setLocationList(projectId, "status", merged);
    }
  } else {
    const current = await api.getWorldSettings(projectId, module);
    // Un module n'est jamais désactivé par un paquet (rien ne disparaît).
    if (sheet.enabled && !current.enabled) await api.setWorldEnabled(projectId, module, true);
    if (sheet.categories.length > 0) {
      const before = enabledCategories(module, current);
      const merged = mergeValues(before, sheet.categories);
      if (!sameList(before, merged)) await api.setWorldCategories(projectId, module, merged);
    }
    if (sheet.detailLevel) await api.setWorldDetailLevel(projectId, module, sheet.detailLevel);
    if (sheet.customTypes.length > 0) {
      const merged = mergeTypes(current.customTypes, sheet.customTypes);
      if (merged.length !== current.customTypes.length) await api.setWorldCustomTypes(projectId, module, merged);
    }
    const extra = lists.get("status");
    if (extra) {
      const before = worldStatusValues(module, current.lists);
      const merged = mergeValues(before, extra);
      if (!sameList(before, merged)) await api.setWorldList(projectId, module, "status", merged);
    }
  }

  if (sheet.display) {
    await api.setSheetDisplay(projectId, module, sheet.display.showStory, sheet.display.showPlot);
    // Les personnages ne se rangent pas les uns dans les autres : Rust refuse ce réglage pour eux.
    if (module !== "character") await api.setPanelTree(projectId, module, sheet.display.panelTree);
  }
}

async function applyGlossary(projectId: string, terms: PackageTerm[]): Promise<{ added: number; skipped: number }> {
  const existing = await api.listGlossaryTerms(projectId);
  const seen = new Set(existing.map((t) => t.term.trim().toLocaleLowerCase()));
  let added = 0;
  let skipped = 0;
  for (const term of terms) {
    const key = term.term.trim().toLocaleLowerCase();
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    await api.createGlossaryTerm(projectId, { term: term.term, definition: term.definition, category: term.category, links: [] });
    seen.add(key);
    added += 1;
  }
  return { added, skipped };
}

async function applyCoherence(projectId: string, disabledRules: string[]) {
  const data = readStoredDocument((await api.getCoherenceSettings(projectId)).data);
  if (!data) throw new Error(i18n.t("errors:stored.unreadable"));
  const settings = normalizeCoherenceSettings(data);
  const merged = mergeValues(settings.disabledRules, disabledRules);
  if (merged.length === settings.disabledRules.length) return;
  await api.saveCoherenceSettings(projectId, JSON.stringify({ ...settings, disabledRules: merged }));
}

/**
 * Applique les parties choisies d'un paquet au projet. Chaque partie est
 * appliquée à part : une erreur n'empêche pas les autres.
 */
export async function applyPackage(
  projectId: string,
  projectType: ProjectType,
  content: PackageContent,
  selected: ReadonlySet<PackageSectionId>,
): Promise<ApplyReport> {
  const report: ApplyReport = { applied: [], failed: [], termsAdded: 0, termsSkipped: 0 };

  async function step(section: PackageSectionId, run: () => Promise<void>) {
    if (!selected.has(section)) return;
    try {
      await run();
      report.applied.push(section);
    } catch (error) {
      report.failed.push({ section, error });
    }
  }

  if (content.structure) {
    const structure = content.structure;
    await step("structure", () => applyStructure(projectId, structure));
  }
  for (const sheet of content.sheets) {
    await step(`sheet:${sheet.module}`, () => applySheet(projectId, sheet));
  }
  if (content.glossary.length > 0) {
    await step("glossary", async () => {
      const { added, skipped } = await applyGlossary(projectId, content.glossary);
      report.termsAdded = added;
      report.termsSkipped = skipped;
    });
  }
  if (content.coherence) {
    const rules = content.coherence.disabledRules;
    await step("coherence", () => applyCoherence(projectId, rules));
  }
  if (content.manga && usesMangaTools(projectType)) {
    const manga = content.manga;
    // La longueur visée des épisodes (webtoon) n'est pas dans les paquets : elle est gardée.
    await step("manga", async () => {
      const current = await api.getMangaSettings(projectId);
      await api.setMangaSettings(projectId, { ...current, panelWordsMax: manga.panelWordsMax, pageWordsMax: manga.pageWordsMax });
    });
  }

  return report;
}
