import {
  BookA,
  Brush,
  BookOpen,
  BookOpenText,
  BookText,
  CalendarRange,
  Clapperboard,
  ClipboardList,
  Columns3,
  Drama,
  FileText,
  FileUp,
  Film,
  Flag,
  GalleryThumbnails,
  History,
  Images,
  Info,
  LayoutGrid,
  Lightbulb,
  List,
  ListTree,
  MapPin,
  MapPinned,
  Megaphone,
  Network,
  NotebookText,
  Package,
  PawPrint,
  PenLine,
  Play,
  Plus,
  Replace,
  Route,
  Search,
  FolderCog,
  ShieldCheck,
  TrendingUp,
  StickyNote,
  Target,
  Trash2,
  Tv,
  UserPlus,
  UserRound,
  Users,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { PROJECT_SETTINGS_SECTIONS } from "@/components/project-settings/sections";
import { getModuleOrder } from "@/lib/preferences";
import i18n from "@/i18n";
import { characterIdOfTab, fullName } from "@/lib/characters";
import { locationIdOfTab } from "@/lib/locations";
import { worldEntryOfTab, type WorldWorkspaceModuleId } from "@/lib/world";
import { noteIdOfTab } from "@/lib/notes";
import { boardIdOfTab } from "@/lib/boards";
import { useBoardStore } from "@/stores/boardStore";
import { nodeHeading, numberNodes, resolveLevels, structureNodeIdOfTab } from "@/lib/structure";
import { useCharacterStore } from "@/stores/characterStore";
import { useLocationStore } from "@/stores/locationStore";
import { useNoteStore } from "@/stores/noteStore";
import { useStructureStore } from "@/stores/structureStore";
import { useWorldStore } from "@/stores/worldStore";
import { usesMangaTools, type WorldModule } from "@/types";

/**
 * Registre des modules de l'espace de travail.
 *
 * Un module est un bouton de la barre de gauche. Ses fonctionnalités
 * s'affichent dans le panneau du milieu ; chacune s'ouvre dans un onglet
 * de la zone centrale. La barre de gauche, le panneau latéral et les
 * onglets lisent tous ce registre : ajouter une fonctionnalité se fait ici.
 *
 * Les textes sont dans `modules.json` (fr / en). Ils sont exposés par des
 * accesseurs (`get label()`…) : relus à chaque rendu, ils suivent la langue
 * choisie, même après un changement. Pour ajouter une fonctionnalité :
 * son identifiant dans `FeatureId`, ses textes dans les deux `modules.json`,
 * puis son entrée ci-dessous.
 */

export type ModuleId =
  | "details"
  | "characters"
  | "locations"
  | "items"
  | "species"
  | "factions"
  | "peoples"
  | "magic"
  | "structure"
  | "plot"
  | "notes"
  | "manuscript"
  | "script"
  | "screenplay"
  | "film"
  | "search"
  | "settings";

export interface WorkspaceFeature {
  /** Identifiant unique, utilisé comme identifiant d'onglet. */
  id: string;
  readonly label: string;
  /** Nom plus court, affiché quand `label` ne tient pas dans le panneau. */
  readonly shortLabel?: string;
  readonly description: string;
  icon: LucideIcon;
}

export interface WorkspaceModule {
  id: ModuleId;
  readonly label: string;
  /** Nom complet, affiché dans la barre de gauche dépliée s'il tient (sinon `label`). */
  readonly fullLabel?: string;
  /** Nom plus court, affiché quand `label` ne tient pas. */
  readonly shortLabel?: string;
  icon: LucideIcon;
  features: WorkspaceFeature[];
  /** Message affiché dans la liste lorsqu'elle est vide. */
  readonly emptyMessage?: string;
}

/** Identifiant de l'onglet d'accueil du projet. */
export const HOME_TAB = "home";

/** Préfixe des onglets de paramètres du projet. */
export const SETTINGS_PREFIX = "settings:";

// ----------------------------------------------------------------------------
// Textes traduits
// ----------------------------------------------------------------------------

/** Fonctionnalités dont les textes sont dans `modules.json` (`features.*`). */
type FeatureId =
  | typeof HOME_TAB
  | "synopsis.edit"
  | "glossary.list"
  | "gallery"
  | "boards"
  | "trash"
  | "history"
  | "characters.create"
  | "characters.list"
  | "characters.relations"
  | "characters.arcs"
  | "locations.create"
  | "locations.list"
  | "items.create"
  | "items.list"
  | "species.create"
  | "species.list"
  | "factions.create"
  | "factions.list"
  | "peoples.create"
  | "peoples.list"
  | "magic.create"
  | "magic.list"
  | "structure.plan"
  | "structure.read"
  | "structure.continuity"
  | "plot.board"
  | "plot.reading"
  | "plot.timeline"
  | "plot.coherence"
  | "notes.create"
  | "notes.list"
  | "notes.wall"
  | "manuscript.read"
  | "manuscript.progress"
  | "manuscript.replace"
  | "manuscript.import"
  | "manuscript.editorial"
  | "manuscript.continuity"
  | "script.read"
  | "script.flatplan"
  | "script.production"
  | "script.progress"
  | "script.continuity"
  | "screenplay.read"
  | "screenplay.progress"
  | "screenplay.continuity"
  | "screenplay.board"
  | "screenplay.breakdown"
  | "screenplay.import"
  | "film.read"
  | "film.progress"
  | "film.continuity"
  | "film.breakdown"
  | "film.board"
  | "film.import";

/** Modules qui ont une liste (et donc un message de liste vide). */
type ListModuleId = "characters" | "locations" | "items" | "species" | "factions" | "peoples" | "magic" | "notes";

/** Fonctionnalité dont le libellé et la description suivent la langue. */
function defineFeature(id: FeatureId, icon: LucideIcon): WorkspaceFeature {
  return {
    id,
    icon,
    get label() {
      return i18n.t(`modules:features.${id}.label`);
    },
    get description() {
      return i18n.t(`modules:features.${id}.description`);
    },
  };
}

/** Module dont le libellé suit la langue. */
function defineModule(id: Exclude<ModuleId, "settings">, icon: LucideIcon, features: WorkspaceFeature[]): WorkspaceModule {
  return {
    id,
    icon,
    features,
    get label() {
      return i18n.t(`modules:modules.${id}.label`);
    },
    get fullLabel() {
      return i18n.t(`modules:modules.${id}.full`, { defaultValue: "" }) || undefined;
    },
  };
}

/** Module avec une liste : ajoute le message affiché quand elle est vide. */
function defineListModule(id: ListModuleId, icon: LucideIcon, features: WorkspaceFeature[]): WorkspaceModule {
  return Object.defineProperty(defineModule(id, icon, features), "emptyMessage", {
    enumerable: true,
    get: () => i18n.t(`modules:modules.${id}.empty`),
  });
}

// ----------------------------------------------------------------------------
// Registre
// ----------------------------------------------------------------------------

/**
 * Modules affichés en haut de la barre de gauche : d'abord le projet
 * (détails, notes, découpage, trame, puis le module du type de projet),
 * ensuite l'univers (personnages, lieux, modules du monde).
 */
export const WORKSPACE_MODULES: WorkspaceModule[] = [
  defineModule("details", FileText, [
    defineFeature(HOME_TAB, Info),
    defineFeature("synopsis.edit", PenLine),
    defineFeature("glossary.list", BookA),
    defineFeature("gallery", Images),
    defineFeature("history", History),
    defineFeature("trash", Trash2),
  ]),
  defineListModule("notes", StickyNote, [
    defineFeature("notes.create", Plus),
    defineFeature("notes.list", List),
    defineFeature("notes.wall", LayoutGrid),
    // Images de la galerie, couleurs, citations, notes (voir `lib/boards.ts`).
    defineFeature("boards", Lightbulb),
  ]),
  // Découpage du récit : ses niveaux (parties, chapitres, scènes ; actes,
  // séquences… ) dépendent du type de projet. Voir `lib/structure.ts`.
  // « Lecture complète » : l'histoire compilée dans l'ordre du découpage
  // (bouton ▶ de la barre de titre). Le roman et le manga ont la leur
  // (manuscrit, scénario) : elle ne leur est pas proposée, voir
  // `featureAvailable`.
  defineModule("structure", ListTree, [
    defineFeature("structure.plan", ListTree),
    defineFeature("structure.read", Play),
    defineFeature("structure.continuity", Route),
  ]),
  // Trame : plateau vertical des intrigues parallèles, lecture de
  // l'histoire et analyse. Voir `lib/plot.ts`.
  defineModule("plot", Waypoints, [
    defineFeature("plot.board", Columns3),
    // Les mêmes événements, placés par date (voir `timeline` dans lib/plot.ts).
    defineFeature("plot.timeline", CalendarRange),
    defineFeature("plot.reading", BookOpen),
    // Contradictions entre fiches, liens, découpage et trame (voir `lib/coherence/`).
    defineFeature("plot.coherence", ShieldCheck),
  ]),
  defineListModule("characters", Users, [
    defineFeature("characters.create", UserPlus),
    defineFeature("characters.list", List),
    defineFeature("characters.relations", Network),
    // Ce qui change en chaque personnage (voir `lib/arcs.ts`).
    defineFeature("characters.arcs", TrendingUp),
  ]),
  defineListModule("locations", MapPin, [defineFeature("locations.create", Plus), defineFeature("locations.list", List)]),
  defineModule("search", Search, []),
];

/**
 * Manuscrit : outils du romancier (manuscrit continu, suivi de rédaction,
 * dossier éditorial). Proposé seulement aux projets de roman (voir
 * `modulesFor`) ; ses onglets restent reconnus partout pour que la
 * disposition des onglets reste cohérente.
 */
export const NOVEL_MODULE: WorkspaceModule = defineModule("manuscript", BookText, [
  defineFeature("manuscript.read", BookOpenText),
  defineFeature("manuscript.progress", Target),
  defineFeature("manuscript.replace", Replace),
  defineFeature("manuscript.import", FileUp),
  defineFeature("manuscript.editorial", Megaphone),
  defineFeature("manuscript.continuity", Route),
]);

/** Fonctionnalités réservées aux romans. */
export const NOVEL_FEATURES = new Set(NOVEL_MODULE.features.map((feature) => feature.id));

/**
 * Scénario : outils du manga / de la BD (lecture et export du scénario,
 * chemin de fer, suivi, continuité). Proposé seulement aux projets de manga.
 */
export const MANGA_MODULE: WorkspaceModule = defineModule("script", Clapperboard, [
  defineFeature("script.read", BookOpenText),
  defineFeature("script.flatplan", GalleryThumbnails),
  defineFeature("script.production", Brush),
  defineFeature("script.progress", Target),
  defineFeature("script.continuity", Route),
]);

/** Fonctionnalités réservées aux mangas / BD. */
export const MANGA_FEATURES = new Set(MANGA_MODULE.features.map((feature) => feature.id));

/**
 * Scénario de série : lecture et export du scénario, suivi des épisodes.
 * Proposé seulement aux projets de série (l'écriture se fait dans la fiche
 * de chaque scène, la fiche de l'épisode dans celle de l'épisode).
 */
export const SERIES_MODULE: WorkspaceModule = defineModule("screenplay", Tv, [
  defineFeature("screenplay.read", BookOpenText),
  defineFeature("screenplay.progress", Target),
  defineFeature("screenplay.board", LayoutGrid),
  defineFeature("screenplay.breakdown", ClipboardList),
  defineFeature("screenplay.continuity", Route),
  defineFeature("screenplay.import", FileUp),
]);

/** Fonctionnalités réservées aux séries. */
export const SERIES_FEATURES = new Set(SERIES_MODULE.features.map((feature) => feature.id));

/**
 * Scénario de film : lecture et export au format du long métrage, suivi du
 * film (durée par acte, séquences), continuité. Proposé seulement aux
 * projets de film ; l'écriture se fait dans la fiche de chaque scène, comme
 * pour une série (même moteur, voir `lib/series.ts`).
 */
export const FILM_MODULE: WorkspaceModule = defineModule("film", Film, [
  defineFeature("film.read", BookOpenText),
  defineFeature("film.progress", Target),
  defineFeature("film.board", LayoutGrid),
  defineFeature("film.breakdown", ClipboardList),
  defineFeature("film.continuity", Route),
  defineFeature("film.import", FileUp),
]);

/** Fonctionnalités réservées aux films. */
export const FILM_FEATURES = new Set(FILM_MODULE.features.map((feature) => feature.id));

/**
 * Objets, faune et flore, factions : modules facultatifs, masqués tant que l'auteur ne
 * les a pas activés dans Paramètres du projet (voir `modulesFor`). Leurs
 * onglets restent reconnus partout ; ouverts alors que le module est
 * désactivé, ils le disent (rien n'est supprimé).
 */
export const ITEMS_MODULE: WorkspaceModule = defineListModule("items", Package, [defineFeature("items.create", Plus), defineFeature("items.list", List)]);

export const SPECIES_MODULE: WorkspaceModule = defineListModule("species", PawPrint, [
  defineFeature("species.create", Plus),
  defineFeature("species.list", List),
]);

export const FACTIONS_MODULE: WorkspaceModule = defineListModule("factions", Flag, [
  defineFeature("factions.create", Plus),
  defineFeature("factions.list", List),
]);

export const PEOPLES_MODULE: WorkspaceModule = defineListModule("peoples", Drama, [defineFeature("peoples.create", Plus), defineFeature("peoples.list", List)]);

export const MAGIC_MODULE: WorkspaceModule = defineListModule("magic", Zap, [defineFeature("magic.create", Plus), defineFeature("magic.list", List)]);

/** Module de la barre de gauche de chaque module du monde. */
export const WORLD_WORKSPACE_MODULES: Record<WorldModule, WorkspaceModule> = {
  item: ITEMS_MODULE,
  species: SPECIES_MODULE,
  faction: FACTIONS_MODULE,
  people: PEOPLES_MODULE,
  magic: MAGIC_MODULE,
};

/** Modules facultatifs activés pour le projet. */
export type EnabledWorldModules = Partial<Record<WorldModule, boolean>>;

/**
 * Modules de la barre de gauche pour un type de projet : après la Trame,
 * le module Manuscrit s'ajoute pour un roman, le module Scénario pour un
 * manga ou une BD, ou pour une série ; les personnages, les lieux et les
 * modules du monde viennent ensuite.
 */
export function modulesFor(projectType: string | null | undefined, world: EnabledWorldModules = {}, order: readonly string[] | null = null): WorkspaceModule[] {
  return applyModuleOrder(defaultModulesFor(projectType, world), order);
}

/**
 * Modules que l'on peut ranger dans les paramètres généraux, dans l'ordre
 * par défaut. « projectType » : le module du type de projet (Manuscrit,
 * Scénario), un seul par projet. La Recherche reste toujours à la fin.
 */
export const MODULE_ORDER_KEYS = [
  "details",
  "notes",
  "structure",
  "plot",
  "projectType",
  "characters",
  "locations",
  "items",
  "species",
  "factions",
  "peoples",
  "magic",
] as const;

export type ModuleOrderKey = (typeof MODULE_ORDER_KEYS)[number];

/**
 * Ancien ordre de la barre de gauche (l'univers d'abord), proposé dans les
 * paramètres généraux en un clic.
 */
export const PREVIOUS_MODULE_ORDER: readonly ModuleOrderKey[] = [
  "details",
  "characters",
  "locations",
  "items",
  "species",
  "factions",
  "peoples",
  "magic",
  "structure",
  "plot",
  "projectType",
  "notes",
];

/** Modules propres à un type de projet (rangés ensemble dans l'ordre de la barre). */
export const PROJECT_TYPE_MODULES: ReadonlySet<string> = new Set(["manuscript", "script", "screenplay", "film"]);

/** Clé de rangement d'un module (`null` : il ne se range pas). */
export function moduleOrderKey(id: string): ModuleOrderKey | null {
  if (PROJECT_TYPE_MODULES.has(id)) return "projectType";
  return (MODULE_ORDER_KEYS as readonly string[]).includes(id) ? (id as ModuleOrderKey) : null;
}

/** Ordre complet : celui choisi, complété des clés manquantes à leur place par défaut. */
export function normalizeModuleOrder(order: readonly string[] | null): ModuleOrderKey[] {
  const known = (order ?? []).filter(
    (key, index, all): key is ModuleOrderKey => (MODULE_ORDER_KEYS as readonly string[]).includes(key) && all.indexOf(key) === index,
  );
  const result = [...known];
  // Une clé absente (module ajouté depuis) se place après celle qui la précède par défaut.
  MODULE_ORDER_KEYS.forEach((key, index) => {
    if (result.includes(key)) return;
    const before = MODULE_ORDER_KEYS.slice(0, index)
      .reverse()
      .find((other) => result.includes(other));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, key);
  });
  return result;
}

