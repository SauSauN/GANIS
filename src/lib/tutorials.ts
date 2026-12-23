import {
  BookA,
  BookOpenText,
  Brush,
  Clapperboard,
  ClipboardList,
  Drama,
  FileText,
  FileUp,
  Film,
  Filter,
  Flag,
  FolderOpen,
  FolderTree,
  GalleryThumbnails,
  History,
  Image,
  Images,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  ListTree,
  MapPin,
  Megaphone,
  Network,
  NotebookText,
  Package,
  PawPrint,
  PenLine,
  Play,
  Power,
  Replace,
  Route,
  Settings2,
  StickyNote,
  Target,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { create } from "zustand";
import i18n from "@/i18n";
import { useHelpStore } from "@/lib/shortcuts";
import { getExperienceLevel } from "@/lib/preferences";
import { looseObjects } from "@/i18n/loose";
import { readStored, writeStored } from "@/lib/storage";

/*
 * Tutoriels de l'espace de travail : un par type de projet (le mode de
 * démarrage : par où commencer) et un par module.
 *
 * Textes : `tutorials.json` → `<id>.title`, `<id>.intro`, et pour chaque
 * étape `<id>.steps.<étape>` (`title`, `text`, `points`). Une étape peut
 * ouvrir une fonctionnalité de l'espace de travail (`open`).
 */

/**
 * Texte de `tutorials.json`, sans typage des clés (voir `i18next.d.ts`). Lu
 * au rendu, il suit la langue courante. `tutorials.test.ts` vérifie les clés.
 */
export function tutorialText<T = string>(key: string, options?: Record<string, unknown>): T {
  return looseObjects(i18n.t.bind(i18n))(`tutorials:${key}`, options) as T;
}

export type TutorialId =
  | "novel"
  | "manga"
  | "story"
  | "film"
  | "characters"
  | "locations"
  | "items"
  | "species"
  | "factions"
  | "peoples"
  | "magic"
  | "structure"
  | "plot"
  | "details"
  | "notes";

export interface TutorialStep {
  id: string;
  icon: LucideIcon;
  /** Fonctionnalité proposée à cette étape (voir `modules.ts`). */
  open?: string;
}

export interface Tutorial {
  icon: LucideIcon;
  steps: TutorialStep[];
}

export const TUTORIALS: Record<TutorialId, Tutorial> = {
  novel: {
    icon: BookOpenText,
    steps: [
      { id: "start", icon: PenLine, open: "synopsis.edit" },
      { id: "plan", icon: ListTree, open: "structure.plan" },
      { id: "write", icon: NotebookText },
      { id: "import", icon: FileUp, open: "manuscript.import" },
      { id: "manuscript", icon: BookOpenText, open: "manuscript.read" },
      { id: "progress", icon: Target, open: "manuscript.progress" },
      { id: "replace", icon: Replace, open: "manuscript.replace" },
      { id: "editorial", icon: Megaphone, open: "manuscript.editorial" },
    ],
  },
  manga: {
    icon: Clapperboard,
    steps: [
      { id: "start", icon: PenLine, open: "synopsis.edit" },
      { id: "plan", icon: ListTree, open: "structure.plan" },
      { id: "chapter", icon: Target },
      { id: "panels", icon: Layers },
      { id: "art", icon: Image },
      { id: "read", icon: BookOpenText, open: "script.read" },
      { id: "flatplan", icon: GalleryThumbnails, open: "script.flatplan" },
      { id: "production", icon: Brush, open: "script.production" },
      { id: "progress", icon: Target, open: "script.progress" },
      { id: "continuity", icon: Route, open: "script.continuity" },
    ],
  },
  story: {
    icon: Play,
    steps: [
      { id: "start", icon: PenLine, open: "synopsis.edit" },
      { id: "cast", icon: Users, open: "characters.create" },
      { id: "world", icon: MapPin, open: "locations.create" },
      { id: "plan", icon: ListTree, open: "structure.plan" },
      { id: "plot", icon: Waypoints, open: "plot.board" },
      { id: "read", icon: Play, open: "structure.read" },
    ],
  },
  film: {
    icon: Film,
    steps: [
      { id: "start", icon: PenLine, open: "synopsis.edit" },
      { id: "cast", icon: Users, open: "characters.create" },
      { id: "plan", icon: ListTree, open: "structure.plan" },
      { id: "scene", icon: Clapperboard },
      { id: "progress", icon: Target, open: "film.progress" },
      { id: "read", icon: BookOpenText, open: "film.read" },
      { id: "continuity", icon: Route, open: "film.continuity" },
      { id: "board", icon: LayoutGrid, open: "film.board" },
      { id: "dossier", icon: FolderOpen, open: "film.progress" },
      { id: "breakdown", icon: ClipboardList, open: "film.breakdown" },
    ],
  },
  characters: {
    icon: Users,
    steps: [
      { id: "create", icon: UserPlus, open: "characters.create" },
      { id: "level", icon: Settings2, open: "settings:characters" },
      { id: "images", icon: Image },
      { id: "relations", icon: Network, open: "characters.relations" },
    ],
  },
  locations: {
    icon: MapPin,
    steps: [
      { id: "create", icon: MapPin, open: "locations.create" },
      { id: "nest", icon: FolderTree, open: "locations.list" },
      { id: "types", icon: Settings2, open: "settings:locations" },
      { id: "links", icon: Link2 },
    ],
  },
  items: {
    icon: Package,
    steps: [
      { id: "enable", icon: Power, open: "settings:items" },
      { id: "categories", icon: Filter, open: "settings:items" },
      { id: "create", icon: Package, open: "items.create" },
      { id: "nest", icon: FolderTree, open: "items.list" },
      { id: "links", icon: Link2 },
    ],
  },
  species: {
    icon: PawPrint,
    steps: [
      { id: "enable", icon: Power, open: "settings:species" },
      { id: "nature", icon: PawPrint, open: "species.create" },
      { id: "hierarchy", icon: FolderTree, open: "species.list" },
      { id: "character", icon: UserRound },
      { id: "links", icon: Link2 },
    ],
  },
  factions: {
    icon: Flag,
    steps: [
      { id: "enable", icon: Power, open: "settings:factions" },
      { id: "create", icon: Flag, open: "factions.create" },
      { id: "branches", icon: FolderTree, open: "factions.list" },
      { id: "members", icon: Users },
      { id: "relations", icon: Link2 },
    ],
  },
  peoples: {
    icon: Drama,
    steps: [
      { id: "enable", icon: Power, open: "settings:peoples" },
      { id: "create", icon: Drama, open: "peoples.create" },
      { id: "branches", icon: FolderTree, open: "peoples.list" },
      { id: "links", icon: Link2 },
      { id: "existing", icon: Flag },
    ],
  },
  magic: {
    icon: Zap,
    steps: [
      { id: "enable", icon: Power, open: "settings:magic" },
      { id: "create", icon: Zap, open: "magic.create" },
      { id: "branches", icon: FolderTree, open: "magic.list" },
      { id: "links", icon: Link2 },
      { id: "existing", icon: UserRound },
    ],
  },
  structure: {
    icon: ListTree,
    steps: [
      { id: "plan", icon: ListTree, open: "structure.plan" },
      { id: "sheet", icon: NotebookText },
      { id: "documents", icon: FileUp },
      { id: "settings", icon: Settings2, open: "settings:structure" },
    ],
  },
  plot: {
    icon: Waypoints,
    steps: [
      { id: "board", icon: Waypoints, open: "plot.board" },
      { id: "links", icon: Link2 },
      { id: "connect", icon: Network },
      { id: "reading", icon: BookOpenText, open: "plot.reading" },
    ],
  },
  details: {
    icon: FileText,
    steps: [
      { id: "home", icon: Info, open: "home" },
      { id: "synopsis", icon: PenLine, open: "synopsis.edit" },
      { id: "glossary", icon: BookA, open: "glossary.list" },
      { id: "gallery", icon: Images, open: "gallery" },
      { id: "history", icon: History, open: "history" },
      { id: "trash", icon: Trash2, open: "trash" },
    ],
  },
  notes: {
    icon: StickyNote,
    steps: [
      { id: "create", icon: NotebookText, open: "notes.create" },
      { id: "editor", icon: PenLine },
      { id: "organize", icon: FolderTree, open: "notes.list" },
      { id: "wall", icon: StickyNote, open: "notes.wall" },
    ],
  },
};

/** Le mode de démarrage d'un type de projet. */
export function tutorialForProject(projectType: string | null | undefined): TutorialId {
  if (projectType === "novel") return "novel";
  if (projectType === "manga" || projectType === "webtoon") return "manga";
  if (projectType === "film") return "film";
  return "story";
}

/** Tutoriel d'un module de la barre de gauche (`null` s'il n'en a pas). */
export function tutorialForModule(moduleId: string): TutorialId | null {
  switch (moduleId) {
    case "manuscript":
      return "novel";
    case "script":
      return "manga";
    case "film":
      return "film";
    case "characters":
    case "locations":
    case "items":
    case "species":
    case "factions":
    case "peoples":
    case "magic":
    case "structure":
    case "plot":
    case "details":
    case "notes":
      return moduleId;
    default:
      return null;
  }
}

// ----------------------------------------------------------------------------
// Fenêtre du tutoriel
// ----------------------------------------------------------------------------

interface TutorialState {
  open: TutorialId | null;
  /** Étape affichée à l'ouverture. */
  step: number;
  /** Étape où reprendre : l'auteur est parti essayer une fonctionnalité. */
  resume: { id: TutorialId; step: number } | null;
  show: (id: TutorialId) => void;
  /** Ferme la fenêtre en gardant l'étape, pour reprendre au même endroit. */
  pause: (step: number) => void;
  close: () => void;
}

export const useTutorialStore = create<TutorialState>((set, get) => ({
  open: null,
  step: 0,
  resume: null,
  show: (id) => {
    const { resume } = get();
    set({ open: id, step: resume?.id === id ? resume.step : 0, resume: null });
  },
  pause: (step) => {
    const { open } = get();
    if (open) set({ open: null, resume: { id: open, step } });
  },
  close: () => set({ open: null, resume: null }),
}));

const SEEN_PREFIX = "ganis-tutorial-seen-";

/** Tutoriels « par où commencer », un par type de projet. */
const PROJECT_TUTORIALS: ReadonlySet<TutorialId> = new Set(["novel", "manga", "story", "film"]);

/**
 * Ouverture automatique selon le niveau choisi au premier lancement :
 * tout pour un débutant, le tutoriel du type de projet pour un auteur
 * intermédiaire, rien pour un expert.
 */
function autoOpenAllowed(id: TutorialId): boolean {
  const level = getExperienceLevel();
  if (level === "expert") return false;
  if (level === "intermediate") return PROJECT_TUTORIALS.has(id);
  return true;
}

/**
 * Un tutoriel s'ouvre seul une fois sur cet appareil. Si une autre fenêtre
 * d'aide est ouverte, il attend une prochaine occasion (rien n'est mémorisé).
 */
export function showTutorialOnce(id: TutorialId) {
  if (!autoOpenAllowed(id)) return;
  if (useTutorialStore.getState().open || useHelpStore.getState().open) return;
  try {
    if (readStored(SEEN_PREFIX + id)) return;
    writeStored(SEEN_PREFIX + id, "1");
  } catch {
    return; // stockage indisponible : pas d'ouverture automatique
  }
  useTutorialStore.getState().show(id);
}
