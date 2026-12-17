import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";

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
  /**
   * Action ouverte dans l'inspecteur qui s'enregistre avec le bouton
   * « Enregistrer » de la fiche (nouvelle relation…), plutôt qu'avec ses
   * propres boutons. `null` : aucune.
   */
  pending: InspectorPending | null;
  setPending: (pending: InspectorPending | null) => void;
}

export interface InspectorPending {
  save: () => void;
  busy: boolean;
  /** Boutons de l'action placés à côté d'« Enregistrer », dans la barre du bas (« Rompre » une relation…). */
  extra?: ReactNode;
  /** Vrai : l'inspecteur s'ouvre en grand (la moitié de la fiche) tant que l'action est ouverte. */
  wide?: boolean;
}

export const InspectorSlotContext = createContext<InspectorSlot | null>(null);

export function useInspectorSlot(): InspectorSlot | null {
  return useContext(InspectorSlotContext);
}

/**
 * Dans l'inspecteur, confie l'enregistrement de l'action ouverte au bouton
 * « Enregistrer » de la fiche (l'action n'affiche alors ni « Annuler » ni
 * « Créer »). Renvoie vrai quand c'est le cas. Hors de l'inspecteur, rien
 * ne change : l'action garde ses boutons.
 */
export function useInspectorSave(open: boolean, save: () => void, busy: boolean): boolean {
  const slot = useInspectorSlot();
  const inPanel = slot !== null;
  const saveRef = useRef(save);
  saveRef.current = save;
  const setPending = slot?.setPending;
  useEffect(() => {
    if (!open || !setPending) return;
    setPending({ save: () => saveRef.current(), busy });
    return () => setPending(null);
  }, [open, setPending, busy]);
  return open && inPanel;
}
