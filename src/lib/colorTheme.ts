import { useSyncExternalStore } from "react";
import type { RelationType, ThemeData, ThemePalette } from "@/types";
import { readStored, writeStored } from "@/lib/storage";

/**
 * Thèmes de couleurs (packages de type `theme`, §20.2).
 *
 * À ne pas confondre avec le mode clair / sombre / système (`theme.ts`) :
 * un thème de couleurs fournit une palette pour chacun des deux modes, et
 * le mode choisit laquelle s'affiche.
 *
 * Deux origines, toutes deux utilisables directement, sans téléchargement :
 * - les thèmes système, intégrés à GANIS (ci-dessous) ;
 * - les thèmes créés par l'utilisateur (mode développeur), stockés par Rust.
 *
 * Le thème actif est une préférence de l'appareil, comme le mode. Ses
 * couleurs sont gardées en cache pour être appliquées dès le démarrage,
 * avant même la connexion, sans flash.
 */

// ----------------------------------------------------------------------------
// Couleurs modifiables
// ----------------------------------------------------------------------------

/** Couleurs modifiables, dans l'ordre de l'éditeur. */
export const PALETTE_KEYS = [
  "background",
  "foreground",
  "card",
  "sidebar",
  "primary",
  "primaryForeground",
  "secondary",
  "mutedForeground",
  "border",
  "destructive",
  "success",
  "warning",
] as const satisfies readonly (keyof ThemePalette)[];

export type PaletteKey = (typeof PALETTE_KEYS)[number];

export const RADIUS_MIN = 0;
export const RADIUS_MAX = 1.5;
export const RADIUS_STEP = 0.125;

/** Vrai pour une couleur `#RRGGBB` (seul format accepté, comme côté Rust). */
export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

/**
 * Couleur saisie à la main, convertie en `#RRGGBB` si possible : on accepte
 * `5b65dc`, `#5B65DC`, `#abc` (forme courte) et `rgb(91, 101, 220)`.
 * Toute autre saisie est rendue telle quelle (le champ la signale).
 */
export function normalizeColorInput(raw: string): string {
  const value = raw.trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join("") : hex[1];
    return `#${digits.toUpperCase()}`;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.exec(value);
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    if (channels.every((channel) => channel <= 255)) {
      return `#${channels
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()}`;
    }
  }
  return value;
}

function isPalette(value: unknown): value is ThemePalette {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;

  return PALETTE_KEYS.every((key) => isHexColor(record[key]));
}

/** Couleurs des relations d'un thème : absentes, ou des couleurs hexadécimales. */
function isRelationColors(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  return Object.values(value as Record<string, unknown>).every(isHexColor);
}

/**
 * Vérifie des données de thème venues d'ailleurs (cache local).
 * Rien d'autre qu'une couleur hexadécimale n'atteint la feuille de style.
 */
export function isThemeData(value: unknown): value is ThemeData {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    isPalette(record.light) &&
    isPalette(record.dark) &&
    isRelationColors(record.relations) &&
    typeof record.radius === "number" &&
    Number.isFinite(record.radius) &&
    record.radius >= RADIUS_MIN &&
    record.radius <= RADIUS_MAX
  );
}

// ----------------------------------------------------------------------------
// Variables CSS
// ----------------------------------------------------------------------------

/**
 * Toutes les variables de l'interface (`index.css`) pour une palette.
 * Les variables non modifiables sont dérivées des couleurs de base.
 */