/** Range les modules selon l'ordre choisi ; ceux qui ne se rangent pas gardent leur place. */
export function applyModuleOrder(modules: WorkspaceModule[], order: readonly string[] | null): WorkspaceModule[] {
  if (!order) return modules;
  const rank = new Map(normalizeModuleOrder(order).map((key, index) => [key, index]));
  const ranked = modules
    .filter((module) => moduleOrderKey(module.id) !== null)
    .sort((a, b) => rank.get(moduleOrderKey(a.id)!)! - rank.get(moduleOrderKey(b.id)!)!);
  let next = 0;
  return modules.map((module) => (moduleOrderKey(module.id) !== null ? ranked[next++] : module));
}

/** Module propre à un type de projet, placé juste après la Trame. */
const PROJECT_TYPE_MODULE: Record<string, WorkspaceModule> = {
  novel: NOVEL_MODULE,
  manga: MANGA_MODULE,
  webtoon: MANGA_MODULE,
  series: SERIES_MODULE,
  film: FILM_MODULE,
};

/** Module propre au type de projet (`null` : il n'en a pas). */
export function projectTypeModuleId(projectType: string | null | undefined): ModuleId | null {
  return PROJECT_TYPE_MODULE[projectType ?? ""]?.id ?? null;
}

/** Icône d'un type de projet : celle de son module dans la barre de gauche (projet personnalisé : une page). */
export function projectTypeIcon(projectType: string | null | undefined): LucideIcon {
  return PROJECT_TYPE_MODULE[projectType ?? ""]?.icon ?? FileText;
}

