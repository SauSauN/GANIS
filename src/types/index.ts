// ============================================================================
// GANIS — Types partagés entre le frontend et le backend Rust.
// ============================================================================
// Les types des modèles Rust (src-tauri/src/models/) sont générés par ts-rs
// dans `./generated/` (`npm run types`) et réexportés ici : ne pas les
// recopier à la main. Les autres types restent à synchroniser avec les
// structs Rust exposés via #[derive(Serialize)].
// ============================================================================

import type { Project } from "./generated/Project";
import type { ProjectStatus } from "./generated/ProjectStatus";
import type { ProjectType } from "./generated/ProjectType";
import type { UserPublic } from "./generated/UserPublic";

export type { AuthorProfile } from "./generated/AuthorProfile";
export type { BackupInfo } from "./generated/BackupInfo";
export type { BackupSettings } from "./generated/BackupSettings";
export type { ExternalBackupReport } from "./generated/ExternalBackupReport";
export type { ExternalBackupStatus } from "./generated/ExternalBackupStatus";
export type { PackageType } from "./generated/PackageType";
export type { Project } from "./generated/Project";
export type { ProjectStatus } from "./generated/ProjectStatus";
export type { ProjectType } from "./generated/ProjectType";
export type { ProjectVisibility } from "./generated/ProjectVisibility";
export type { Role } from "./generated/Role";
export type { ThemeData } from "./generated/ThemeData";
export type { ThemePalette } from "./generated/ThemePalette";
export type { UserPackage } from "./generated/UserPackage";
export type { VisibilityChange } from "./generated/VisibilityChange";

/**
 * Utilisateur tel qu'exposé par le backend (`UserPublic` en Rust). Le hash
 * et le sel du mot de passe ne sont jamais transmis à l'interface.
 */
export type User = UserPublic;

// ----------------------------------------------------------------------------
// Utilisateurs & authentification
// ----------------------------------------------------------------------------

/**
 * Compte créé (inscription, configuration initiale).
 *
 * `recoveryKey` n'est transmise qu'à cet instant : elle n'est stockée nulle
 * part en clair et ne pourra plus jamais être relue. Elle vaut `null` tant
 * que les clés de récupération sont désactivées (`RECOVERY_KEY_ENABLED`).
 */
export interface AccountCreated {
  user: User;
  recoveryKey: string | null;
}

/**
 * Connexion réussie.
 *
 * `recoveryKey` n'est présente que si le compte vient d'être chiffré à
 * cette connexion (compte créé avant le chiffrement) : elle doit être
 * montrée une seule fois.
 */
export interface LoginResult {
  user: User;
  recoveryKey: string | null;
}

// ----------------------------------------------------------------------------
// Projets narratifs
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// Format .ganix (export / import d'un projet)
// ----------------------------------------------------------------------------

/** Contenu d'un `.ganix`, compté à la vérification. */
export interface GanixCounts {
  characters: number;
  locations: number;
  structureNodes: number;
  relations: number;
  placeLinks: number;
}

/** Aperçu d'un `.ganix` vérifié, en attente de confirmation. */
export interface GanixPreview {
  stagingId: string;
  name: string;
  description: string;
  type: ProjectType;
  status: ProjectStatus;
  exportedAt: string; // RFC 3339, UTC
  createdWith: string;
  counts: GanixCounts;
  sizeBytes: number;
  /** L'utilisateur a déjà ce projet : copie ou remplacement. */
  alreadyOwned: boolean;
}

/** Fichier choisi ou ouvert : son aperçu, ou son nom s'il est protégé par un mot de passe. */
export type GanixInspection = { kind: "preview"; preview: GanixPreview } | { kind: "locked"; fileName: string };

/** Choix quand l'utilisateur a déjà le projet du fichier. */
export type GanixImportMode = "copy" | "replace";

export interface GanixImportOutcome {
  project: Project;
  /** Remplacement : copie chiffrée de l'ancienne version, placée dans la corbeille des projets. */
  backup: Project | null;
}

// ----------------------------------------------------------------------------
// Synopsis
// ----------------------------------------------------------------------------

/**
 * Synopsis d'un projet narratif.
 *
 * Un projet n'a qu'un seul synopsis, stocké dans la base de données
 * propre au projet. Il contient :
 *   - le contenu textuel du synopsis (éditeur riche, HTML) ;
 *   - les genres associés (ex. "Fantasy", "Aventure") ;
 *   - les sous-genres associés (ex. "Dark Fantasy") ;
 *   - les tons associés (ex. "Sombre", "Épique").
 */
export interface Synopsis {
  id: string;
  content: string;
  genres: string[];
  subgenres: string[];
  tone: string[];
  createdAt: string; // RFC 3339, UTC
  updatedAt: string; // RFC 3339, UTC
}

// ----------------------------------------------------------------------------
// Découpage du récit
// ----------------------------------------------------------------------------

/**
 * Modèle de découpage : il donne un nom et une numérotation à chacun des
 * trois niveaux (ex. roman : Partie › Chapitre › Scène). Voir
 * `lib/structure.ts`.
 */
export type StructureTemplateId = "novel" | "manga" | "webtoon" | "film" | "series" | "game" | "rpg" | "generic";

/**
 * Numérotation d'un niveau : continue dans tout le projet, qui repart dans
 * chaque élément parent, ou aucune.
 */
