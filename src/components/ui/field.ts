import { cn } from "@/lib/utils";

/**
 * Styles communs des champs de saisie (champ texte, liste déroulante, zone
 * de texte). Un seul anneau de focus, le même que celui des boutons, et
 * trois hauteurs :
 *
 * - `md` (h-9) : formulaires et fiches ;
 * - `sm` (h-8) : filtres, barres d'outils et cartes compactes ;
 * - `xs` (h-7) : barre d'outils de l'éditeur de texte.
 */
export type FieldSize = "xs" | "sm" | "md";

/** Anneau de focus des champs, identique à celui de `Button`. */
export const fieldFocus = "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** Cadre, couleurs et états d'un champ, sans hauteur. */
export const fieldBase = cn(
  "w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground",
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
  fieldFocus,
);

const FIELD_SIZES: Record<FieldSize, string> = {
  xs: "h-7 px-1.5 text-xs",
  sm: "h-8 px-2.5",
  md: "h-9",
};

/** Classe complète d'un champ d'une ligne (texte ou liste déroulante). */
export function fieldClass(size: FieldSize = "md", className?: string) {
  return cn(fieldBase, FIELD_SIZES[size], className);
}

/** Classe complète d'une zone de texte (hauteur libre, redimensionnable). */
export function textareaClass(className?: string) {
  return cn(fieldBase, "py-2 leading-6 resize-y", className);
}
