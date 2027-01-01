import { useSyncExternalStore } from "react";
import { readStored, writeStored, removeStored } from "@/lib/storage";

/**
 * Préférences d'affichage de l'interface.
 *
 * Elles sont propres à l'appareil et distinctes des données narratives :
 * les modifier n'altère jamais le contenu d'un projet.
 */

function subscribeTo(event: string) {
  return (onChange: () => void) => {
    window.addEventListener(event, onChange);

    return () => window.removeEventListener(event, onChange);
  };
}

// ----------------------------------------------------------------------------
// Taille du texte
// ----------------------------------------------------------------------------

export type TextSize = "small" | "normal" | "large";

export const TEXT_SIZES: TextSize[] = ["small", "normal", "large"];

/** Taille de base de l'interface, en pixels (toute l'interface est en rem). */
export const TEXT_SIZE_PX: Record<TextSize, number> = {
  small: 14,
  normal: 16,
  large: 18,
};

const TEXT_SIZE_KEY = "ganis-text-size";
const TEXT_SIZE_EVENT = "ganis:text-size-change";

export function getTextSize(): TextSize {
  try {
    const saved = readStored(TEXT_SIZE_KEY);

    if (saved === "small" || saved === "normal" || saved === "large") {
      return saved;
    }
  } catch {
    /* stockage indisponible : taille par défaut */
  }

  return "normal";
}

function paintTextSize(size: TextSize) {
  const root = document.documentElement;

  if (size === "normal") {
    root.style.removeProperty("font-size");
  } else {
    root.style.fontSize = `${TEXT_SIZE_PX[size]}px`;
  }
}

/** Applique la taille enregistrée au démarrage, avant le premier rendu. */
export function initTextSize() {
  paintTextSize(getTextSize());
}

/** Enregistre la taille du texte et l'applique immédiatement. */
export function setTextSize(size: TextSize) {
  try {
    writeStored(TEXT_SIZE_KEY, size);
  } catch {
    /* ignoré */
  }

  paintTextSize(size);
  window.dispatchEvent(new Event(TEXT_SIZE_EVENT));
}

/** Taille du texte courante, mise à jour dès qu'elle change. */
export function useTextSize(): TextSize {
  return useSyncExternalStore(subscribeTo(TEXT_SIZE_EVENT), getTextSize);
}

// ----------------------------------------------------------------------------
// Arrondi des coins (indépendant du thème de couleurs)
// ----------------------------------------------------------------------------

/**
 * Arrondi de l'interface : léger (par défaut de GANIS), prononcé, ou aucun.
 * Le thème de couleurs n'impose pas son arrondi : ce réglage s'applique
 * quel que soit le thème choisi.
 */
export type CornerStyle = "subtle" | "rounded" | "square";

/** Choix proposés, dans l'ordre d'affichage (le choix par défaut d'abord). */
export const CORNER_STYLES: CornerStyle[] = ["subtle", "rounded", "square"];

export const DEFAULT_CORNER_STYLE: CornerStyle = "subtle";

/** Valeur de `--radius` (rem) de chaque choix. */
const CORNER_RADIUS: Record<CornerStyle, number> = { subtle: 0.25, rounded: 0.625, square: 0 };

/** Anciens noms enregistrés (première version du réglage). */
const LEGACY_CORNER_STYLES: Record<string, CornerStyle> = { monochrome: "subtle", base: "rounded" };

/** Valeur de `--radius` (rem) pour un choix d'arrondi. */
export function cornerRadius(style: CornerStyle): number {
  return CORNER_RADIUS[style];
}

const CORNER_STYLE_KEY = "ganis-corner-style";
const CORNER_STYLE_EVENT = "ganis:corner-style-change";

export function getCornerStyle(): CornerStyle {
  try {
    const saved = readStored(CORNER_STYLE_KEY);

    if (CORNER_STYLES.includes(saved as CornerStyle)) {
      return saved as CornerStyle;
    }

    if (saved && saved in LEGACY_CORNER_STYLES) {
      return LEGACY_CORNER_STYLES[saved];
    }
  } catch {
    /* stockage indisponible : arrondi par défaut */
  }

  return DEFAULT_CORNER_STYLE;
}

/**
 * Applique l'arrondi en style de l'élément racine : il passe devant
 * `index.css` et la feuille de style du thème de couleurs.
 */
function paintCornerStyle(style: CornerStyle) {
  document.documentElement.style.setProperty("--radius", `${cornerRadius(style)}rem`);
}

/** Applique l'arrondi enregistré au démarrage, avant le premier rendu. */
export function initCornerStyle() {
  paintCornerStyle(getCornerStyle());
}

