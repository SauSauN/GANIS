import { STATUS_PALETTE } from "@/lib/statusPalette";

/** Trame : types et constantes (voir `plot.ts`). */

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export type PlotStatus = "idea" | "draft" | "written" | "revised";
export type PlotLinkKind = "impact" | "influence" | "meeting";
export type MysteryStatus = "open" | "solved" | "dropped";

export interface PlotLane {
  id: string;
  name: string;
  /** « #rrggbb » ; se change dans Paramètres du projet › Trame. */
  color: string;
  main: boolean;
  hidden: boolean;
  /** Trame qui suit un personnage du projet (facultatif). */
  characterId: string | null;
}

export interface PlotEvent {
  id: string;
  laneId: string;
  /**
   * Moment, la ligne du plateau : 0 = début de l'histoire principale,
   * 1, 2… la suite ; -1, -2… le passé narratif (-1 juste avant le début).
   */
  row: number;
  title: string;
  /** Ce qui se passe. */
  note: string;
  pivot: boolean;
  status: PlotStatus;
  /** Étiquettes libres (thèmes, « flash-back »…). */
  tags: string[];
  /** Personnages présents (fiches du projet). */
  characterIds: string[];
  /** Point de vue (personnage du projet). */
  povId: string | null;
  locationId: string | null;
  /**
   * Fiches du monde présentes dans l'événement (objets, faune et flore,
   * factions, peuples, magie). Une fiche supprimée depuis est ignorée.
   */
  entries: PlotEntryRef[];
  /** Élément du découpage où l'événement est raconté (chapitre, scène…) : il fixe sa place dans la lecture. */
  nodeId: string | null;
  /** Autres scènes où l'événement est raconté à nouveau (souvenir, autre point de vue…). */
  alsoNodeIds: string[];
  noteIds: string[];
  /** Date dans l'histoire, telle que l'auteur l'écrit (« 3e lune, an 312 »). */
  date: string;
  /** Année dans le calendrier de l'histoire : place l'événement sur la frise chronologique. */
  year: number | null;
  /** Fin d'une période (même calendrier) ; `null` : événement ponctuel. */
  yearEnd: number | null;
  /** Mois, jour, heure du début (selon la précision de la frise choisie pour le projet). */
  yearDetail: YearDetail | null;
  /** Mois, jour, heure de la fin d'une période. */
  yearEndDetail: YearDetail | null;
  words: number;
}

/** Précision de la frise chronologique, réglée dans les paramètres du projet. */
export type TimePrecision = "year" | "month" | "day" | "hour";
export const TIME_PRECISIONS: TimePrecision[] = ["year", "month", "day", "hour"];

/** Date dans l'année : mois (1-12), jour du mois, heure (0-23). Un jour suppose un mois, une heure un jour. */
export interface YearDetail {
  month: number;
  day: number | null;
  hour: number | null;
}

/** Époque de la frise chronologique (« Guerre des Cendres », an 301 à 318). */
export interface PlotEra {
  id: string;
  name: string;
  from: number;
  to: number;
  color: string;
}

/** Fiche du monde citée par un événement. */
export interface PlotEntryRef {
  kind: "item" | "species" | "faction" | "people" | "magic";
  id: string;
}

export interface PlotLink {
  id: string;
  from: string;
  to: string;
  kind: PlotLinkKind;
  label: string;
  /** Conséquence sur la trame visée. */
  note: string;
}

export interface PlotQuestion {
  id: string;
  text: string;
  done: boolean;
  eventId: string | null;
}

export interface PlotMystery {
  id: string;
  question: string;
  status: MysteryStatus;
  answer: string;
  /** Comment et quand la réponse est révélée. */
  payoff: string;
  /** Événement de la révélation. */
  payoffEventId: string | null;
}

export interface PlotClue {
  id: string;
  text: string;
  /** Événement où l'indice est planté. */
  eventId: string | null;
  mysteryId: string | null;
}

