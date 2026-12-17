import { useEffect, useRef, type RefObject } from "react";

/**
 * Menu flottant (portail en `position: fixed`) attaché à un bouton : tant
 * qu'il est ouvert, il se ferme dès qu'on fait défiler la page (ou un
 * conteneur) ou qu'on redimensionne la fenêtre, au lieu de rester figé à
 * l'écran loin de son bouton. Le défilement à l'intérieur du menu lui-même
 * (longue liste) ne le ferme pas.
 */
export function useCloseOnScroll(open: boolean, panelRef: RefObject<HTMLElement | null>, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      closeRef.current();
    };
    const onResize = () => closeRef.current();
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
    };
  }, [open, panelRef]);
}