/** Enregistre l'arrondi et l'applique immédiatement. */
export function setCornerStyle(style: CornerStyle) {
  try {
    writeStored(CORNER_STYLE_KEY, style);
  } catch {
    /* ignoré */
  }

  paintCornerStyle(style);
  window.dispatchEvent(new Event(CORNER_STYLE_EVENT));
}

/** Arrondi courant, mis à jour dès qu'il change. */
export function useCornerStyle(): CornerStyle {
  return useSyncExternalStore(subscribeTo(CORNER_STYLE_EVENT), getCornerStyle);
}

// ----------------------------------------------------------------------------
// Tableau de bord : liste « Tous les projets » dépliée ou repliée
// ----------------------------------------------------------------------------

const DASHBOARD_LIST_KEY = "ganis-dashboard-list-open";

/**
 * Dernier choix de la personne pour la liste « Tous les projets » :
 * vrai (dépliée), faux (repliée) ou `null` tant qu'elle n'a rien choisi.
 */
export function getDashboardListOpen(): boolean | null {
  try {
    const saved = readStored(DASHBOARD_LIST_KEY);
    return saved === "true" ? true : saved === "false" ? false : null;
  } catch {
    return null;
  }
}

/** Retient le choix de la personne (clic sur le titre de la liste). */
export function setDashboardListOpen(open: boolean) {
  try {
    writeStored(DASHBOARD_LIST_KEY, String(open));
  } catch {
    /* ignoré */
  }
}

// ----------------------------------------------------------------------------
// Barre latérale de l'espace de travail (icônes seules ou icônes + noms)
// ----------------------------------------------------------------------------

const RAIL_KEY = "ganis-rail-expanded";
const RAIL_EVENT = "ganis:rail-change";

/** Vrai si la barre de gauche affiche les noms (valeur par défaut). */
export function getRailExpanded(): boolean {
  try {
    return readStored(RAIL_KEY) !== "false";
  } catch {
    return true;
  }
}

/** Enregistre l'état de la barre de gauche. */
export function setRailExpanded(expanded: boolean) {
  try {
    writeStored(RAIL_KEY, String(expanded));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(RAIL_EVENT));
}

/** État de la barre de gauche, mis à jour dès qu'il change. */
export function useRailExpanded(): boolean {
  return useSyncExternalStore(subscribeTo(RAIL_EVENT), getRailExpanded);
}

// ----------------------------------------------------------------------------
// Largeur du panneau du milieu de l'espace de travail
// ----------------------------------------------------------------------------

/** Largeur minimale (px) du panneau ouvert. */
export const PANEL_MIN_WIDTH = 200;

/** Largeur maximale (px) du panneau. */
export const PANEL_MAX_WIDTH = 480;

/** Largeur par défaut (px), rétablie par un double-clic sur le bord. */
export const PANEL_DEFAULT_WIDTH = 256;

/**
 * Tiré en dessous de cette largeur (px), le panneau se replie, puis se
 * ferme au relâchement du bouton.
 */
export const PANEL_CLOSE_THRESHOLD = 120;

const PANEL_WIDTH_KEY = "ganis-panel-width";
const PANEL_WIDTH_EVENT = "ganis:panel-width-change";

/** Ramène une largeur dans les bornes autorisées. */
export function clampPanelWidth(width: number): number {
  return Math.round(Math.min(Math.max(width, PANEL_MIN_WIDTH), PANEL_MAX_WIDTH));
}

/** Largeur enregistrée du panneau du milieu. */
export function getPanelWidth(): number {
  try {
    const saved = readStored(PANEL_WIDTH_KEY);

    if (saved !== null) {
      const width = Number(saved);

      if (Number.isFinite(width)) {
        return clampPanelWidth(width);
      }
    }
  } catch {
    /* stockage indisponible : largeur par défaut */
  }

  return PANEL_DEFAULT_WIDTH;
}

/** Enregistre la largeur du panneau du milieu. */
export function setPanelWidth(width: number) {
  try {
    writeStored(PANEL_WIDTH_KEY, String(clampPanelWidth(width)));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(PANEL_WIDTH_EVENT));
}

/** Largeur du panneau du milieu, mise à jour dès qu'elle change. */
export function usePanelWidth(): number {
  return useSyncExternalStore(subscribeTo(PANEL_WIDTH_EVENT), getPanelWidth);
}

// ----------------------------------------------------------------------------
// Enregistrement automatique
// ----------------------------------------------------------------------------

/** Délais proposés (secondes) entre la dernière modification et l'enregistrement. */
export const AUTO_SAVE_DELAYS = [1, 3, 10, 30] as const;

export type AutoSaveDelay = (typeof AUTO_SAVE_DELAYS)[number];

export interface AutoSaveSettings {
  /**
   * Activé par défaut : un plantage ou une coupure ne fait perdre que les
   * dernières secondes. Le choix de l'utilisateur, une fois fait, est gardé.
   */
  enabled: boolean;
  delay: AutoSaveDelay;
}