function defaultModulesFor(projectType: string | null | undefined, world: EnabledWorldModules): WorkspaceModule[] {
  // Objets, Faune et flore, Factions, Peuples puis Magie, juste après les
  // Lieux, s'ils sont activés.
  const worldModules = (["item", "species", "faction", "people", "magic"] as const)
    .filter((module) => world[module])
    .map((module) => WORLD_WORKSPACE_MODULES[module]);
  const after = WORKSPACE_MODULES.findIndex((module) => module.id === "locations");
  const base = [...WORKSPACE_MODULES.slice(0, after + 1), ...worldModules, ...WORKSPACE_MODULES.slice(after + 1)];

  const extra = PROJECT_TYPE_MODULE[projectType ?? ""] ?? null;
  if (!extra) return base;
  const index = base.findIndex((module) => module.id === "plot");
  return [...base.slice(0, index + 1), extra, ...base.slice(index + 1)];
}

/** Lecture complète des types sans module dédié (projet libre). */
export const STORY_READ_FEATURE = "structure.read";

/**
 * Continuité des projets libres (sans module dédié),
 * dans le Découpage. Le roman l'a dans son Manuscrit
 * (`manuscript.continuity`), la série et le film dans leur Scénario
 * (`screenplay.continuity`, `film.continuity`) ; le manga a la sienne, case
 * par case (`script.continuity`). Toutes sauf celle du manga ouvrent la
 * même vue.
 */