export type StructureNumbering = "continuous" | "perParent" | "none";

/** Niveau du découpage (correspond à `StructureLevel` en Rust). */
export interface StructureLevel {
  /** Identifiant stable (suit le niveau quand on en insère ou retire un). */
  id: string;
  /** Nom au singulier ; `null` : nom du modèle, traduit. */
  one: string | null;
  /** Nom au pluriel ; `null` : nom du modèle, traduit. */
  other: string | null;
  numbering: StructureNumbering;
  /** Premier numéro (souvent 1). */
  start: number;
  /** Nombre minimal de chiffres (2 → « 01 »). */
  digits: number;
  /** Couleur « #rrggbb » ; `null` : couleur par défaut selon la place du niveau. */
  color: string | null;
}

/** Niveau envoyé pour personnaliser le découpage (`id` absent : nouveau). */
export interface StructureLevelInput {
  id?: string;
  one: string;
  other: string;
  numbering: StructureNumbering;
  start: number;
  digits: number;
  color?: string | null;
}

/** Élément du découpage (correspond à `StructureNode` en Rust). */
export interface StructureNode {
  id: string;
  /** `null` : élément à la racine. */
  parentId: string | null;
  /** Niveau (0 = le plus large). */
  level: number;
  /** Titre facultatif : « Chapitre 3 — <titre> ». */
  title: string;
  summary: string;
  /** Ordre parmi les éléments de même parent. */
  position: number;
  /** Faux : élément hors numérotation (prologue, interlude…). */
  numbered: boolean;
  /**
   * Numéro enregistré (numérotation non automatique). Ignoré quand la
   * numérotation est automatique : le numéro est alors calculé.
   */
  number: number | null;
  /** Mots du texte de l'élément (roman) ; le texte est chargé à la demande. */
  contentWords: number;
  /** Objectif de mots (roman) ; `null` : aucun. */
  wordGoal: number | null;
  /** État de rédaction (roman) ; `null` : à écrire. */
  writingStatus: WritingStatus | null;
  /** Personne grammaticale de la narration (roman). */
  narrativePerson: NarrativePerson | null;
  /** Temps verbal de la narration (roman). */
  narrativeTense: NarrativeTense | null;
  /** Objectif narratif d'un chapitre (manga). */
  narrativeGoal: string;
  /** Nombre de pages visé pour un chapitre (manga) ; `null` : aucun. */
  pageGoal: number | null;
  /** Statut du scénario d'un chapitre (manga) ; `null` : à préparer. */
  scriptStatus: ScriptStatus | null;
  /** Fonction narrative d'une page (manga). */
  rhythm: Rhythm | null;
  /** Vrai : révélation après le tourné de page (manga). */
  pageTurn: boolean;
  /** Dernière étape de fabrication terminée d'une page (manga) ; `null` : rien de commencé. */
  productionStage: ProductionStage | null;
  /** Logline d'un épisode (série). */
  logline: string;
  /** Durée visée d'un épisode, en minutes (série) ; `null` : aucune. */
  runtimeGoal: number | null;
  /** Statut d'écriture d'un épisode (série) ; `null` : idée. */
  episodeStatus: EpisodeStatus | null;
  /** Scénariste attribué à un épisode (série). */
  writer: string;
  /** En-tête d'une scène (série) : intérieur / extérieur. */
  scenePlace: ScenePlace | null;
  /** Lieu d'une scène (série) : fiche de lieu (peut ne plus exister). */
  sceneLocationId: string | null;
  /** Moment d'une scène (série). */
  sceneTime: SceneTime | null;
  /** Échéance d'un épisode (série) : AAAA-MM-JJ ; `null` : aucune. */
  dueDate?: string | null;
  createdAt: string; // RFC 3339, UTC
  updatedAt: string; // RFC 3339, UTC
}

// ----------------------------------------------------------------------------
// Série : fiche d'épisode et scénario des scènes (voir `series_service.rs`)
// ----------------------------------------------------------------------------

export const EPISODE_STATUSES = ["idea", "outline", "draft", "revision", "final"] as const;
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

export const SCENE_PLACES = ["int", "ext", "intExt"] as const;
export type ScenePlace = (typeof SCENE_PLACES)[number];

export const SCENE_TIMES = ["day", "night", "morning", "evening", "dawn", "dusk", "continuous", "later"] as const;
export type SceneTime = (typeof SCENE_TIMES)[number];

/** Éléments du scénario : action, réplique, transition, plan, note (non imprimée). */
export const SCREENPLAY_KINDS = ["action", "dialogue", "transition", "shot", "note"] as const;
export type ScreenplayKind = (typeof SCREENPLAY_KINDS)[number];

export interface SceneBlock {
  id: string;
  sceneId: string;
  position: number;
  kind: ScreenplayKind;
  /** Personnage qui parle (dialogue seulement). */
  characterId: string | null;
  /** Didascalie de la réplique (dialogue seulement). */
  parenthetical: string;
  content: string;
  /** Dernière modification du texte (pas de la place) de l'élément. */
  updatedAt?: string;
}

export interface SceneScript {
  scene: StructureNode;
  blocks: SceneBlock[];
}

export interface SceneBlockInput {
  id?: string | null;
  kind: ScreenplayKind;
  characterId?: string | null;
  parenthetical?: string;
  content: string;
}

