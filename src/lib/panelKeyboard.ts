/**
 * Clavier du panneau du milieu (fonctionnalités du module, personnages,
 * lieux, découpage, notes…), comme l'explorateur de Windows ou de VS Code :
 *
 * - Flèche bas / haut : élément suivant / précédent ;
 * - Début / Fin : premier / dernier élément ;
 * - Flèche droite / gauche, sur un élément d'arbre : déplie / replie
 *   (ou, déjà replié, remonte à l'élément parent) ;
 * - F2 : renomme l'élément, comme « Renommer » du clic droit ;
 * - Entrée ou Espace ouvre l'élément (comportement normal d'un bouton).
 *
 * Les éléments sont les boutons qui portent un texte (le nom d'une fiche,
 * d'une fonctionnalité) ; les petits boutons d'icône (déplier, « … »,
 * aide) sont sautés. Rien n'est fait dans un champ de saisie, un menu ou
 * une fenêtre, ni si un composant a déjà traité la touche.
 */

/** Clics droits simulés par F2 : la ligne ouvre « Renommer » au lieu de son menu (voir `PanelItemActions`). */
export const renameRequests = new WeakSet<Event>();

/** Demande à la ligne de se renommer ; faux si elle ne le propose pas. */
function requestRename(item: HTMLElement): boolean {
  const request = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  renameRequests.add(request);
  return !item.dispatchEvent(request);
}

const SKIP = 'input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"]';

/** Vrai si le bouton est affiché (ni masqué, ni dans une partie repliée). */
function visible(element: HTMLElement): boolean {
  if (element.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
  // jsdom ne calcule pas la mise en page : on ne filtre sur la taille que dans un vrai navigateur.
  return element.getClientRects().length > 0 || navigator.userAgent.includes("jsdom");
}

/** Éléments du panneau, dans l'ordre d'affichage. */
export function panelItems(panel: HTMLElement): HTMLButtonElement[] {
  return Array.from(panel.querySelectorAll<HTMLButtonElement>("button")).filter(
    (button) => !button.disabled && (button.textContent ?? "").trim() !== "" && visible(button),
  );
}

/**
 * Bouton « déplier / replier » d'un élément d'arbre : le petit bouton sans
 * texte placé avant son nom (le bouton « … », lui, est après).
 */
function toggleOf(treeItem: HTMLElement, item: HTMLElement): HTMLButtonElement | null {
  return (
    Array.from(treeItem.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) =>
        button !== item &&
        (button.textContent ?? "").trim() === "" &&
        button.closest('[role="treeitem"]') === treeItem &&
        Boolean(item.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_PRECEDING),
    ) ?? null
  );
}

function focusItem(item: HTMLElement | undefined) {
  if (!item) return;
  item.focus();
  item.scrollIntoView?.({ block: "nearest" });
}

/** Traite une touche dans le panneau ; vrai si elle a servi. */
/** Ce qu'il faut d'un événement clavier (natif ou de React). */
export type PanelKeyEvent = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "defaultPrevented"> & {
  target: EventTarget | null;
  /** Touche gardée enfoncée (répétition automatique). */
  repeat?: boolean;
};

/**
 * Flèche haut / bas gardée enfoncée : on part lentement, puis on accélère
 * peu à peu, doucement. Chaque pas raccourcit l'attente d'environ 6 %,
 * de 300 ms au départ jusqu'à 70 ms (atteint après une trentaine
 * d'éléments, soit environ 4 secondes). La répétition de Windows, trop
 * rapide d'emblée, est ignorée entre deux pas.
 */
export const REPEAT_START_MS = 300;
export const REPEAT_MIN_MS = 70;
const REPEAT_FACTOR = 0.94;

const repeatState = { last: 0, delay: REPEAT_START_MS };

/** Vrai si ce pas doit avoir lieu maintenant (sinon on attend le suivant). */
export function arrowStepDue(repeat: boolean, now: number): boolean {
  if (!repeat) {
    // Nouvel appui : on bouge tout de suite et la vitesse repart du début.
    repeatState.last = now;
    repeatState.delay = REPEAT_START_MS;
    return true;
  }
  if (now - repeatState.last < repeatState.delay) return false;
  repeatState.last = now;
  repeatState.delay = Math.max(REPEAT_MIN_MS, repeatState.delay * REPEAT_FACTOR);
  return true;
}

export function handlePanelKey(panel: HTMLElement, event: PanelKeyEvent): boolean {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target as HTMLElement;
  if (target.closest(SKIP)) return false;

  const items = panelItems(panel);
  if (items.length === 0) return false;
  const current = items.indexOf(target as HTMLButtonElement);
  const treeItem = target.closest<HTMLElement>('[role="treeitem"]');

  switch (event.key) {
    case "ArrowDown":
      if (!arrowStepDue(Boolean(event.repeat), performance.now())) return true;
      focusItem(items[current < 0 ? 0 : Math.min(items.length - 1, current + 1)]);
      return true;
    case "ArrowUp":
      if (!arrowStepDue(Boolean(event.repeat), performance.now())) return true;
      focusItem(items[current < 0 ? 0 : Math.max(0, current - 1)]);
      return true;
    case "F2":
      return current >= 0 && requestRename(target);
    case "Home":
      focusItem(items[0]);
      return true;
    case "End":
      focusItem(items[items.length - 1]);
      return true;
    case "ArrowRight":
    case "ArrowLeft": {
      if (!treeItem || current < 0) return false;
      const expanded = treeItem.getAttribute("aria-expanded");
      const opening = event.key === "ArrowRight";
      if (expanded === (opening ? "false" : "true")) {
        const toggle = toggleOf(treeItem, target);
        if (!toggle) return false;
        toggle.click();
        return true;
      }
      if (opening && expanded === "true") {
        // Déjà déplié : descend sur le premier enfant.
        focusItem(items[current + 1]);
        return true;
      }
      if (!opening) {
        // Replié ou sans enfants : remonte à l'élément parent (niveau inférieur juste au-dessus).
        const level = Number(treeItem.getAttribute("aria-level") ?? "1");
        for (let index = current - 1; index >= 0; index--) {
          const parent = items[index].closest<HTMLElement>('[role="treeitem"]');
          if (parent && Number(parent.getAttribute("aria-level") ?? "1") < level) {
            focusItem(items[index]);
            return true;
          }
        }
      }
      return false;
    }
    default:
      return false;
  }
}
