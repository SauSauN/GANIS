/*
 * Réglages de publication du projet : mise en page des exports du texte
 * (manuscrit du roman, lecture complète, dossier éditorial).
 *
 * Un seul jeu de réglages par projet, partagé par tous ces exports : on ne
 * règle pas la mise en page écran par écran. Le scénario (film, série,
 * manga) garde son format standard et n'est pas concerné.
 *
 * Enregistré en un document JSON (`publishing_settings`, voir
 * `commands/publishing.rs`) ; Rust vérifie seulement que c'est un objet.
 */

/** Police du texte. */
export type ExportFont = "times" | "sans" | "courier";
/** Séparateur entre deux scènes. */
export type SceneBreakStyle = "stars" | "hash" | "blank";
export type ExportFontSize = 11 | 12;
export type ExportLineSpacing = 1 | 1.5 | 2;

export interface ExportLayout {
  font: ExportFont;
  fontSize: ExportFontSize;
  lineSpacing: ExportLineSpacing;
  /** Paragraphes justifiés (sinon alignés à gauche). */
  justify: boolean;
  /** Retrait de première ligne des paragraphes. */
  indent: boolean;
  /** Chaque chapitre (titre de premier niveau du texte) sur une nouvelle page. */
  chapterNewPage: boolean;
  sceneBreak: SceneBreakStyle;
  /** Page de titre séparée (titre, auteur, nombre de mots). */
  titlePage: boolean;
  /** En-tête sur chaque page : auteur / titre / numéro de page. */
  runningHeader: boolean;
}

export interface PublishingSettings {
  export: ExportLayout;
}

export const EXPORT_FONTS: ExportFont[] = ["times", "sans", "courier"];
export const EXPORT_FONT_SIZES: ExportFontSize[] = [11, 12];
export const EXPORT_LINE_SPACINGS: ExportLineSpacing[] = [1, 1.5, 2];
export const SCENE_BREAK_STYLES: SceneBreakStyle[] = ["stars", "hash", "blank"];

/** Mise en page « livre » : celle des exports avant ces réglages. */
export const BOOK_LAYOUT: ExportLayout = {
  font: "times",
  fontSize: 12,
  lineSpacing: 1.5,
  justify: true,
  indent: true,
  chapterNewPage: true,
  sceneBreak: "stars",
  titlePage: true,
  runningHeader: false,
};

/**
 * « Manuscrit pour éditeur » : présentation habituelle d'un envoi à un
 * éditeur ou un agent (Times 12, double interligne, aligné à gauche, en-tête
 * auteur / titre / page, scènes séparées par #).
 */
export const SUBMISSION_LAYOUT: ExportLayout = {
  font: "times",
  fontSize: 12,
  lineSpacing: 2,
  justify: false,
  indent: true,
  chapterNewPage: true,
  sceneBreak: "hash",
  titlePage: true,
  runningHeader: true,
};

export type ExportPreset = "book" | "submission";
export const EXPORT_PRESETS: Record<ExportPreset, ExportLayout> = { book: BOOK_LAYOUT, submission: SUBMISSION_LAYOUT };

export const DEFAULT_PUBLISHING: PublishingSettings = { export: BOOK_LAYOUT };

/** Préréglage qui correspond exactement à la mise en page (`null` : personnalisée). */
export function presetOf(layout: ExportLayout): ExportPreset | null {
  for (const [id, preset] of Object.entries(EXPORT_PRESETS) as [ExportPreset, ExportLayout][]) {
    if ((Object.keys(preset) as (keyof ExportLayout)[]).every((key) => preset[key] === layout[key])) return id;
  }
  return null;
}

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Réglages lus (document JSON enregistré, éventuellement vide ou ancien) : valeurs sûres. */
export function normalizePublishingSettings(raw: unknown): PublishingSettings {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const layout = typeof source.export === "object" && source.export !== null ? (source.export as Record<string, unknown>) : {};
  const d = BOOK_LAYOUT;
  return {
    export: {
      font: pick(layout.font, EXPORT_FONTS, d.font),
      fontSize: pick(layout.fontSize, EXPORT_FONT_SIZES, d.fontSize),
      lineSpacing: pick(layout.lineSpacing, EXPORT_LINE_SPACINGS, d.lineSpacing),
      justify: bool(layout.justify, d.justify),
      indent: bool(layout.indent, d.indent),
      chapterNewPage: bool(layout.chapterNewPage, d.chapterNewPage),
      sceneBreak: pick(layout.sceneBreak, SCENE_BREAK_STYLES, d.sceneBreak),
      titlePage: bool(layout.titlePage, d.titlePage),
      runningHeader: bool(layout.runningHeader, d.runningHeader),
    },
  };
}

/** Document JSON enregistré → réglages (un document illisible donne les valeurs par défaut). */
export function parsePublishingSettings(data: string): PublishingSettings {
  if (!data.trim()) return DEFAULT_PUBLISHING;
  try {
    return normalizePublishingSettings(JSON.parse(data));
  } catch {
    return DEFAULT_PUBLISHING;
  }
}

/** Texte du séparateur de scène (vide : une ligne blanche). */
export function sceneBreakText(style: SceneBreakStyle): string {
  return style === "hash" ? "#" : style === "blank" ? "" : "*   *   *";
}