const AUTO_SAVE_KEY = "ganis-auto-save";
const AUTO_SAVE_EVENT = "ganis:auto-save-change";
const DEFAULT_AUTO_SAVE: AutoSaveSettings = { enabled: true, delay: 3 };

function isAutoSaveDelay(value: unknown): value is AutoSaveDelay {
  return AUTO_SAVE_DELAYS.includes(value as AutoSaveDelay);
}

// Même objet tant que la valeur enregistrée ne change pas
// (exigé par `useSyncExternalStore`).
let autoSaveRaw: string | null | undefined;
let autoSaveCache: AutoSaveSettings = DEFAULT_AUTO_SAVE;

export function getAutoSave(): AutoSaveSettings {
  let raw: string | null = null;

  try {
    raw = readStored(AUTO_SAVE_KEY);
  } catch {
    /* stockage indisponible : réglage par défaut */
  }

  if (raw === autoSaveRaw) {
    return autoSaveCache;
  }

  autoSaveRaw = raw;
  autoSaveCache = DEFAULT_AUTO_SAVE;

  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (typeof parsed === "object" && parsed !== null) {
      const { enabled, delay } = parsed as Record<string, unknown>;

      autoSaveCache = {
        enabled: typeof enabled === "boolean" ? enabled : DEFAULT_AUTO_SAVE.enabled,
        delay: isAutoSaveDelay(delay) ? delay : DEFAULT_AUTO_SAVE.delay,
      };
    }
  } catch {
    /* valeur illisible : réglage par défaut */
  }

  return autoSaveCache;
}

/** Enregistre le réglage d'enregistrement automatique. */
export function setAutoSave(changes: Partial<AutoSaveSettings>) {
  const next = { ...getAutoSave(), ...changes };

  try {
    writeStored(AUTO_SAVE_KEY, JSON.stringify(next));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(AUTO_SAVE_EVENT));
}

/** Réglage d'enregistrement automatique, mis à jour dès qu'il change. */
export function useAutoSave(): AutoSaveSettings {
  return useSyncExternalStore(subscribeTo(AUTO_SAVE_EVENT), getAutoSave);
}

// ----------------------------------------------------------------------------
// Écriture (aspect du texte écrit dans GANIS, orthographe)
// ----------------------------------------------------------------------------

/** `auto` : la police prévue par chaque écran (livre pour une scène, interface pour une note). */
export const WRITING_FONTS = ["auto", "serif", "sans", "mono"] as const;
export type WritingFont = (typeof WRITING_FONTS)[number];

export const WRITING_FONT_STACKS: Record<WritingFont, string | null> = {
  auto: null,
  serif: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  sans: '"Geist Variable", "Segoe UI", sans-serif',
  mono: '"Courier New", Courier, monospace',
};

export const WRITING_LEADINGS = ["tight", "normal", "airy"] as const;
export type WritingLeading = (typeof WRITING_LEADINGS)[number];

/** Multiplie l'interligne prévu par chaque écran. */
export const WRITING_LEADING_FACTOR: Record<WritingLeading, number> = { tight: 0.85, normal: 1, airy: 1.2 };

/** Taille du texte écrit, en pour cent de la taille prévue. */
export const WRITING_SIZE_MIN = 80;
export const WRITING_SIZE_MAX = 160;
export const WRITING_SIZE_STEP = 10;

export interface WritingSettings {
  font: WritingFont;
  size: number;
  leading: WritingLeading;
  /** Souligner les fautes dans l'éditeur. */
  spelling: boolean;
}

const WRITING_KEY = "ganis-writing";
const WRITING_EVENT = "ganis:writing-change";
export const DEFAULT_WRITING: WritingSettings = { font: "auto", size: 100, leading: "normal", spelling: true };

// Même objet tant que la valeur enregistrée ne change pas.
let writingRaw: string | null | undefined;
let writingCache: WritingSettings = DEFAULT_WRITING;

export function getWritingSettings(): WritingSettings {
  const raw = readStored(WRITING_KEY);
  if (raw === writingRaw) return writingCache;

  writingRaw = raw;
  writingCache = DEFAULT_WRITING;

  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (typeof parsed === "object" && parsed !== null) {
      const { font, size, leading, spelling } = parsed as Record<string, unknown>;

      writingCache = {
        font: WRITING_FONTS.find((value) => value === font) ?? DEFAULT_WRITING.font,
        size:
          typeof size === "number" && Number.isFinite(size) ? Math.min(WRITING_SIZE_MAX, Math.max(WRITING_SIZE_MIN, Math.round(size))) : DEFAULT_WRITING.size,
        leading: WRITING_LEADINGS.find((value) => value === leading) ?? DEFAULT_WRITING.leading,
        spelling: typeof spelling === "boolean" ? spelling : DEFAULT_WRITING.spelling,
      };
    }
  } catch {
    /* valeur illisible : réglage par défaut */
  }

  return writingCache;
}