export const STORY_CONTINUITY_FEATURE = "structure.continuity";

/**
 * La fonctionnalité est-elle proposée à ce type de projet ? Les outils du
 * roman et du manga leur sont réservés ; la lecture complète générique ne
 * l'est pas à eux (ils lisent leur histoire dans le Manuscrit / Scénario).
 */
export function featureAvailable(featureId: string, projectType: string | null | undefined): boolean {
  if (NOVEL_FEATURES.has(featureId)) return projectType === "novel";
  if (MANGA_FEATURES.has(featureId)) return usesMangaTools(projectType);
  if (SERIES_FEATURES.has(featureId)) return projectType === "series";
  if (FILM_FEATURES.has(featureId)) return projectType === "film";
  if (featureId === STORY_READ_FEATURE) return projectType !== "novel" && !usesMangaTools(projectType) && projectType !== "film";
  if (featureId === STORY_CONTINUITY_FEATURE)
    return !usesMangaTools(projectType) && projectType !== "novel" && projectType !== "series" && projectType !== "film";
  return true;
}

/** Paramètres du projet : module affiché en bas de la barre de gauche. */
export const SETTINGS_MODULE: WorkspaceModule = {
  id: "settings",
  icon: FolderCog,
  get label() {
    return i18n.t("modules:modules.settings.label");
  },
  // Sections des modules dans le même ordre que la barre de gauche
  // (paramètres généraux) ; recalculées seulement quand cet ordre change.
  get features() {
    const order = getModuleOrder();
    if (settingsFeatures === null || order !== settingsOrder) {
      settingsOrder = order;
      settingsFeatures = orderSettingsSections(PROJECT_SETTINGS_SECTIONS, order).map((section) => ({
        id: `${SETTINGS_PREFIX}${section.id}`,
        // Accesseurs (get) : le libellé est relu à chaque rendu et suit la langue.
        get label() {
          return section.label;
        },
        // Section d'un module : son nom dans la barre de gauche quand le
        // nom complet ne tient pas (« Peuples, cultures et religions » → « Peuples »).
        get shortLabel() {
          return moduleOrderKey(section.id) ? getModule(section.id as ModuleId).label : undefined;
        },
        get description() {
          return section.description;
        },
        // Même icône que le module dans la barre de gauche.
        icon: moduleOrderKey(section.id) ? getModule(section.id as ModuleId).icon : section.icon,
      }));
    }
    return settingsFeatures;
  },
};