export function paletteToVars(palette: ThemePalette): Record<string, string> {
  const p = palette;

  return {
    "--background": p.background,
    "--foreground": p.foreground,
    "--card": p.card,
    "--card-foreground": p.foreground,
    "--popover": p.card,
    "--popover-foreground": p.foreground,
    "--primary": p.primary,
    "--primary-foreground": p.primaryForeground,
    "--secondary": p.secondary,
    "--secondary-foreground": p.foreground,
    "--muted": p.secondary,
    "--muted-foreground": p.mutedForeground,
    "--accent": p.secondary,
    "--accent-foreground": p.foreground,
    // Couleurs d'état : aussi utilisées pour du texte (messages d'erreur,
    // « Enregistré », alertes), donc rendues lisibles sur les fonds du thème.
    "--destructive": readableOn(p.destructive, [p.background, p.card, p.secondary]),
    "--success": readableOn(p.success, [p.background, p.card, p.secondary]),
    "--warning": readableOn(p.warning, [p.background, p.card, p.secondary]),
    "--border": p.border,
    // Bordure des champs : elle seule les délimite, donc au moins 3:1 sur
    // les fonds (WCAG 1.4.11). Les séparateurs (--border) restent discrets.
    "--input": visibleOn(p.border, [p.background, p.card]),
    // Interrupteur éteint : gris neutre quel que soit le thème (teinté, il
    // paraîtrait allumé), visible sur les fonds comme la bordure des champs.
    "--switch-off": visibleOn(luminance(p.background) < 0.2 ? "#6B6B6B" : "#949494", [p.background, p.card]),
    "--ring": p.primary,
    "--chart-1": p.primary,
    "--chart-2": `color-mix(in oklab, ${p.primary} 65%, ${p.background})`,
    "--chart-3": p.success,
    "--chart-4": p.warning,
    "--chart-5": p.destructive,
    "--sidebar": p.sidebar,
    "--sidebar-foreground": p.foreground,
    "--sidebar-primary": p.primary,
    "--sidebar-primary-foreground": p.primaryForeground,
    // Survol et sélection dans les barres (30 %) : une touche de l'accent
    // sur leur propre fond, pour rester visibles même quand la barre est teintée.
    "--sidebar-accent": `color-mix(in oklab, ${p.primary} 14%, ${p.sidebar})`,
    "--sidebar-accent-foreground": p.foreground,
    "--sidebar-border": p.border,
    "--sidebar-ring": p.primary,
  };
}

const declarations = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n");

/**
 * Feuille de style complète d'un thème (modes clair et sombre).
 * Sans l'arrondi : il suit le réglage « Arrondi » (`preferences.ts`),
 * quel que soit le thème de couleurs.
 */
export function themeToCss(theme: ThemeData): string {
  return [`:root {\n${declarations(paletteToVars(theme.light))}\n}`, `.dark {\n${declarations(paletteToVars(theme.dark))}\n}`].join("\n\n");
}

// ----------------------------------------------------------------------------
// Thèmes système (intégrés, utilisables sans téléchargement)
// ----------------------------------------------------------------------------

export interface BuiltinTheme {
  /** Identifiant public (`ganis.*`). Nom et description dans `packages.json`. */
  id: string;
  theme: ThemeData;
}

/** Thème par défaut : les couleurs de `index.css`. */
export const DEFAULT_THEME_ID = "ganis.classique";