/** Variables CSS lues par les éditeurs ; absentes, chaque écran garde son aspect. */
function paintWriting({ font, size, leading }: WritingSettings) {
  const { style } = document.documentElement;
  const set = (name: string, value: string | null) => (value === null ? style.removeProperty(name) : style.setProperty(name, value));
  set("--writing-font", WRITING_FONT_STACKS[font]);
  set("--writing-scale", size === 100 ? null : String(size / 100));
  set("--writing-leading", leading === "normal" ? null : String(WRITING_LEADING_FACTOR[leading]));
}

/** Applique le réglage enregistré au démarrage, avant le premier rendu. */
export function initWriting() {
  paintWriting(getWritingSettings());
}

export function setWritingSettings(patch: Partial<WritingSettings>) {
  writeStored(WRITING_KEY, JSON.stringify({ ...getWritingSettings(), ...patch }));
  paintWriting(getWritingSettings());
  window.dispatchEvent(new Event(WRITING_EVENT));
}

export function useWritingSettings(): WritingSettings {
  return useSyncExternalStore(subscribeTo(WRITING_EVENT), getWritingSettings);
}

// ----------------------------------------------------------------------------
// Notifications (messages temporaires, voir `Toaster`)
// ----------------------------------------------------------------------------

export const NOTIFICATION_POSITIONS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"] as const;

export type NotificationPosition = (typeof NOTIFICATION_POSITIONS)[number];

/** `list` : chaque message en entier ; `stack` : une pile, qu'un clic étale. */
export const NOTIFICATION_LAYOUTS = ["list", "stack"] as const;

export type NotificationLayout = (typeof NOTIFICATION_LAYOUTS)[number];

/** `manual` : le message reste jusqu'à ce qu'on le ferme. */
export const NOTIFICATION_DURATIONS = ["short", "normal", "long", "manual"] as const;

export type NotificationDuration = (typeof NOTIFICATION_DURATIONS)[number];

/** Durée prévue par chaque message, multipliée selon le choix. */
export const NOTIFICATION_DURATION_FACTOR: Record<NotificationDuration, number> = { short: 0.6, normal: 1, long: 2, manual: Infinity };

export interface NotificationSettings {
  /** Messages « … enregistré ». Les erreurs s'affichent toujours. */
  confirmations: boolean;
  layout: NotificationLayout;
  position: NotificationPosition;
  duration: NotificationDuration;
}

const NOTIFICATION_KEY = "ganis-notifications";
const NOTIFICATION_EVENT = "ganis:notifications-change";
const DEFAULT_NOTIFICATIONS: NotificationSettings = { confirmations: true, layout: "list", position: "bottom-center", duration: "normal" };

// Même objet tant que la valeur enregistrée ne change pas.
let notificationRaw: string | null | undefined;
let notificationCache: NotificationSettings = DEFAULT_NOTIFICATIONS;

export function getNotificationSettings(): NotificationSettings {
  let raw: string | null = null;

  try {
    raw = readStored(NOTIFICATION_KEY);
  } catch {
    /* stockage indisponible : réglage par défaut */
  }

  if (raw === notificationRaw) return notificationCache;

  notificationRaw = raw;
  notificationCache = DEFAULT_NOTIFICATIONS;

  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (typeof parsed === "object" && parsed !== null) {
      const { confirmations, layout, position, duration } = parsed as Record<string, unknown>;

      notificationCache = {
        confirmations: typeof confirmations === "boolean" ? confirmations : DEFAULT_NOTIFICATIONS.confirmations,
        layout: NOTIFICATION_LAYOUTS.find((value) => value === layout) ?? DEFAULT_NOTIFICATIONS.layout,
        position: NOTIFICATION_POSITIONS.find((value) => value === position) ?? DEFAULT_NOTIFICATIONS.position,
        duration: NOTIFICATION_DURATIONS.find((value) => value === duration) ?? DEFAULT_NOTIFICATIONS.duration,
      };
    }
  } catch {
    /* valeur illisible : réglage par défaut */
  }

  return notificationCache;
}

export function setNotificationSettings(patch: Partial<NotificationSettings>) {
  try {
    writeStored(NOTIFICATION_KEY, JSON.stringify({ ...getNotificationSettings(), ...patch }));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(NOTIFICATION_EVENT));
}

/** Réglages des notifications, mis à jour dès qu'ils changent. */
export function useNotificationSettings(): NotificationSettings {
  return useSyncExternalStore(subscribeTo(NOTIFICATION_EVENT), getNotificationSettings);
}

