import { createContext, useContext } from "react";

/**
 * Emplacement des actions dans l'inspecteur du second affichage des fiches
 * (voir `SheetDock`) : une fenêtre marquée `inspector` (relier un
 * personnage, une planche, un événement…) s'y affiche, à droite, au lieu de
 * s'ouvrir par-dessus la page. Hors du second affichage, pas d'emplacement :
 * la fenêtre reste une fenêtre.
 */
export interface InspectorSlot {
  /** Le conteneur, en haut de l'inspecteur (`null` tant que l'inspecteur est fermé). */
  element: HTMLElement | null;
  /** Ouvre l'inspecteur (l'emplacement apparaît au rendu suivant). */
  open: () => void;
}

export const InspectorSlotContext = createContext<InspectorSlot | null>(null);

export function useInspectorSlot(): InspectorSlot | null {
  return useContext(InspectorSlotContext);
}