let settingsOrder: string[] | null = null;
let settingsFeatures: WorkspaceFeature[] | null = null;

/**
 * Sections des paramètres du projet : celles des modules suivent l'ordre
 * des modules ; les autres (informations, statuts, zone de danger) gardent
 * leur place.
 */
export function orderSettingsSections<T extends { id: string }>(sections: readonly T[], order: readonly string[] | null): T[] {
  const rank = new Map(normalizeModuleOrder(order).map((key, index) => [key as string, index]));
  const ranked = sections.filter((section) => rank.has(section.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  let next = 0;
  return sections.map((section) => (rank.has(section.id) ? ranked[next++] : section));
}

const ALL_MODULES: WorkspaceModule[] = [
  ...WORKSPACE_MODULES,
  ITEMS_MODULE,
  SPECIES_MODULE,
  FACTIONS_MODULE,
  PEOPLES_MODULE,
  MAGIC_MODULE,
  NOVEL_MODULE,
  MANGA_MODULE,
  SERIES_MODULE,
  FILM_MODULE,
  SETTINGS_MODULE,
];

/** Retourne un module par son identifiant. */
export function getModule(id: ModuleId): WorkspaceModule {
  return ALL_MODULES.find((module) => module.id === id) ?? ALL_MODULES[0];
}

/**
 * Fiche d'un personnage (onglet `character:<id>`) : fonctionnalité du module
 * Personnages, dont le libellé est le nom du personnage.
 */
function characterFeature(tabId: string, characterId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: UserRound,
    get label() {
      const character = useCharacterStore.getState().characters.find((item) => item.id === characterId);

      return (character && fullName(character)) || i18n.t("characters:tab.fallback");
    },
    get description() {
      return i18n.t("modules:features.characters.list.description");
    },
  };
}

/**
 * Fiche d'un lieu (onglet `location:<id>`) : fonctionnalité du module Lieux,
 * dont le libellé est le nom du lieu.
 */
function locationFeature(tabId: string, locationId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: MapPinned,
    get label() {
      const location = useLocationStore.getState().locations.find((item) => item.id === locationId);

      return location?.name || i18n.t("locations:tab.fallback");
    },
    get description() {
      return i18n.t("modules:features.locations.list.description");
    },
  };
}

