import { useCallback, useRef, type RefObject } from "react";
import { GUTTER, HEAD } from "@/components/plot/geometry";

/** Glisser en cours sur le plateau : carte, lien en création ou trame. */
export type Drag =
  | { type: "move"; id: string; left: number; top: number; column: number; row: number; moved: boolean }
  | { type: "link"; from: string; x: number; y: number; over: string | null; slot: { column: number; row: number } | null }
  | { type: "lane"; id: string; dx: number; target: number; moved: boolean }
  | null;

/** Marge (px) près des bords du plateau où le glisser fait défiler. */
const EDGE = 56;

/** Vitesse de défilement près d'un bord (px par image, au plus 20). */
const speed = (distance: number) => Math.min(20, distance / 3 + 2);

/**
 * Position du pointeur pendant un glisser, et défilement automatique quand
 * il approche d'un bord du plateau. `apply` est rappelée après chaque pas
 * de défilement pour recalculer la position de ce qui est glissé.
 */
export function usePlotAutoScroll(scrollerRef: RefObject<HTMLDivElement | null>, stageRef: RefObject<HTMLDivElement | null>) {
  const pointer = useRef({ x: 0, y: 0 });
  const frame = useRef<number | null>(null);

  /** Pointeur, en coordonnées de la scène. */
  const stagePoint = useCallback(() => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: pointer.current.x - rect.left, y: pointer.current.y - rect.top };
  }, [stageRef]);

  const start = useCallback(
    (apply: () => void) => {
      const tick = () => {
        const scroller = scrollerRef.current;
        if (scroller) {
          const r = scroller.getBoundingClientRect();
          const p = pointer.current;
          let dx = 0;
          let dy = 0;
          if (p.y > r.bottom - EDGE) dy = speed(p.y - (r.bottom - EDGE));
          else if (p.y < r.top + HEAD + EDGE) dy = -speed(r.top + HEAD + EDGE - p.y);
          if (p.x > r.right - EDGE) dx = speed(p.x - (r.right - EDGE));
          else if (p.x < r.left + GUTTER + EDGE) dx = -speed(r.left + GUTTER + EDGE - p.x);
          if (dx || dy) {
            scroller.scrollLeft += dx;
            scroller.scrollTop += dy;
            apply();
          }
        }
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [scrollerRef],
  );

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  /** Vrai pendant le défilement automatique. */
  const running = useCallback(() => frame.current !== null, []);

  return { pointer, stagePoint, start, stop, running };
}