export const BUILTIN_THEMES: BuiltinTheme[] = [
  {
    id: DEFAULT_THEME_ID,
    theme: {
      radius: 0.625,
      light: {
        background: "#FAFAFD",
        foreground: "#122056",
        card: "#FFFFFF",
        sidebar: "#F3F4FC",
        primary: "#5B65DC",
        primaryForeground: "#FFFFFF",
        secondary: "#EEEFFD",
        mutedForeground: "#5D6590",
        border: "#E0E2F4",
        destructive: "#B91C1C",
        success: "#05704E",
        warning: "#92400E",
      },
      dark: {
        background: "#0D1020",
        foreground: "#EEF0FF",
        card: "#151A30",
        sidebar: "#171D38",
        primary: "#7C85F2",
        primaryForeground: "#0D1020",
        secondary: "#242A4A",
        mutedForeground: "#9AA3D6",
        border: "#2A3157",
        destructive: "#F87171",
        success: "#34D399",
        warning: "#FBBF24",
      },
    },
  },
  {
    id: "ganis.parchemin",
    theme: {
      radius: 0.375,
      light: {
        background: "#FBF7EF",
        foreground: "#3B2A1A",
        card: "#FFFDF8",
        sidebar: "#F6EFE2",
        primary: "#A0522D",
        primaryForeground: "#FFFFFF",
        secondary: "#F1E7D6",
        mutedForeground: "#7A6650",
        border: "#E6D9C3",
        destructive: "#DC4B3E",
        success: "#4D8B57",
        warning: "#D4A017",
      },
      dark: {
        background: "#1C1611",
        foreground: "#F3E9DA",
        card: "#261E17",
        sidebar: "#211A14",
        primary: "#D98E5C",
        primaryForeground: "#1C1611",
        secondary: "#362B21",
        mutedForeground: "#B7A48C",
        border: "#3E3226",
        destructive: "#E5675A",
        success: "#6FAF79",
        warning: "#E0B44A",
      },
    },
  },
  {
    id: "ganis.foret",
    theme: {
      radius: 0.75,
      light: {
        background: "#F6FAF7",
        foreground: "#13321F",
        card: "#FFFFFF",
        sidebar: "#EEF5F0",
        primary: "#2F7D4F",
        primaryForeground: "#FFFFFF",
        secondary: "#E3F0E7",
        mutedForeground: "#587262",
        border: "#D3E4D8",
        destructive: "#E05252",
        success: "#2F9E66",
        warning: "#E3A21A",
      },
      dark: {
        background: "#0D1712",
        foreground: "#E6F2EA",
        card: "#13221A",
        sidebar: "#112019",
        primary: "#5CC08A",
        primaryForeground: "#0D1712",
        secondary: "#1E3328",
        mutedForeground: "#93B5A1",
        border: "#24402F",
        destructive: "#E26D6D",
        success: "#3FBF7F",
        warning: "#E2B341",
      },
    },
  },
  {
    id: "ganis.crepuscule",
    theme: {
      radius: 1,
      light: {
        background: "#FCF8FB",
        foreground: "#3A1838",
        card: "#FFFFFF",
        sidebar: "#F8EFF6",
        primary: "#B4407F",
        primaryForeground: "#FFFFFF",
        secondary: "#F5E6F1",
        mutedForeground: "#7D5874",
        border: "#EBD5E5",
        destructive: "#E0475A",
        success: "#2FA07A",
        warning: "#E09A2B",
      },
      dark: {
        background: "#170F19",
        foreground: "#F6E9F3",
        card: "#221625",
        sidebar: "#1D1320",
        primary: "#E07AB4",
        primaryForeground: "#170F19",
        secondary: "#34223A",
        mutedForeground: "#BC9BB5",
        border: "#3E2943",
        destructive: "#EA6B7A",
        success: "#4CC49A",
        warning: "#E8B04F",
      },
    },
  },
  {
    id: "ganis.contraste",
    theme: {
      radius: 0.25,
      light: {
        background: "#FFFFFF",
        foreground: "#000000",
        card: "#FFFFFF",
        sidebar: "#FFFFFF",
        primary: "#0037B3",
        primaryForeground: "#FFFFFF",
        secondary: "#E8E8E8",
        mutedForeground: "#333333",
        border: "#595959",
        destructive: "#B00020",
        success: "#006B3C",
        warning: "#8A5A00",
      },
      dark: {
        background: "#000000",
        foreground: "#FFFFFF",
        card: "#0A0A0A",
        sidebar: "#000000",
        primary: "#7DB3FF",
        primaryForeground: "#000000",
        secondary: "#1F1F1F",
        mutedForeground: "#D0D0D0",
        border: "#8A8A8A",
        destructive: "#FF6B6B",
        success: "#4ADE80",
        warning: "#FACC15",
      },
    },
  },
  {
    // Couleurs sobres d'un éditeur de code : gris neutres, accent au bleu du logo.
    id: "ganis.editeur",
    theme: {
      radius: 0.25,
      light: {
        background: "#FFFFFF",
        foreground: "#3B3B3B",
        card: "#FFFFFF",
        sidebar: "#F8F8F8",
        // Bleu du logo GANIS.
        primary: "#0671DB",
        primaryForeground: "#FFFFFF",
        secondary: "#EDEDED",
        mutedForeground: "#616161",
        border: "#E5E5E5",
        destructive: "#C72E0F",
        success: "#2E7D32",
        warning: "#8A6100",
      },
      dark: {
        // Gris plus sombres qu'un éditeur de code courant.
        background: "#161616",
        foreground: "#CCCCCC",
        card: "#101010",
        sidebar: "#101010",
        // Bleu du logo GANIS.
        primary: "#0671DB",
        primaryForeground: "#FFFFFF",
        secondary: "#262626",
        mutedForeground: "#9D9D9D",
        border: "#242424",
        destructive: "#F85149",
        success: "#2EA043",
        warning: "#CCA700",
      },
    },
  },
];

export function findBuiltinTheme(id: string): BuiltinTheme | undefined {
  return BUILTIN_THEMES.find((theme) => theme.id === id);
}

/** Copie indépendante d'un thème (point de départ de l'éditeur). */
export function cloneTheme(theme: ThemeData): ThemeData {
  return {
    radius: theme.radius,
    light: { ...theme.light },
    dark: { ...theme.dark },
  };
}

// ----------------------------------------------------------------------------
// Thème actif (préférence de l'appareil)
// ----------------------------------------------------------------------------

const KEY = "ganis-color-theme";
const EVENT = "ganis:color-theme-change";
const STYLE_ID = "ganis-color-theme";

interface StoredTheme {
  id: string;
  /** Couleurs en cache, pour les thèmes créés par l'utilisateur. */
  theme?: ThemeData;
}

function readStoredTheme(): StoredTheme | null {
  try {
    const raw = readStored(KEY);

    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);

    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const { id, theme } = parsed as Record<string, unknown>;

    if (typeof id !== "string") {
      return null;
    }

    return { id, theme: isThemeData(theme) ? theme : undefined };
  } catch {
    return null;
  }
}

