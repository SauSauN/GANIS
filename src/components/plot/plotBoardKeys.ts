import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { PlotSelection } from "@/lib/plotBoard";

/** Ce que le clavier peut faire sur le plateau de la trame. */
export interface PlotBoardKeyActions {
  selection: PlotSelection;
  /** Un parcours est affiché (il gère lui-même ← et →). */
  touring: boolean;
  undo: () => void;
  redo: () => void;
  /** Ctrl+B : ouvre ou ferme le panneau. */
  togglePanel: () => void;
  /** Échap : ferme ce qui est ouvert ; `false` s'il n'y avait rien à fermer. */
  escape: () => boolean;
  deleteEvent: (id: string) => void;
  deleteLink: (id: string) => void;
  /** Alt+flèche : déplace l'événement choisi d'un moment ou d'une trame. */
  nudge: (eventId: string, rows: number, columns: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitZoom: () => void;
}

/** Alt+flèche → [moments, trames]. */
const NUDGES: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/**
 * Raccourcis du plateau. Les annulations et Ctrl+B marchent aussi dans un
 * champ (sauf Ctrl+Z/Y, laissés au champ) ; le reste est ignoré pendant la
 * saisie.
 */
export function handlePlotBoardKey(event: ReactKeyboardEvent, actions: PlotBoardKeyActions): void {
  const el = event.target as HTMLElement;
  const typing = el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const { selection } = actions;

  if (mod && !typing && (key === "z" || key === "y")) {
    event.preventDefault();
    event.stopPropagation();
    if (key === "z" && !event.shiftKey) actions.undo();
    else actions.redo();
    return;
  }
  if (mod && key === "b") {
    event.preventDefault();
    actions.togglePanel();
    return;
  }
  if (event.key === "Escape") {
    if (actions.escape()) event.stopPropagation();
    return;
  }
  if (typing) return;
  if (actions.touring && (event.key === "ArrowRight" || event.key === "ArrowLeft")) return;
  if ((event.key === "Delete" || event.key === "Backspace") && selection) {
    if (selection.type === "event") {
      event.preventDefault();
      actions.deleteEvent(selection.id);
    } else if (selection.type === "link") {
      event.preventDefault();
      actions.deleteLink(selection.id);
    }
    return;
  }
  if (event.altKey && selection?.type === "event") {
    const delta = NUDGES[event.key];
    if (delta) {
      event.preventDefault();
      actions.nudge(selection.id, delta[0], delta[1]);
    }
    return;
  }
  if (mod || event.altKey) return;
  if (event.key === "+" || event.key === "=") {
    event.preventDefault();
    actions.zoomIn();
  } else if (event.key === "-" || event.key === "_") {
    event.preventDefault();
    actions.zoomOut();
  } else if (event.key === "0") {
    event.preventDefault();
    actions.fitZoom();
  }
}