export interface SceneScriptInput {
  place: ScenePlace | null;
  locationId: string | null;
  time: SceneTime | null;
  blocks: SceneBlockInput[];
}

export interface EpisodeFields {
  logline: string;
  runtimeGoal: number | null;
  episodeStatus: EpisodeStatus | null;
  writer: string;
  /** Échéance (AAAA-MM-JJ) ; `null` : aucune. */
  dueDate: string | null;
}

/** Moments clés de la structure d'un film (repères placés sur une scène). */
export const FILM_BEATS = ["inciting", "plot1", "midpoint", "plot2", "climax"] as const;
export type FilmBeat = (typeof FILM_BEATS)[number];

/** Couleurs des révisions de tournage, dans l'ordre d'usage. */
export const REVISION_COLORS = ["white", "blue", "pink", "yellow", "green", "goldenrod", "buff", "salmon"] as const;
export type RevisionColor = (typeof REVISION_COLORS)[number];

/** Révision de tournage en cours : sa couleur et sa date de début (UTC). */
export interface FilmRevision {
  color: RevisionColor;
  since: string;
}

/** Fiche du film entier (voir `044_film.sql` et `045_film_tools.sql`). */
export interface FilmDetails {
  logline: string;
  /** Durée visée en minutes (`null` : aucune). */
  runtimeGoal: number | null;
  writer: string;
  /** Dossier du film (le synopsis est celui du projet). */
  intention: string;
  pitch: string;
  /** Moment clé → scène. */
  beats: Partial<Record<FilmBeat, string>>;
  revision: FilmRevision | null;
  /** Scène → numéro verrouillé (« 12 », « 12A »). */
  lockedNumbers: Record<string, string>;
  /** Partie illisible (données abîmées) : affichée vide, jamais remplacée. */
  damaged?: boolean;
}

/** Dépouillement d'une scène : ce qui n'a pas de fiche (voir `045_film_tools.sql`). */
export const BREAKDOWN_FIELDS = ["extras", "props", "costumes", "makeup", "vehicles", "effects", "sound", "notes"] as const;
export type BreakdownField = (typeof BREAKDOWN_FIELDS)[number];
export type SceneBreakdown = Record<BreakdownField, string>;

export interface SceneBreakdownRow {
  sceneId: string;
  breakdown: SceneBreakdown;
  /** Partie illisible (données abîmées) : affichée vide, jamais remplacée. */
  damaged?: boolean;
}

// ----------------------------------------------------------------------------
// Manga / BD : scénario par page et par case (voir `manga_service.rs`)
// ----------------------------------------------------------------------------

export const SCRIPT_STATUSES = ["todo", "progress", "review", "final"] as const;
export type ScriptStatus = (typeof SCRIPT_STATUSES)[number];

export const RHYTHMS = ["action", "reveal", "pause", "transition", "suspense"] as const;
export type Rhythm = (typeof RHYTHMS)[number];

export const PANEL_TEXT_KINDS = ["dialogue", "thought", "narration", "sfx", "sign"] as const;
export type PanelTextKind = (typeof PANEL_TEXT_KINDS)[number];

export const FRAMINGS = [
  "extremeWide",
  "wide",
  "full",
  "american",
  "medium",
  "closeUp",
  "extremeCloseUp",
  "insert",
  "overShoulder",
  "highAngle",
  "lowAngle",
  "pov",
] as const;
export type Framing = (typeof FRAMINGS)[number];

export interface PanelCharacter {
  characterId: string;
  /** État utile à la continuité : blessure, objet, tenue, information connue. */
  state: string;
}

export interface PanelText {
  id: string;
  kind: PanelTextKind;
  /** Locuteur (dialogue, pensée). */
  characterId: string | null;
  content: string;
}

export interface Panel {
  id: string;
  pageId: string;
  position: number;
  action: string;
  framing: Framing | "";
  setting: string;
  artistNotes: string;
  rhythm: Rhythm | null;
  locationId: string | null;
  moment: string;
  continuity: string;
  characters: PanelCharacter[];
  texts: PanelText[];
  createdAt: string;
  updatedAt: string;
}

export interface PageScript {
  page: StructureNode;
  panels: Panel[];
}

/** Scénario d'une page envoyé à l'enregistrement (`id` absent : nouveau). */
export interface PageScriptInput {
  rhythm: Rhythm | null;
  pageTurn: boolean;
  pageLabel: string;
  panels: Array<
    Omit<Panel, "id" | "pageId" | "position" | "texts" | "createdAt" | "updatedAt"> & {
      id?: string;
      texts: Array<Omit<PanelText, "id"> & { id?: string }>;
    }
  >;
}

export interface MangaSettings {
  panelWordsMax: number | null;
  pageWordsMax: number | null;
  /** Webtoon : longueur visée d'un épisode, en cases (`null` : aucun objectif). */
  episodePanelsTarget: number | null;
}

/**
 * Étapes de fabrication d'une page, dans l'ordre (voir
 * `manga_production_service.rs`). La valeur est la dernière étape terminée.
 */
export type ProductionStage = "storyboard" | "pencils" | "inks" | "tones" | "lettering" | "done";

/** Sorte de page hors récit d'un tome. */
export type ExtraPageKind = "cover" | "title" | "toc" | "credits" | "cast" | "foreword" | "bonus" | "afterword" | "preview" | "blank" | "backCover" | "other";