/** Couleurs à afficher pour un choix enregistré (`null` : thème par défaut). */
function resolveStored(stored: StoredTheme | null): ThemeData | null {
  if (!stored || stored.id === DEFAULT_THEME_ID) {
    return null;
  }

  return findBuiltinTheme(stored.id)?.theme ?? stored.theme ?? null;
}

function paint(theme: ThemeData | null) {
  let style = document.getElementById(STYLE_ID);

  // Thème par défaut : les couleurs d'`index.css`, sans surcharge.
  if (!theme) {
    style?.remove();
    return;
  }

  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }

  style.textContent = themeToCss(theme);
}

/** Identifiant du thème actif (thème par défaut si aucun choix valide). */
export function getActiveColorThemeId(): string {
  const stored = readStoredTheme();

  return stored && resolveStored(stored) ? stored.id : DEFAULT_THEME_ID;
}

/**
 * Active un thème et l'enregistre sur cet appareil.
 *
 * `theme` est requis pour un thème créé par l'utilisateur (il est mis en
 * cache) ; il est ignoré pour un thème système.
 */
export function setActiveColorTheme(id: string, theme?: ThemeData) {
  const builtin = findBuiltinTheme(id);
  const data = builtin ? undefined : theme;

  if (!builtin && !isThemeData(data)) {
    return;
  }

  try {
    writeStored(KEY, JSON.stringify({ id, theme: data }));
  } catch {
    /* ignoré : le thème reste appliqué pour cette session */
  }

  paint(builtin ? (id === DEFAULT_THEME_ID ? null : builtin.theme) : data!);
  window.dispatchEvent(new Event(EVENT));
}

/** Revient au thème par défaut. */
export function resetColorTheme() {
  setActiveColorTheme(DEFAULT_THEME_ID);
}

/** Applique le thème enregistré au démarrage, avant le premier rendu. */
export function initColorTheme() {
  paint(resolveStored(readStoredTheme()));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);

  return () => window.removeEventListener(EVENT, onChange);
}

/** Identifiant du thème actif, mis à jour dès qu'il change. */
export function useActiveColorThemeId(): string {
  return useSyncExternalStore(subscribe, getActiveColorThemeId);
}

// ----------------------------------------------------------------------------
// Couleurs des relations (personnalisables par un thème)
// ----------------------------------------------------------------------------

type RelationColors = Partial<Record<RelationType, string>>;

const NO_RELATION_COLORS: RelationColors = {};
let relationCache: { key: string; colors: RelationColors } | null = null;

/**
 * Couleurs des relations définies par le thème actif (vide : couleurs par
 * défaut). Le même objet est renvoyé tant qu'elles ne changent pas.
 */
export function getThemeRelationColors(): RelationColors {
  const colors = resolveStored(readStoredTheme())?.relations ?? NO_RELATION_COLORS;
  const key = JSON.stringify(colors);

  if (relationCache?.key !== key) {
    relationCache = { key, colors };
  }

  return relationCache.colors;
}

/** Couleurs des relations du thème actif, mises à jour dès qu'il change. */
export function useThemeRelationColors(): RelationColors {
  return useSyncExternalStore(subscribe, getThemeRelationColors);
}

// ----------------------------------------------------------------------------
// Lisibilité (WCAG 2.x)
// ----------------------------------------------------------------------------

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;

    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * Rapport de contraste entre deux couleurs `#RRGGBB` (1 à 21),
 * ou `null` si l'une d'elles n'est pas valide.
 */
export function contrastRatio(a: string, b: string): number | null {
  if (!isHexColor(a) || !isHexColor(b)) {
    return null;
  }

  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return (light + 0.05) / (dark + 0.05);
}

/** Contraste minimal recommandé pour le texte courant (WCAG AA). */
export const MIN_TEXT_CONTRAST = 4.5;

/** Contraste minimal des éléments d'interface : bordure d'un champ (WCAG 1.4.11). */
export const MIN_UI_CONTRAST = 3;

