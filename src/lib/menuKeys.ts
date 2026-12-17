/**
 * Clavier commun à tous les menus de GANIS : flèches haut / bas (en boucle),
 * Origine / Fin. Un seul comportement, quel que soit le menu.
 */

/** Choix d'un menu qu'on peut atteindre au clavier. */
export const MENU_ITEMS = ['[role="menuitem"]', '[role="menuitemcheckbox"]', '[role="menuitemradio"]']
  .map((role) => `${role}:not(:disabled):not([aria-disabled="true"])`)
  .join(", ");

/**
 * Déplace le focus dans le menu `container` selon la touche pressée.
 * Renvoie vrai si la touche a été traitée. Ne fait rien dans un champ de
 * saisie (les flèches y déplacent le curseur).
 */
export function moveMenuFocus(
  event: { key: string; target: EventTarget | null; preventDefault: () => void },
  container: HTMLElement | null,
  selector = MENU_ITEMS,
): boolean {
  if (!container || (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable='true']"))) return false;

  const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
  if (items.length === 0) return false;

  const current = items.indexOf(document.activeElement as HTMLElement);
  let next: number | null = null;

  if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === "ArrowUp") next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;

  if (next === null) return false;
  event.preventDefault();
  items[next].focus();
  return true;
}