const EMPTY_TABS_REMINDER_KEY = "ganis-empty-tabs-reminder-hidden";

/** Rappel de l'espace de travail vide : affiché tant qu'on ne l'a pas refusé. */
export function getEmptyTabsReminder(): boolean {
  try {
    return readStored(EMPTY_TABS_REMINDER_KEY) !== "1";
  } catch {
    return true;
  }
}

export function setEmptyTabsReminder(enabled: boolean) {
  try {
    if (enabled) removeStored(EMPTY_TABS_REMINDER_KEY);
    else writeStored(EMPTY_TABS_REMINDER_KEY, "1");
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(NOTIFICATION_EVENT));
}

export function useEmptyTabsReminderEnabled(): boolean {
  return useSyncExternalStore(subscribeTo(NOTIFICATION_EVENT), getEmptyTabsReminder);
}

// ----------------------------------------------------------------------------
// Verrouillage après une période d'inactivité
// ----------------------------------------------------------------------------

/** Délais proposés (minutes) ; 0 = jamais. */
export const IDLE_LOCK_DELAYS = [0, 5, 15, 30, 60] as const;

export type IdleLockDelay = (typeof IDLE_LOCK_DELAYS)[number];

const IDLE_LOCK_KEY = "ganis-idle-lock";
const IDLE_LOCK_EVENT = "ganis:idle-lock-change";

function isIdleLockDelay(value: number): value is IdleLockDelay {
  return (IDLE_LOCK_DELAYS as readonly number[]).includes(value);
}

/**
 * Délai par défaut : 15 minutes. Un poste laissé ouvert ne doit pas
 * laisser les projets privés accessibles (sécurité par défaut) ; « Jamais »
 * reste un choix possible dans les paramètres.
 */
export const DEFAULT_IDLE_LOCK: IdleLockDelay = 15;

/** Délai avant verrouillage (minutes), 0 si désactivé. */
export function getIdleLock(): IdleLockDelay {
  try {
    const raw = readStored(IDLE_LOCK_KEY);
    const saved = raw === null ? Number.NaN : Number(raw);

    if (isIdleLockDelay(saved)) {
      return saved;
    }
  } catch {
    /* stockage indisponible : délai par défaut */
  }

  return DEFAULT_IDLE_LOCK;
}

/** Enregistre le délai avant verrouillage. */
export function setIdleLock(minutes: IdleLockDelay) {
  try {
    writeStored(IDLE_LOCK_KEY, String(minutes));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(IDLE_LOCK_EVENT));
}

/** Délai avant verrouillage, mis à jour dès qu'il change. */
export function useIdleLock(): IdleLockDelay {
  return useSyncExternalStore(subscribeTo(IDLE_LOCK_EVENT), getIdleLock);
}
// ----------------------------------------------------------------------------
// Taille des images du panneau du milieu (personnages, lieux, objets, faune)
// ----------------------------------------------------------------------------

/** Bornes et pas du réglage, en pixels (à la taille de texte normale). */
export const PANEL_IMAGE_MIN = 16;
export const PANEL_IMAGE_MAX = 48;
export const PANEL_IMAGE_STEP = 4;
export const PANEL_IMAGE_DEFAULT = 24;

const PANEL_IMAGE_KEY = "ganis-panel-image-size";
const PANEL_IMAGE_EVENT = "ganis:panel-image-change";

/** Taille ramenée dans les bornes, sur un multiple du pas. */
export function clampPanelImageSize(size: number): number {
  if (!Number.isFinite(size)) return PANEL_IMAGE_DEFAULT;
  const stepped = Math.round(size / PANEL_IMAGE_STEP) * PANEL_IMAGE_STEP;
  return Math.min(PANEL_IMAGE_MAX, Math.max(PANEL_IMAGE_MIN, stepped));
}

export function getPanelImageSize(): number {
  try {
    const saved = readStored(PANEL_IMAGE_KEY);
    if (saved !== null) return clampPanelImageSize(Number(saved));
  } catch {
    /* stockage indisponible : taille par défaut */
  }
  return PANEL_IMAGE_DEFAULT;
}

/**
 * Applique la taille : variable CSS `--panel-thumb`, en rem pour suivre la
 * taille du texte. Toutes les vignettes du panneau du milieu la lisent.
 */
function paintPanelImageSize(size: number) {
  document.documentElement.style.setProperty("--panel-thumb", `${size / 16}rem`);
}

/** Applique la taille enregistrée au démarrage, avant le premier rendu. */
export function initPanelImageSize() {
  paintPanelImageSize(getPanelImageSize());
}