function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToHex([h, s, l]: [number, number, number]): string {
  const hue = (p: number, q: number, t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channels = s === 0 ? [l, l, l] : [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
  return `#${channels
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

/** Mélange de `color` (proportion `amount`) sur `background`, comme `bg-x/15`. */
function tint(color: string, background: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(channel(color, i) * amount + channel(background, i) * (1 - amount))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/**
 * Couleur ajustée (assombrie sur fond clair, éclaircie sur fond sombre, même
 * teinte) jusqu'à un contraste d'au moins `target` avec chacun des fonds et
 * avec sa propre teinte légère (fond d'un message d'erreur). Couleur
 * inchangée si elle suffit déjà ou n'est pas valide.
 */
export function readableOn(color: string, backgrounds: string[], target = MIN_TEXT_CONTRAST): string {
  const fonds = backgrounds.filter(isHexColor);
  if (!isHexColor(color) || fonds.length === 0) return color;
  const surface = fonds[Math.min(1, fonds.length - 1)];
  const darkSurface = luminance(surface) < 0.2;
  const worst = (c: string) => Math.min(...[...fonds, tint(c, surface, 0.15)].map((b) => contrastRatio(c, b) ?? 21));
  const [h, s, initialL] = hexToHsl(color);
  let l = initialL;
  let current = color.toUpperCase();
  for (let step = 0; step < 100 && worst(current) < target; step++) {
    l = darkSurface ? Math.min(1, l + 0.01) : Math.max(0, l - 0.01);
    current = hslToHex([h, s, l]);
  }
  return current;
}
/**
 * Couleur d'un élément d'interface (bordure d'un champ) ajustée juste assez
 * pour atteindre `target` avec chacun des fonds : pas plus, pour rester
 * discrète. Couleur inchangée si elle suffit déjà ou n'est pas valide.
 */
export function visibleOn(color: string, backgrounds: string[], target = MIN_UI_CONTRAST): string {
  const fonds = backgrounds.filter(isHexColor);
  if (!isHexColor(color) || fonds.length === 0) return color;
  const darkSurface = luminance(fonds[0]) < 0.2;
  const worst = (c: string) => Math.min(...fonds.map((b) => contrastRatio(c, b) ?? 21));
  const [h, s, l0] = hexToHsl(color);
  let current = color.toUpperCase();
  for (let step = 1; step <= 400 && worst(current) < target; step++) {
    const l = darkSurface ? Math.min(1, l0 + step * 0.0025) : Math.max(0, l0 - step * 0.0025);
    current = hslToHex([h, s, l]);
  }
  return current;
}

// ----------------------------------------------------------------------------
// Texte coloré lisible sur le fond affiché
// ----------------------------------------------------------------------------

/** Mode clair ou sombre affiché (classe `dark` de la page). */
function subscribeDarkClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  return () => observer.disconnect();
}

const isDarkClass = () => document.documentElement.classList.contains("dark");

/** Fonds sur lesquels se pose le texte courant : carte, page, survol. */
function textSurfaces(): string[] {
  const style = getComputedStyle(document.documentElement);

  return ["--card", "--background", "--muted"].map((name) => style.getPropertyValue(name).trim());
}

/**
 * Fonds du texte courant dans le thème affiché, à passer à `readableOn`
 * (pour plusieurs couleurs dans une liste). Suit le mode clair / sombre et
 * le thème de couleurs.
 */
export function useTextSurfaces(): string[] {
  const themeId = useSyncExternalStore(subscribe, getActiveColorThemeId);
  const dark = useSyncExternalStore(subscribeDarkClass, isDarkClass);
  const key = `${themeId}|${dark}`;

  if (surfacesCache.key !== key) surfacesCache = { key, surfaces: textSurfaces() };

  return surfacesCache.surfaces;
}

let surfacesCache: { key: string; surfaces: string[] } = { key: "", surfaces: [] };

/**
 * Couleur libre (type de relation, trame…) utilisée comme couleur de TEXTE :
 * ajustée jusqu'à 4,5:1 sur les fonds du thème affiché (WCAG 1.4.3).
 * `undefined` reste `undefined`.
 */
export function useReadableText(color: string | undefined): string | undefined {
  const surfaces = useTextSurfaces();

  return color ? readableOn(color, surfaces) : color;
}

/**
 * Couleur libre (trame, niveau du découpage…) adoucie pour le panneau du
 * milieu : mêlée au gris du texte secondaire du thème, elle perd son éclat
 * sans changer de teinte, et reste accordée au thème clair comme sombre.
 * La couleur enregistrée, elle, ne change pas.
 */
export function softColor(color: string): string {
  return `color-mix(in oklch, ${color} 70%, var(--muted-foreground))`;
}

/**
 * Couleur du texte posé SUR une couleur libre (pastille, bandeau) : blanc ou
 * presque noir, celui qui contraste le plus avec elle.
 */
export function textOnColor(background: string): string {
  if (!isHexColor(background)) return "#ffffff";

  return (contrastRatio("#ffffff", background) ?? 21) >= (contrastRatio("#111827", background) ?? 21) ? "#ffffff" : "#111827";
}