/**
 * Fiche d'un objet, d'une espèce ou d'une faction (onglet `item:<id>`,
 * `species:<id>`, `faction:<id>`) :
 * fonctionnalité du module, dont le libellé est le nom de la fiche.
 */
function worldFeature(tabId: string, module: WorldModule, entryId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: WORLD_WORKSPACE_MODULES[module].icon,
    get label() {
      const entry = useWorldStore.getState()[module].entries.find((item) => item.id === entryId);
      return entry?.name || i18n.t("world:tab.fallback");
    },
    get description() {
      return i18n.t(`modules:features.${WORLD_WORKSPACE_MODULES[module].id as WorldWorkspaceModuleId}.list.description`);
    },
  };
}

/**
 * Fiche d'un élément du découpage (onglet `structure-node:<id>`) :
 * fonctionnalité du module Découpage, dont le libellé est le nom de
 * l'élément (« Chapitre 3 — Le départ »).
 */
function structureNodeFeature(tabId: string, nodeId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: ListTree,
    get label() {
      const structure = useStructureStore.getState().structure;
      const node = structure?.nodes.find((item) => item.id === nodeId);

      if (!structure || !node) return i18n.t("structure:node.fallback");

      const levels = resolveLevels(structure, (template, index, form) =>
        index < 3
          ? i18n.t(`structure:templates.${template}.levels.${String(index) as "0" | "1" | "2"}.${form}`)
          : i18n.t("structure:levels.fallback", { number: index + 1 }),
      );

      return nodeHeading(node, levels, numberNodes(structure.nodes, levels, structure.autoNumbering)).label;
    },
    get description() {
      return i18n.t("modules:features.structure.plan.description");
    },
  };
}