export interface PlotData {
  version: 1;
  lanes: PlotLane[];
  events: PlotEvent[];
  links: PlotLink[];
  /** Étiquette d'un moment (« Chapitre 3, lundi soir »). */
  rowLabels: Record<number, string>;
  /** Un acte commence à ce moment. */
  acts: Record<number, string>;
  /** Tension de 0 (calme) à 10 (à bout de souffle). */
  tension: Record<number, number>;
  /** Ordre de lecture choisi à la main (les événements absents suivent l'ordre du plan). */
  readingOrder: string[];
  /** Vrai : l'ordre de lecture suit le découpage du projet. */
  readingFollowsStructure: boolean;
  questions: PlotQuestion[];
  mysteries: PlotMystery[];
  clues: PlotClue[];
  /** Objectif de mots (0 : aucun). */
  goal: number;
  /** Modèles de structure créés par l'auteur. */
  templates: PlotCustomTemplate[];
  /** Ordre des événements à l'intérieur d'un élément du découpage (élément → événements). */
  sceneOrder: Record<string, string[]>;
  /** Frise chronologique : époques, dans l'ordre. */
  eras: PlotEra[];
  /** Nom des années dans l'histoire (« an », « EC »…), affiché sur la frise. */
  yearLabel: string;
  /** Jusqu'où la frise descend : l'année (par défaut), le mois, le jour ou l'heure. */
  timePrecision: TimePrecision;
}

/** Modèle de structure de l'auteur : ses étapes, réparties du début à la fin. */
export interface PlotCustomTemplate {
  id: string;
  name: string;
  steps: string[];
}

// ----------------------------------------------------------------------------
// Constantes
// ----------------------------------------------------------------------------

/** Couleurs des trames, attribuées à la création (modifiables dans les paramètres). */
export const PLOT_PALETTE = ["#e0483d", "#2b7de9", "#e3a21a", "#1fa37a", "#8e5bd6", "#e2599c", "#0fa3b8", "#7a8a99"];

export const STATUS_ORDER: PlotStatus[] = ["idea", "draft", "written", "revised"];
export const STATUS_COLORS: Record<PlotStatus, string> = {
  idea: STATUS_PALETTE.idle,
  draft: STATUS_PALETTE.draft,
  written: STATUS_PALETTE.done,
  revised: STATUS_PALETTE.checked,
};

export const LINK_KINDS: PlotLinkKind[] = ["impact", "influence", "meeting"];
export const MYSTERY_STATUSES: MysteryStatus[] = ["open", "solved", "dropped"];

/** Modèles de structure : place relative de chaque étape (0 = début, 1 = fin). */
export const PLOT_TEMPLATES: Array<{ id: string; beats: number[] }> = [
  { id: "three", beats: [0, 0.25, 0.5, 0.75, 0.9] },
  { id: "hero", beats: [0, 0.08, 0.15, 0.22, 0.3, 0.4, 0.5, 0.58, 0.66, 0.78, 0.88, 0.96] },
  { id: "stc", beats: [0, 0.05, 0.12, 0.22, 0.28, 0.35, 0.5, 0.62, 0.75, 0.85] },
  { id: "circle", beats: [0, 0.12, 0.25, 0.4, 0.55, 0.68, 0.82, 0.94] },
  { id: "five", beats: [0, 0.2, 0.5, 0.7, 0.9] },
  { id: "seven", beats: [0, 0.15, 0.3, 0.5, 0.65, 0.8, 0.95] },
  { id: "kishotenketsu", beats: [0, 0.25, 0.5, 0.75] },
  { id: "fichtean", beats: [0, 0.2, 0.4, 0.6, 0.8, 0.92] },
  { id: "spine", beats: [0, 0.1, 0.2, 0.35, 0.55, 0.8, 0.95] },
  { id: "mystery", beats: [0, 0.1, 0.3, 0.5, 0.7, 0.88, 0.97] },
  { id: "romance", beats: [0, 0.1, 0.25, 0.5, 0.6, 0.75, 0.88, 0.97] },
];

/** Moments possibles : du passé le plus lointain au dernier moment. */
export const MIN_ROW = -9_999;
export const MAX_ROW = 9_999;

/** Lignes de passé toujours proposées au-dessus du début de l'histoire. */
export const PAST_MIN_ROWS = 4;

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