/** Avant (`front`) ou après (`back`) le récit. */
export type ExtraPagePlacement = "front" | "back";

/** Page d'un tome qui n'est pas l'histoire (couverture, page de titre, bonus…). */
export interface MangaExtraPage {
  id: string;
  /** Tome ; `null` si le projet n'a pas de tomes. */
  volumeId: string | null;
  placement: ExtraPagePlacement;
  position: number;
  kind: ExtraPageKind;
  title: string;
  notes: string;
  productionStage: ProductionStage | null;
  /** Vrai : la page a un dessin (lu à part, voir `getMangaExtraArt`). */
  hasArt: boolean;
  /** Date du dernier changement du dessin (rafraîchit la vignette). */
  artUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtraPageInput {
  volumeId: string | null;
  placement: ExtraPagePlacement;
  kind: ExtraPageKind;
  title: string;
  notes: string;
}

export interface ExtraPageUpdate {
  kind: ExtraPageKind;
  title: string;
  notes: string;
}

export interface MangaChapterFields {
  narrativeGoal: string;
  pageGoal: number | null;
  scriptStatus: ScriptStatus | null;
}

// ----------------------------------------------------------------------------
// Roman (outils du romancier)
// ----------------------------------------------------------------------------

/** États de rédaction d'un chapitre, dans l'ordre du travail. */
export type WritingStatus = "todo" | "draft" | "revision" | "proofread" | "corrected";
export const WRITING_STATUSES: WritingStatus[] = ["todo", "draft", "revision", "proofread", "corrected"];

export type NarrativePerson = "first" | "second" | "third";
export const NARRATIVE_PERSONS: NarrativePerson[] = ["first", "second", "third"];

export type NarrativeTense = "present" | "past" | "future";
export const NARRATIVE_TENSES: NarrativeTense[] = ["present", "past", "future"];

/** Réglages du romancier pour un élément (tous envoyés à chaque fois). */
export interface NovelFields {
  wordGoal: number | null;
  writingStatus: WritingStatus | null;
  narrativePerson: NarrativePerson | null;
  narrativeTense: NarrativeTense | null;
}

/** Dossier de présentation éditoriale (indépendant du synopsis). */
/** Mots écrits un jour donné (texte des scènes, solde net). */
export interface WritingDay {
  day: string;
  words: number;
}

/** Écriture au jour le jour (roman). */
export interface WritingStats {
  /** Jour local (« 2026-10-18 »). */
  today: string;
  wordsToday: number;
  dailyGoal: number | null;
  /** Jours d'affilée où l'objectif a été atteint. */
  streak: number;
  bestStreak: number;
  /** 30 derniers jours, le plus ancien d'abord. */
  days: WritingDay[];
}

/** Recherche dans le texte des scènes. */
export interface FindOptions {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface FindMatch {
  nodeId: string;
  /** Numéro de l'occurrence dans l'élément (ordre du texte). */
  index: number;
  before: string;
  text: string;
  after: string;
}

export interface FindResult {
  matches: FindMatch[];
  nodes: Array<{ id: string; fingerprint: string; count: number }>;
  total: number;
  truncated: boolean;
}

export interface ReplaceTarget {
  nodeId: string;
  fingerprint: string;
  indices: number[];
}

export interface ReplaceResult {
  replaced: number;
  /** Éléments modifiés et leur texte d'avant (pour annuler). */
  nodes: Array<{ node: StructureNode; before: string; fingerprint: string }>;
}

/** Annulation d'un remplacement. */
export interface UndoReplaceResult {
  restored: StructureNode[];
  /** Éléments modifiés ou supprimés depuis : laissés tels quels. */
  kept: string[];
}

/** Élément du plan d'un manuscrit importé. */
export interface ImportNode {
  level: number;
  title: string;
  numbered: boolean;
  /** Texte (HTML), souvent vide pour une partie ou un chapitre. */
  content: string;
  children: ImportNode[];
}

export interface ImportResult {
  roots: string[];
  nodes: number;
  words: number;
}

export interface Editorial {
  pitch: string;
  summaryShort: string;
  /** Texte libre ; une ligne vide sépare deux paragraphes. */
  summaryLong: string;
  updatedAt: string;
}

/** Rôle d'un personnage dans un élément du découpage. */
export type NodeCharacterRole = "present" | "pov" | "mentioned";

/** Rôle d'un lieu dans un élément du découpage. */
export type NodeLocationRole = "setting" | "mentioned";

/** Personnage lié à un élément du découpage. */
export interface NodeCharacterLink {
  nodeId: string;
  characterId: string;
  role: NodeCharacterRole;
  /** État du personnage dans l'élément (continuité) ; vide : rien à noter. */
  state: string;
  createdAt: string; // RFC 3339, UTC
}

/** Lieu lié à un élément du découpage. */
export interface NodeLocationLink {
  nodeId: string;
  locationId: string;
  role: NodeLocationRole;
  createdAt: string; // RFC 3339, UTC
}

/** Personnages et lieux liés aux éléments du découpage. */
/** Rôle d'une fiche du monde (objet, faune et flore…) dans un élément du découpage. */
export type NodeEntryRole = "central" | "present" | "mentioned";

/** Fiche du monde liée à un élément du découpage. */
export interface NodeEntryLink {
  nodeId: string;
  kind: WorldModule;
  entryId: string;
  role: NodeEntryRole;
  createdAt: string; // RFC 3339, UTC
}

export interface StructureLinks {
  characters: NodeCharacterLink[];
  locations: NodeLocationLink[];
  /** Fiches du monde ; un lien vers une fiche supprimée peut y rester (à ignorer). */
  entries: NodeEntryLink[];
}

/** Découpage complet d'un projet. */
export interface Structure {
  template: StructureTemplateId;
  /** Faux : le modèle suit le type du projet. */
  templateChosen: boolean;
  /** Niveaux, du plus large au plus fin (1 à 5). */
  levels: StructureLevel[];
  /** Vrai si les niveaux ont été personnalisés. */
  levelsCustom: boolean;
  /**
   * Vrai : les numéros suivent l'ordre du plan (ils changent à chaque ajout,
   * déplacement ou suppression). Faux (par défaut) : chaque élément garde
   * son numéro ; « Renuméroter » les remet dans l'ordre.
   */
  autoNumbering: boolean;
  /** Objectif de mots du manuscrit (roman) ; `null` : aucun. */
  manuscriptGoal: number | null;
  /** Tous les éléments, triés par parent puis par position. */
  nodes: StructureNode[];
}

// ----------------------------------------------------------------------------
// Personnages
// ----------------------------------------------------------------------------

/**
 * Niveau de détail des fiches de personnage, réglé pour tout le projet.
 * Les niveaux sont cumulatifs : chacun ajoute des champs au précédent
 * (voir `lib/characters.ts`).
 */
export type CharacterDetailLevel = "basic" | "intermediate" | "advanced";

/** Listes personnalisables d'un projet (valeurs de rôle, statut…). */
export type CharacterListKey = "gender" | "status" | "role" | "build";

/** Personnage (correspond à `Character` en Rust ; les images sont à part). */
export interface Character {
  id: string;
  firstName: string;
  lastName: string;
  /** Valeur de la liste « rôle » (code par défaut ou valeur personnalisée). */
  role: string;
  /** Valeur de la liste « statut ». */
  status: string;
  /** Champs remplis de la fiche, par clé (voir `characterFields.json`). */
  fields: Record<string, string>;
  /** Champs illisibles (données abîmées) : `fields` est vide, et le moteur refuse de les remplacer. */
  damaged?: boolean;
  /** Date de l'image principale ; `null` : pas d'image (initiales). */
  portraitUpdatedAt: string | null;
  /** Nombre d'images de la galerie de références. */
  galleryCount: number;
  createdAt: string; // RFC 3339, UTC
  updatedAt: string; // RFC 3339, UTC
}

/** Contenu d'une fiche, envoyé pour créer ou modifier un personnage. */
export interface CharacterInput {
  firstName: string;
  lastName: string;
  role: string;
  status: string;
  fields: Record<string, string>;
}

/** Réglages des personnages d'un projet. */
/** Réglage gardé en JSON, que le moteur peut signaler illisible. */
export type DamagedSetting = "lists" | "customTypes";

export interface CharacterSettings {
  /** Niveau de détail de toutes les fiches ; `null` : pas encore choisi. */
  detailLevel: CharacterDetailLevel | null;
  /** Listes personnalisées ; une liste absente : valeurs par défaut. */
  lists: Partial<Record<CharacterListKey, string[]>>;
  /** Carte « Pouvoirs » affichée sur les fiches (désactivée par défaut). */
  powersEnabled: boolean;
  /** Réglages illisibles (données abîmées) : affichés vides, jamais remplacés. */
  damaged?: DamagedSetting[];
}

/** Image de la galerie, sans son contenu. */
export interface GalleryImage {
  id: string;
  createdAt: string;
}

/** Image d'un personnage, encodée en base64. */
export interface CharacterPortrait {
  mime: string;
  data: string;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// Lieux
// ----------------------------------------------------------------------------

/** Lieu (correspond à `Location` en Rust ; les images sont à part). */
export interface Location {
  id: string;
  name: string;
  /** Type par défaut (`city`, `forest`…) ou ajouté par l'auteur (`custom-…`). */
  type: string;
  /** Lieu qui contient celui-ci ; `null` : tout en haut. */
  parentId: string | null;
  /** Valeur de la liste « statut » (code par défaut ou valeur personnalisée). */
  status: string;
  /** Champs remplis de la fiche, par clé (voir `locationCatalog.json`). */
  fields: Record<string, string>;
  /** Champs illisibles (données abîmées) : `fields` est vide, et le moteur refuse de les remplacer. */
  damaged?: boolean;
  /** Date de l'image principale ; `null` : pas d'image. */
  portraitUpdatedAt: string | null;
  galleryCount: number;
  createdAt: string; // RFC 3339, UTC
  updatedAt: string; // RFC 3339, UTC
}

/** Contenu d'une fiche, envoyé pour créer ou modifier un lieu. */
export interface LocationInput {
  name: string;
  type: string;
  parentId: string | null;
  status: string;
  fields: Record<string, string>;
}

/** Type de lieu ajouté par l'auteur. */
export interface CustomLocationType {
  id: string;
  name: string;
  category: string;
}

/** Réglages des lieux du projet. */
export interface LocationSettings {
  /** Niveau de détail des fiches (`null` : pas encore choisi). */
  detailLevel: CharacterDetailLevel | null;
  customTypes: CustomLocationType[];
  /** Listes personnalisées (absente : valeurs par défaut). */
  lists: Partial<Record<"status", string[]>>;
  /** Réglages illisibles (données abîmées) : affichés vides, jamais remplacés. */
  damaged?: DamagedSetting[];
}

/** Lien entre un personnage et un lieu (visible sur les deux fiches). */
export interface CharacterLocation {
  id: string;
  characterId: string;
  locationId: string;
  /** Nature du lien : `born`, `lives`, `rules`… (voir `lib/placeLinks.ts`). */
  type: string;
  label: string;
  description: string;
  /** Élément du plan où le lien commence / finit (`null` : début / fin). */
  sinceNode: string | null;
  untilNode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterLocationInput {
  characterId: string;
  locationId: string;
  type: string;
  label: string;
  description: string;
  sinceNode: string | null;
  untilNode: string | null;
}

/** Image de la galerie de l'univers d'un projet, sans son contenu. */
export interface ProjectImage {
  id: string;
  /** Nom de l'image. */
  caption: string | null;
  /** Description libre. */
  description: string | null;
  /** Dossier où l'image est rangée (`null` : à la racine de la galerie). */
  folderId: string | null;
  createdAt: string;
}

/** Dossier (ou sous-dossier) de la galerie du projet. Même forme que les dossiers de notes. */
export interface GalleryFolder {
  id: string;
  parentId: string | null;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** Image de la galerie d'un lieu, sans son contenu. */
export interface LocationImage {
  id: string;
  caption: string | null;
  createdAt: string;
}

// ----------------------------------------------------------------------------
// Objets, faune et flore, factions (voir `world_service.rs`, `lib/world.ts`)
// ----------------------------------------------------------------------------

/**
 * Module : objets (`item`), faune et flore (`species`), factions
 * (`faction`), peuples, cultures et religions (`people`) ou systèmes de
 * magie et de pouvoirs (`magic`).
 */
export type WorldModule = "item" | "species" | "faction" | "people" | "magic";

/** Faune et flore : une espèce entière, ou un animal / une plante précis. */
export type SpeciesNature = "species" | "individual";

/** Objet ou espèce (correspond à `WorldEntry` en Rust ; les images sont à part). */
export interface WorldEntry {
  id: string;
  name: string;
  /** Type par défaut (`sword`, `car`, `mammal`…) ou ajouté par l'auteur (`custom-…`). */
  type: string;
  /** Faune et flore seulement ; `null` pour un objet. */
  nature: SpeciesNature | null;
  /** Objet qui le contient ; espèce d'un animal précis ; faction dont elle est une branche. `null` : tout en haut. */
  parentId: string | null;
  /** Faune et flore : fiche de personnage de cet animal (`null` : aucune). */
  characterId: string | null;
  status: string;
  fields: Record<string, string>;
  /** Champs illisibles (données abîmées) : `fields` est vide, et le moteur refuse de les remplacer. */
  damaged?: boolean;
  portraitUpdatedAt: string | null;
  galleryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorldEntryInput {
  name: string;
  type: string;
  nature: SpeciesNature | null;
  parentId: string | null;
  status: string;
  fields: Record<string, string>;
}

/** Réglages d'un module pour le projet. */
export interface WorldSettings {
  /** Module affiché dans la barre de gauche (désactivé par défaut). */
  enabled: boolean;
  /** Catégories choisies par l'auteur (ordre du catalogue). */
  categories: string[];
  detailLevel: CharacterDetailLevel | null;
  customTypes: CustomLocationType[];
  lists: Partial<Record<"status", string[]>>;
  /** Réglages illisibles (données abîmées) : affichés vides, jamais remplacés. */
  damaged?: DamagedSetting[];
}

/** Image de la galerie d'un objet ou d'une espèce, sans son contenu. */
export interface WorldImage {
  id: string;
  caption: string | null;
  createdAt: string;
}

/** Sorte d'élément reliée par un lien du monde. */
export type WorldLinkKind = "character" | "location" | "item" | "species" | "faction" | "people" | "magic";

/** Lien entre deux éléments, dont au moins un objet ou une espèce. */
export interface WorldLink {
  id: string;
  sourceKind: WorldLinkKind;
  sourceId: string;
  targetKind: WorldLinkKind;
  targetId: string;
  /** `owns`, `livesIn`… (voir `worldLinkCatalog.json`). */
  type: string;
  label: string;
  description: string;
  sinceNode: string | null;
  untilNode: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WorldLinkInput = Omit<WorldLink, "id" | "createdAt" | "updatedAt">;

// ----------------------------------------------------------------------------
// Relations entre personnages
// ----------------------------------------------------------------------------

/** Type de relation (couleur et nom dans `lib/relations.ts`). */
export type RelationType =
  "family" | "love" | "friendship" | "alliance" | "professional" | "mentor" | "political" | "rivalry" | "enmity" | "betrayal" | "secret" | "other";

export type RelationSentiment = "positive" | "neutral" | "negative";

/** Relation entre deux personnages (correspond à `Relation` en Rust). */
export interface Relation {
  id: string;
  sourceId: string;
  targetId: string;
  type: RelationType;
  /** Nom libre (« Frère aîné »…), éventuellement vide. */
  label: string;
  description: string;
  /** Vrai : à sens unique (de `sourceId` vers `targetId`). */
  directed: boolean;
  /** 1 (faible) à 5 (très forte). */
  intensity: number;
  sentiment: RelationSentiment;
  /** Élément du découpage où la relation commence (`null` : dès le début). */
  sinceNode: string | null;
  /** Élément du découpage où elle finit (`null` : jusqu'à la fin). */
  untilNode: string | null;
  /**
   * Relation « family » : lien précis pour l'arbre généalogique
   * (`parent` : la source est le parent de la cible). `null` : non précisé.
   */
  familyLink: FamilyLink | null;
  createdAt: string;
  updatedAt: string;
}

/** Lien familial précis (voir `relation_service::FAMILY_LINKS`). */
export type FamilyLink = "parent" | "partner" | "sibling" | "grandparent" | "auntUncle" | "cousin";

export type RelationInput = Omit<Relation, "id" | "createdAt" | "updatedAt">;

/** Position d'un personnage dans la disposition libre du graphe. */
export interface GraphPosition {
  characterId: string;
  x: number;
  y: number;
}

// ----------------------------------------------------------------------------
// Packages (§20) — pour l'instant, uniquement les thèmes
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// Informations sur l'application
// ----------------------------------------------------------------------------

export interface AppInfo {
  name: string;
  version: string;
  offline: boolean;
}

/**
 * Pourquoi les données de cet ordinateur sont verrouillées : clé
 * d'appareil absente, illisible (autre compte Windows) ou qui ne
 * correspond pas à la base de l'application.
 */
export type DeviceLockIssue = "missing" | "unreadable" | "wrongKey";

/** Ce qui est arrivé à la base de l'application, au démarrage. */
export type DataLossKind = "missing" | "damaged";

/** État de la clé d'appareil au démarrage (`device_status`). */
export interface DeviceStatus {
  locked: boolean;
  issue: DeviceLockIssue | null;
  /** Base de l'application (`app.db`) disparue ou abîmée. */
  loss: DataLossKind | null;
}

/**
 * Rapport de diagnostic (correspond à `Diagnostics` en Rust).
 * Réservé au rôle développeur.
 */
export interface Diagnostics {
  appVersion: string;
  os: string;
  arch: string;
  generatedAt: string; // RFC 3339, UTC
  database: {
    sqliteVersion: string;
    sizeBytes: number;
    /** "ok" si la base est saine, sinon le message de SQLite. */
    integrity: string;
    foreignKeyViolations: number;
    appliedMigrations: number;
  };
  counts: {
    users: number;
    developers: number;
    activeSessions: number;
    projects: number;
  };
}

// ----------------------------------------------------------------------------
// Gestion des erreurs
// ----------------------------------------------------------------------------

/**
 * Codes d'erreur renvoyés par Rust (voir `error.rs`, enum `ErrorCode`).
 * Toute valeur hors de cette liste doit être traitée comme `INTERNAL`.
 */
export type ErrorCode = "INTERNAL" | "VALIDATION" | "NOT_FOUND" | "UNAUTHORIZED" | "FORBIDDEN" | "CONFLICT" | "DATABASE" | "IO";

/** Forme exacte de l'erreur renvoyée par Rust (voir `error.rs`). */
export interface ApiErrorPayload {
  code: ErrorCode;
  /** Message français, toujours présent (secours et journal). */
  message: string;
  /** Clé de traduction (`errors.json`), quand Rust en fournit une. */
  key?: string;
  /** Valeurs à insérer dans le message traduit. */
  params?: Record<string, string | number>;
}

// ----------------------------------------------------------------------------
// Notes (voir `note_service.rs`)
// ----------------------------------------------------------------------------

/** Dossier de notes ; `parentId` nul : à la racine. */
export interface NoteFolder {
  id: string;
  parentId: string | null;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  /** Dossier des notes système (créé par GANIS, ne se modifie pas). */
  system?: boolean;
}

/** Option « notes système » du projet. */
export interface SystemNotesSettings {
  enabled: boolean;
  language: string;
}

/** Note sans son contenu (listes, panneau latéral). */
export interface NoteSummary {
  id: string;
  folderId: string | null;
  title: string;
  /** Début du texte, pour les listes. */
  excerpt: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  /** Note système : reprend le texte d'une fiche (titres fixes). */
  system?: boolean;
}

/** Note complète : `content` est le document de l'éditeur, en JSON (vide : note neuve). */
export interface Note extends NoteSummary {
  content: string;
}

/** Champs modifiés d'une note (les autres restent inchangés). */
export interface NoteUpdate {
  title?: string;
  content?: string;
  excerpt?: string;
  pinned?: boolean;
}

export type StickyColor = "yellow" | "pink" | "green" | "blue" | "purple" | "orange";

/** Post-it du mur. */
export interface StickyNote {
  id: string;
  text: string;
  color: StickyColor;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Ordre d'empilement : le plus grand est au premier plan. */
  z: number;
  createdAt: string;
  updatedAt: string;
}

export type StickyUpdate = Partial<Pick<StickyNote, "text" | "color" | "x" | "y" | "width" | "height" | "z">>;

// ----------------------------------------------------------------------------
// Corbeille (voir `trash_service.rs`)
// ----------------------------------------------------------------------------

export type TrashKind =
  | "character"
  | "location"
  | "structureNode"
  | "document"
  | "note"
  | "noteFolder"
  | "sticky"
  | "relation"
  | "placeLink"
  | "mangaPanel"
  | "mangaPanelText"
  | "item"
  | "species"
  | "faction"
  | "people"
  | "magic"
  | "worldLink"
  | "glossaryTerm"
  | "mangaExtraPage"
  | "board";

export interface TrashItem {
  id: string;
  kind: TrashKind;
  /** Identifiant de l'élément supprimé. */
  itemId: string;
  label: string;
  deletedAt: string;
}

// ----------------------------------------------------------------------------
// Historique, versions et recherche (voir `history_service.rs`, `search_service.rs`)
// ----------------------------------------------------------------------------

export type ActivityAction = "created" | "updated" | "deleted" | "restored" | "versionRestored" | "moved";

/** Type d'élément du journal (ceux de la corbeille, plus le synopsis). */
export type HistoryKind = TrashKind | "synopsis" | "plot" | "editorial";

export interface Activity {
  id: string;
  at: string;
  action: ActivityAction;
  kind: HistoryKind;
  itemId: string;
  label: string;
  /** Suppression : identifiant de l'entrée de la corbeille. */
  detail: string;
}

/** Éléments qui ont des versions. */
export type VersionKind =
  "character" | "location" | "item" | "species" | "faction" | "people" | "magic" | "structureNode" | "note" | "synopsis" | "plot" | "editorial";

export interface Version {
  id: string;
  /** Vide : version automatique. */
  name: string;
  createdAt: string;
  /** Colonnes de l'élément (`fields`, `content`… en texte JSON). */
  data: Record<string, string | number | null>;
}

export interface VersionList {
  current: Record<string, string | number | null>;
  versions: Version[];
}

/** Calendrier de travail (tableau de bord). */
export interface WorkCalendar {
  year: number;
  firstYear: number | null;
  days: Array<{
    day: string;
    actions: number;
    minutes: number;
    projects: Array<{ projectId: string; actions: number; minutes: number }>;
  }>;
}

/** `document` : l'identifiant est celui de l'élément du découpage qui le contient. */
export type SearchKind =
  | "character"
  | "location"
  | "item"
  | "species"
  | "faction"
  | "people"
  | "magic"
  | "structureNode"
  | "document"
  | "plotEvent"
  | "note"
  | "noteFolder"
  | "sticky"
  | "glossaryTerm";

export interface SearchHit {
  kind: SearchKind;
  id: string;
  title: string;
  snippet: string;
  inTitle: boolean;
}

// ----------------------------------------------------------------------------
// Libellés pour l'interface
// ----------------------------------------------------------------------------

/**
 * Types de projet en cases (manga / BD et webtoon) : ils partagent le module
 * Scénario (cases, chemin de fer, fabrication, continuité).
 */
export function usesMangaTools(type: string | null | undefined): boolean {
  return type === "manga" || type === "webtoon";
}

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  manga: "Manga",
  webtoon: "Webtoon",
  novel: "Roman",
  film: "Film",
  series: "Série",
  custom: "Personnalisé",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  preparing: "En préparation",
  in_progress: "En cours",
  paused: "En pause",
  done: "Terminé",
};

// ----------------------------------------------------------------------------
// Documents rangés dans le découpage (voir `document_service.rs`)
// ----------------------------------------------------------------------------

export interface StructureDocument {
  id: string;
  nodeId: string;
  /** Nom du fichier, avec son extension. */
  name: string;
  mime: string;
  /** Taille en octets. */
  size: number;
  note: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  /** Nombre de versions précédentes. */
  versions: number;
}

export interface DocumentVersion {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: string;
}

/** Document ouvert dans une autre application. */
export interface ExternalStatus {
  open: boolean;
  changed: boolean;
  path: string;
}

/** Modification faite dans une autre application et pas encore reprise. */
export interface PendingExternalDocument {
  projectId: string;
  documentId: string;
  fileName: string;
}

export interface ExternalSync {
  status: ExternalStatus;
  /** Document mis à jour : ses modifications viennent d'être reprises. */
  document: StructureDocument | null;
}

// ----------------------------------------------------------------------------
// Glossaire (voir `glossary_service.rs`)
// ----------------------------------------------------------------------------

/** Modules dont les fiches ont les sections « Récit » et « Trame ». */
export type SheetModule = "character" | "location" | WorldModule;

/** Sections « Récit » et « Trame » visibles sur les fiches d'un module (réglage du projet). */
export interface SheetDisplay {
  module: SheetModule;
  showStory: boolean;
  showPlot: boolean;
  /** Panneau du milieu en arborescence (par défaut) ou en simple liste (lieux, objets…). */
  panelTree: boolean;
}

/** Sortes de fiches qu'un terme du glossaire peut citer. */
export type GlossaryLinkKind = "character" | "location" | WorldModule;

export interface GlossaryLink {
  kind: GlossaryLinkKind;
  id: string;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  definition: string;
  /** Catégorie libre ; vide si aucune. */
  category: string;
  links: GlossaryLink[];
  /** Partie illisible (données abîmées) : affichée vide, jamais remplacée. */
  damaged?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GlossaryInput {
  term: string;
  definition: string;
  category: string;
  links: GlossaryLink[];
}