/** Enregistre la taille des images du panneau et l'applique aussitôt. */
export function setPanelImageSize(size: number) {
  const clamped = clampPanelImageSize(size);
  try {
    writeStored(PANEL_IMAGE_KEY, String(clamped));
  } catch {
    /* ignoré */
  }
  paintPanelImageSize(clamped);
  window.dispatchEvent(new Event(PANEL_IMAGE_EVENT));
}

/** Taille courante des images du panneau, mise à jour dès qu'elle change. */
export function usePanelImageSize(): number {
  return useSyncExternalStore(subscribeTo(PANEL_IMAGE_EVENT), getPanelImageSize);
}

// ----------------------------------------------------------------------------
// Menu clic droit des éléments du panneau du milieu
// ----------------------------------------------------------------------------

const PANEL_MENU_KEY = "ganis-panel-menu";
const PANEL_MENU_EVENT = "ganis:panel-menu-change";

/** Vrai si le clic droit ouvre le menu d'un élément (valeur par défaut). */
export function getPanelMenuEnabled(): boolean {
  try {
    return readStored(PANEL_MENU_KEY) !== "false";
  } catch {
    return true;
  }
}

/** Active ou désactive le menu clic droit du panneau du milieu. */
export function setPanelMenuEnabled(enabled: boolean) {
  try {
    writeStored(PANEL_MENU_KEY, String(enabled));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(PANEL_MENU_EVENT));
}

/** Réglage du menu clic droit, mis à jour dès qu'il change. */
export function usePanelMenuEnabled(): boolean {
  return useSyncExternalStore(subscribeTo(PANEL_MENU_EVENT), getPanelMenuEnabled);
}

// ----------------------------------------------------------------------------
// Onglets d'aperçu (comme VS Code)
// ----------------------------------------------------------------------------

const PREVIEW_TABS_KEY = "ganis-preview-tabs";
const PREVIEW_TABS_EVENT = "ganis:preview-tabs-change";

/**
 * Vrai (par défaut) : un simple clic dans le panneau du milieu ouvre un
 * onglet d'aperçu, remplacé par le suivant ; le double-clic le garde.
 * Faux : chaque clic ouvre un onglet définitif.
 */
export function getPreviewTabsEnabled(): boolean {
  try {
    return readStored(PREVIEW_TABS_KEY) !== "false";
  } catch {
    return true;
  }
}

/** Active ou désactive les onglets d'aperçu. */
export function setPreviewTabsEnabled(enabled: boolean) {
  try {
    writeStored(PREVIEW_TABS_KEY, String(enabled));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(PREVIEW_TABS_EVENT));
}

/** Réglage des onglets d'aperçu, mis à jour dès qu'il change. */
export function usePreviewTabsEnabled(): boolean {
  return useSyncExternalStore(subscribeTo(PREVIEW_TABS_EVENT), getPreviewTabsEnabled);
}

// ----------------------------------------------------------------------------
// Aperçu des fiches personnage (bouton livre / crayon de la barre d'onglets)
// ----------------------------------------------------------------------------

const SHEET_PREVIEW_EACH_KEY = "ganis-sheet-preview-each";
const SHEET_PREVIEW_EACH_EVENT = "ganis:sheet-preview-each-change";

/**
 * Faux (par défaut) : passer en aperçu, ou revenir au formulaire, vaut pour
 * toutes les fiches personnage. Vrai : seulement pour la fiche affichée.
 */
export function getSheetPreviewEach(): boolean {
  try {
    return readStored(SHEET_PREVIEW_EACH_KEY) === "true";
  } catch {
    return false;
  }
}

/** Aperçu fiche par fiche (vrai) ou pour toutes les fiches (faux). */
export function setSheetPreviewEach(each: boolean) {
  try {
    writeStored(SHEET_PREVIEW_EACH_KEY, String(each));
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(SHEET_PREVIEW_EACH_EVENT));
}

/** Réglage de l'aperçu des fiches, mis à jour dès qu'il change. */
export function useSheetPreviewEach(): boolean {
  return useSyncExternalStore(subscribeTo(SHEET_PREVIEW_EACH_EVENT), getSheetPreviewEach);
}

// ----------------------------------------------------------------------------
// Affichage des fiches à l'ouverture (formulaire ou lecture + inspecteur)
// ----------------------------------------------------------------------------

export type SheetDefaultView = "form" | "reading";

export const SHEET_DEFAULT_VIEWS: SheetDefaultView[] = ["form", "reading"];

const SHEET_DEFAULT_VIEW_KEY = "ganis-sheet-default-view";
const SHEET_DEFAULT_VIEW_EVENT = "ganis:sheet-default-view-change";

/**
 * Affichage des fiches quand on les ouvre : le formulaire (par défaut) ou
 * la lecture avec l'inspecteur. Le bouton de la barre d'onglets bascule
 * toujours de l'un à l'autre.
 */
