import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { useVirtualizer, type Virtualizer } from "@tanstack/react-virtual";

/**
 * Au-delà de ce nombre de lignes, une liste ne crée que les lignes visibles
 * (et quelques-unes autour). En dessous, tout est affiché : rien ne change
 * pour un projet ordinaire.
 */
export const VIRTUAL_FROM = 300;

/** Premier parent qui défile verticalement (la page de l'onglet). */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

interface ListVirtualizerOptions {
  /** La liste elle-même : sa zone qui défile est trouvée à partir d'elle. */
  listRef: RefObject<HTMLElement | null>;
  count: number;
  enabled: boolean;
  estimateSize: (index: number) => number;
  getItemKey?: (index: number) => string | number;
  overscan?: number;
}

/**
 * Virtualisation d'une liste placée dans une page qui défile, avec du
 * contenu au-dessus (en-tête, filtres) : `scrollMargin` suit la distance
 * entre le haut de la page et le début de la liste.
 */
export function useListVirtualizer({ listRef, count, enabled, estimateSize, getItemKey, overscan = 6 }: ListVirtualizerOptions): {
  virtualizer: Virtualizer<HTMLElement, Element>;
  scrollMargin: number;
} {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!enabled || !list) return;
    const parent = scrollParent(list);
    setScroller(parent);
    if (!parent) return;
    const update = () => setScrollMargin(list.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop);
    update();
    // Ce qui est au-dessus change de hauteur, ou l'onglet redevient visible : la marge suit.
    const observer = new ResizeObserver(update);
    observer.observe(parent);
    if (parent.firstElementChild) observer.observe(parent.firstElementChild);
    return () => observer.disconnect();
  }, [enabled, listRef]);

  const virtualizer = useVirtualizer({
    count: enabled ? count : 0,
    enabled: enabled && scroller !== null,
    getScrollElement: () => scroller,
    estimateSize,
    getItemKey,
    overscan,
    scrollMargin,
  });
  return { virtualizer, scrollMargin };
}

/** Nombre de colonnes d'une grille `sm:grid-cols-2 xl:grid-cols-3 min-[112.5rem]:grid-cols-4`. */
function gridColumns(width: number): number {
  if (width >= 1800) return 4;
  if (width >= 1280) return 3;
  if (width >= 640) return 2;
  return 1;
}

/** Colonnes de la grille de cartes, selon la largeur de la fenêtre. */
export function useGridColumns(): number {
  const [columns, setColumns] = useState(() => gridColumns(window.innerWidth));
  useEffect(() => {
    const update = () => setColumns(gridColumns(window.innerWidth));
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return columns;
}
