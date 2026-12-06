import { useRef, type ReactNode } from "react";

/**
 * Icône qui change selon un état (copier → copié, soleil → lune…) : la
 * nouvelle icône apparaît depuis un flou (`icon-swap`, `index.css`).
 * Pas d'animation au premier affichage, seulement quand `state` change.
 */
export function IconSwap({ state, children }: { state: string | number | boolean | null | undefined; children: ReactNode }) {
  const first = useRef(state);
  const changed = useRef(false);
  if (state !== first.current) changed.current = true;

  return (
    <span key={String(state)} aria-hidden className={changed.current ? "icon-swap" : "inline-flex"}>
      {children}
    </span>
  );
}