export function getSheetDefaultView(): SheetDefaultView {
  try {
    return readStored(SHEET_DEFAULT_VIEW_KEY) === "reading" ? "reading" : "form";
  } catch {
    return "form";
  }
}

/** Choisit l'affichage des fiches à l'ouverture. */
export function setSheetDefaultView(view: SheetDefaultView) {
  try {
    writeStored(SHEET_DEFAULT_VIEW_KEY, view);
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(SHEET_DEFAULT_VIEW_EVENT));
}

/** Affichage des fiches à l'ouverture, mis à jour dès qu'il change. */
export function useSheetDefaultView(): SheetDefaultView {
  return useSyncExternalStore(subscribeTo(SHEET_DEFAULT_VIEW_EVENT), getSheetDefaultView);
}

// ----------------------------------------------------------------------------
// Cadre des photos de profil (personnages, lieux, fiches du monde)
// ----------------------------------------------------------------------------

export type ProfileFrameWidth = "thin" | "medium" | "thick";

export const PROFILE_FRAME_WIDTHS: ProfileFrameWidth[] = ["thin", "medium", "thick"];

/** Épaisseur du cadre, en pixels. */
const PROFILE_FRAME_PX: Record<ProfileFrameWidth, number> = { thin: 3, medium: 5, thick: 8 };

export interface ProfileFrame {
  /** Vrai (par défaut) : un cadre entoure chaque photo de profil. */
  enabled: boolean;
  /** Couleur « #rrggbb » (blanc par défaut). */
  color: string;
  width: ProfileFrameWidth;
}

export const DEFAULT_PROFILE_FRAME: ProfileFrame = { enabled: true, color: "#ffffff", width: "medium" };

const PROFILE_FRAME_KEY = "ganis-profile-frame";
const PROFILE_FRAME_EVENT = "ganis:profile-frame-change";

let profileFrameRaw: string | null | undefined;
let profileFrameCache: ProfileFrame = DEFAULT_PROFILE_FRAME;

export function getProfileFrame(): ProfileFrame {
  let raw: string | null = null;
  try {
    raw = readStored(PROFILE_FRAME_KEY);
  } catch {
    /* stockage indisponible : réglage par défaut */
  }

  // Même objet tant que rien n'a changé (exigé par useSyncExternalStore).
  if (raw === profileFrameRaw) return profileFrameCache;
  profileFrameRaw = raw;

  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ProfileFrame>) : {};
    profileFrameCache = {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_PROFILE_FRAME.enabled,
      color: typeof parsed.color === "string" && /^#[0-9a-f]{6}$/i.test(parsed.color) ? parsed.color.toLowerCase() : DEFAULT_PROFILE_FRAME.color,
      width: PROFILE_FRAME_WIDTHS.includes(parsed.width as ProfileFrameWidth) ? (parsed.width as ProfileFrameWidth) : DEFAULT_PROFILE_FRAME.width,
    };
  } catch {
    profileFrameCache = DEFAULT_PROFILE_FRAME;
  }

  return profileFrameCache;
}

/** Variables CSS lues par la classe `profile-frame` (voir `index.css`). */
function paintProfileFrame(frame: ProfileFrame) {
  const root = document.documentElement;
  root.style.setProperty("--profile-frame-color", frame.color);
  root.style.setProperty("--profile-frame-width", `${PROFILE_FRAME_PX[frame.width]}px`);
  root.dataset.profileFrame = frame.enabled ? "on" : "off";
}

/** Applique le cadre enregistré au démarrage, avant le premier rendu. */
export function initProfileFrame() {
  paintProfileFrame(getProfileFrame());
}

/** Change le cadre (une partie seulement suffit) et l'applique aussitôt. */
export function setProfileFrame(change: Partial<ProfileFrame>) {
  const next = { ...getProfileFrame(), ...change };
  try {
    writeStored(PROFILE_FRAME_KEY, JSON.stringify(next));
  } catch {
    /* ignoré */
  }

  paintProfileFrame(next);
  window.dispatchEvent(new Event(PROFILE_FRAME_EVENT));
}

/** Cadre des photos de profil, mis à jour dès qu'il change. */
export function useProfileFrame(): ProfileFrame {
  return useSyncExternalStore(subscribeTo(PROFILE_FRAME_EVENT), getProfileFrame);
}

// ----------------------------------------------------------------------------
// Ordre des modules de la barre de gauche
// ----------------------------------------------------------------------------

const MODULE_ORDER_KEY = "ganis-module-order";
const MODULE_ORDER_EVENT = "ganis:module-order-change";

// Même tableau tant que la valeur enregistrée ne change pas
// (exigé par `useSyncExternalStore`).
let moduleOrderRaw: string | null | undefined;
let moduleOrderCache: string[] | null = null;

