import { useCallback, useLayoutEffect, useRef } from "react";

/** Attribut des éléments qu'on peut déplacer dans une liste (leur clé). */
export const MOVE_KEY_ATTRIBUTE = "data-move-key";

const SLIDE_MS = 320;
const FLASH_MS = 1200;

/**
 * Déplacement visible d'un élément dans une liste (monter, descendre,
 * réordonner) : les éléments glissent jusqu'à leur nouvelle place, et celui
 * qu'on a déplacé s'éclaire un instant (`[data-moved]`, voir `index.css`),
 * pour qu'on le suive des yeux. Utilisé partout où GANIS réordonne.
 *
 * - Chaque élément porte `data-move-key={clé}` (`moveKey(clé)`), de préférence
 *   sur son cadre (le contour suit ses coins arrondis).
 * - `ref` va sur le conteneur de la liste.
 * - `capture(clé)` s'appelle juste avant le changement d'ordre (il peut être
 *   asynchrone : l'animation part quand le nouvel ordre s'affiche).
 * - `order` résume l'ordre affiché (les clés jointes, par exemple).
 */
export function useMoveAnimation<T extends HTMLElement = HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  const before = useRef<{ key: string; positions: Map<string, DOMRect> } | null>(null);

  const capture = useCallback((key: string) => {
    const positions = new Map<string, DOMRect>();
    for (const element of itemsIn(ref.current)) positions.set(element.getAttribute(MOVE_KEY_ATTRIBUTE) ?? "", element.getBoundingClientRect());
    before.current = { key, positions };
  }, []);

  useLayoutEffect(() => {
    const previous = before.current;
    if (!previous) return;
    before.current = null;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    for (const element of itemsIn(ref.current)) {
      const key = element.getAttribute(MOVE_KEY_ATTRIBUTE) ?? "";
      const from = previous.positions.get(key);
      const now = element.getBoundingClientRect();
      const dx = from ? from.left - now.left : 0;
      const dy = from ? from.top - now.top : 0;
      if ((dx || dy) && !still && element.animate) {
        element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: SLIDE_MS,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        });
      }
      if (key === previous.key) {
        element.removeAttribute("data-moved");
        void element.offsetWidth; // relance l'éclairage s'il tournait déjà
        element.setAttribute("data-moved", "");
        window.setTimeout(() => element.removeAttribute("data-moved"), FLASH_MS);
        element.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
      }
    }
  }, [order]);

  return { ref, capture };
}

/** Éléments de cette liste seulement, pas ceux d'une liste rangée dans l'un d'eux. */
function itemsIn(root: HTMLElement | null) {
  if (!root) return [];
  const selector = `[${MOVE_KEY_ATTRIBUTE}]`;
  const outer = root.closest(selector);
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((element) => element.parentElement?.closest(selector) === outer);
}

/** Props à poser sur un élément déplaçable. */
export function moveKey(key: string) {
  return { [MOVE_KEY_ATTRIBUTE]: key };
}
