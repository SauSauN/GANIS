import { useCallback, useLayoutEffect, useState, type RefObject } from "react";
import { EMPTY_WINDOW, HEAD, plotWindow, type PlotWindow } from "@/components/plot/geometry";

/**
 * Partie du plateau à dessiner : ce qui est à l'écran, plus une marge. Elle
 * avance par paliers, pour ne pas redessiner à chaque pixel de défilement.
 * `ready` : le plateau est affiché (la trame est chargée).
 */
export function usePlotWindow(scrollerRef: RefObject<HTMLDivElement | null>, ready: boolean) {
  const [shown, setShown] = useState<PlotWindow>(EMPTY_WINDOW);
  /** Hauteur visible du plateau : les moments la remplissent jusqu'en bas. */
  const [viewportHeight, setViewportHeight] = useState(0);

  const update = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const next = plotWindow({ left: scroller.scrollLeft, top: scroller.scrollTop, width: scroller.clientWidth, height: scroller.clientHeight - HEAD });
    setShown((prev) => (prev.left === next.left && prev.top === next.top && prev.right === next.right && prev.bottom === next.bottom ? prev : next));
    setViewportHeight(scroller.clientHeight);
  }, [scrollerRef]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !ready) return;
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [scrollerRef, ready, update]);

  return { shown, viewportHeight };
}