/** Ordre choisi (clés de `MODULE_ORDER_KEYS`), ou `null` : ordre par défaut. */
export function getModuleOrder(): string[] | null {
  let raw: string | null = null;
  try {
    raw = readStored(MODULE_ORDER_KEY);
  } catch {
    /* stockage indisponible : ordre par défaut */
  }

  if (raw === moduleOrderRaw) return moduleOrderCache;
  moduleOrderRaw = raw;
  moduleOrderCache = null;

  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      moduleOrderCache = parsed as string[];
    }
  } catch {
    /* valeur illisible : ordre par défaut */
  }

  return moduleOrderCache;
}

/** Enregistre l'ordre des modules ; `null` revient à l'ordre par défaut. */
export function setModuleOrder(order: string[] | null) {
  try {
    if (order) writeStored(MODULE_ORDER_KEY, JSON.stringify(order));
    else removeStored(MODULE_ORDER_KEY);
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(MODULE_ORDER_EVENT));
}

/** Ordre des modules, mis à jour dès qu'il change. */
export function useModuleOrder(): string[] | null {
  return useSyncExternalStore(subscribeTo(MODULE_ORDER_EVENT), getModuleOrder);
}

// ----------------------------------------------------------------------------
// Niveau de l'utilisateur (choisi à l'assistant du premier lancement)
// ----------------------------------------------------------------------------

/**
 * Expérience de l'auteur, qui règle l'aide affichée d'office :
 * - `beginner` : chaque tutoriel s'ouvre seul la première fois ;
 * - `intermediate` : seul le tutoriel du type de projet s'ouvre seul ;
 * - `expert` : aucun tutoriel ne s'ouvre seul (ils restent dans le menu Aide).
 */
export type ExperienceLevel = "beginner" | "intermediate" | "expert";

export const EXPERIENCE_LEVELS: ExperienceLevel[] = ["beginner", "intermediate", "expert"];

const LEVEL_KEY = "ganis-experience-level";
const LEVEL_EVENT = "ganis:experience-level-change";

export function getExperienceLevel(): ExperienceLevel {
  try {
    const saved = readStored(LEVEL_KEY);
    if (saved === "beginner" || saved === "intermediate" || saved === "expert") return saved;
  } catch {
    /* stockage indisponible : niveau par défaut */
  }
  return "beginner";
}

export function setExperienceLevel(level: ExperienceLevel) {
  try {
    writeStored(LEVEL_KEY, level);
  } catch {
    /* ignoré */
  }
  window.dispatchEvent(new Event(LEVEL_EVENT));
}

export function useExperienceLevel(): ExperienceLevel {
  return useSyncExternalStore(subscribeTo(LEVEL_EVENT), getExperienceLevel);
}

// ----------------------------------------------------------------------------
// Assistant du premier lancement
// ----------------------------------------------------------------------------

const FIRST_RUN_KEY = "ganis-first-run-done";

/** Vrai tant que l'assistant du premier lancement n'a pas été terminé sur cet appareil. */
export function isFirstRun(): boolean {
  try {
    return readStored(FIRST_RUN_KEY) === null;
  } catch {
    // Stockage indisponible : on ne bloque pas l'utilisateur dans l'assistant.
    return false;
  }
}

export function markFirstRunDone() {
  try {
    writeStored(FIRST_RUN_KEY, "1");
  } catch {
    /* ignoré */
  }
}

// ----------------------------------------------------------------------------
// Affichage des écrans : onglets ou écran unique
// ----------------------------------------------------------------------------

const WORKSPACE_DISPLAY_KEY = "ganis-workspace-display";
const WORKSPACE_DISPLAY_EVENT = "ganis:workspace-display-change";

/**
 * `tabs` (par défaut) : chaque écran s'ouvre dans un onglet.
 * `single` : un seul écran à la fois, sans barre d'onglets ; en ouvrir un
 * autre remplace le précédent (des modifications non enregistrées sont
 * d'abord proposées à l'enregistrement).
 */
export type WorkspaceDisplay = "tabs" | "single";

export function getWorkspaceDisplay(): WorkspaceDisplay {
  try {
    return readStored(WORKSPACE_DISPLAY_KEY) === "single" ? "single" : "tabs";
  } catch {
    return "tabs";
  }
}

export function setWorkspaceDisplay(display: WorkspaceDisplay) {
  try {
    writeStored(WORKSPACE_DISPLAY_KEY, display);
  } catch {
    /* ignoré */
  }

  window.dispatchEvent(new Event(WORKSPACE_DISPLAY_EVENT));
}

/** Affichage des écrans, mis à jour dès qu'il change. */
export function useWorkspaceDisplay(): WorkspaceDisplay {
  return useSyncExternalStore(subscribeTo(WORKSPACE_DISPLAY_EVENT), getWorkspaceDisplay);
}
