import { cn } from "@/lib/utils";

/**
 * Cartes des paramètres généraux : mêmes dimensions et même fond unique
 * que celles des paramètres du projet (`ProjectSettingsPanel`).
 *
 * - gap-0 / py-0 : pas de bande vide au-dessus de l'en-tête ni sous le pied ;
 * - ring-0 + border : même contour que les blocs de l'espace de travail.
 */
export const cardClass = "gap-0 border py-0 shadow-sm ring-0";
export const cardHeaderClass = "border-b px-6 py-5";
export const cardFooterClass = "border-t bg-transparent px-6 py-4";

/**
 * Boutons d'en-tête, à droite du titre (retour à la valeur par défaut…) :
 * centrés sur le titre, sans agrandir l'en-tête.
 */
export const cardHeaderActionClass = "-my-1.5 flex flex-wrap items-center justify-end gap-1 self-center";

/** Choix sur une ligne (délai, position…) : une tuile basse, mise en évidence quand elle est choisie. */
export const rowTileClass = (selected: boolean) =>
  cn(
    "flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
    selected ? "border-primary bg-primary/5 font-medium ring-1 ring-primary" : "border-input enabled:hover:bg-accent/50",
  );