/**
 * Note ouverte (onglet `note:<id>`) : fonctionnalité du module Notes, dont
 * le libellé est le titre de la note.
 */
function noteFeature(tabId: string, noteId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: NotebookText,
    get label() {
      const note = useNoteStore.getState().notes.find((item) => item.id === noteId);

      return note ? note.title || i18n.t("notes:untitled") : i18n.t("notes:tab.fallback");
    },
    get description() {
      return i18n.t("modules:features.notes.list.description");
    },
  };
}

/** Planche d'inspiration (onglet `board:<id>`) : son libellé est le nom de la planche. */
function boardFeature(tabId: string, boardId: string): WorkspaceFeature {
  return {
    id: tabId,
    icon: Lightbulb,
    get label() {
      const board = useBoardStore.getState().boards.find((item) => item.id === boardId);

      return board ? board.name : i18n.t("modules:features.boards.label");
    },
    get description() {
      return i18n.t("modules:features.boards.description");
    },
  };
}

/** Retrouve une fonctionnalité (et son module) par son identifiant. */
export function findFeature(featureId: string): { module: WorkspaceModule; feature: WorkspaceFeature } | undefined {
  const characterId = characterIdOfTab(featureId);

  if (characterId) {
    return {
      module: getModule("characters"),
      feature: characterFeature(featureId, characterId),
    };
  }

  const locationId = locationIdOfTab(featureId);

  if (locationId) {
    return {
      module: getModule("locations"),
      feature: locationFeature(featureId, locationId),
    };
  }

  const worldEntry = worldEntryOfTab(featureId);

  if (worldEntry) {
    return {
      module: WORLD_WORKSPACE_MODULES[worldEntry.module],
      feature: worldFeature(featureId, worldEntry.module, worldEntry.id),
    };
  }

  const nodeId = structureNodeIdOfTab(featureId);

  if (nodeId) {
    return {
      module: getModule("structure"),
      feature: structureNodeFeature(featureId, nodeId),
    };
  }

  const noteId = noteIdOfTab(featureId);

  if (noteId) {
    return {
      module: getModule("notes"),
      feature: noteFeature(featureId, noteId),
    };
  }

  const boardId = boardIdOfTab(featureId);

  if (boardId) {
    return {
      module: getModule("notes"),
      feature: boardFeature(featureId, boardId),
    };
  }

  for (const module of ALL_MODULES) {
    const feature = module.features.find((item) => item.id === featureId);

    if (feature) {
      return { module, feature };
    }
  }

  return undefined;
}
