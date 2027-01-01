import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Délai avant l'affichage au survol (ms), comme une infobulle du système. */
const HOVER_DELAY = 500;
/** Délai avant l'affichage au clavier (ms). */
const FOCUS_DELAY = 300;
/** Marge entre l'élément et l'infobulle, et avec les bords de la fenêtre (px). */
const GAP = 6;
/**
 * Au-delà de cette hauteur (px), la bulle suit la souris : au bord d'une
 * grande zone (courbe de tension…), elle serait loin de ce qu'on regarde.
 */
const TALL = 160;
/** Place laissée autour de la souris (px), pour ne pas cacher ce qu'elle montre. */
const POINTER_ROOM = 10;

interface Tip {
  text: string;
  anchor: DOMRect;
}

/**
 * Infobulles de GANIS pour tous les attributs `title` de l'application.
 *
 * Les infobulles natives du système n'apparaissent pas au clavier, ont un
 * délai variable et un style étranger à l'interface. Ce composant, monté une
 * fois, les remplace sans toucher aux écrans : au survol (souris) ou au
 * focus clavier d'un élément porteur d'un `title`, la même bulle s'affiche,
 * au style des `InfoTip`.
 *
 * Au survol, le `title` est retiré le temps de l'affichage (sinon le système
 * afficherait aussi le sien), puis remis. Au clavier, il reste en place : il
 * peut servir de nom accessible à un bouton icône.
 */
export function TitleTooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const pointer = useRef({ x: 0, y: 0 });
  /** Élément survolé ou focalisé, et son `title` retiré pendant le survol. */
  const current = useRef<{ element: HTMLElement; removed: string | null } | null>(null);

  useEffect(() => {
    function hide() {
      window.clearTimeout(timer.current);
      const active = current.current;
      // Remet le `title` retiré, sauf si l'écran en a posé un autre entre-temps.
      if (active?.removed !== null && active?.removed !== undefined && !active.element.hasAttribute("title")) {
        active.element.setAttribute("title", active.removed);
      }
      current.current = null;
      setTip(null);
    }

    function show(element: HTMLElement, fromPointer: boolean) {
      const text = element.getAttribute("title")?.trim();
      if (!text || current.current?.element === element) return;
      hide();

      current.current = { element, removed: fromPointer ? text : null };
      if (fromPointer) element.removeAttribute("title");

      timer.current = window.setTimeout(
        () => {
          if (current.current?.element !== element || !element.isConnected) return;
          const box = element.getBoundingClientRect();
          const { x, y } = pointer.current;
          const near = new DOMRect(x - POINTER_ROOM, y - POINTER_ROOM, 2 * POINTER_ROOM, 2 * POINTER_ROOM);
          setTip({ text, anchor: fromPointer && box.height > TALL ? near : box });
        },
        fromPointer ? HOVER_DELAY : FOCUS_DELAY,
      );
    }

    /** Position de la souris au moment où la bulle s'affiche. */
    function onPointerMove(event: PointerEvent) {
      pointer.current = { x: event.clientX, y: event.clientY };
    }

    function onPointerOver(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      onPointerMove(event);
      const element = (event.target as Element | null)?.closest?.<HTMLElement>("[title]");
      if (element) show(element, true);
    }

    function onPointerOut(event: PointerEvent) {
      const active = current.current?.element;
      if (active && !(event.relatedTarget instanceof Node && active.contains(event.relatedTarget))) hide();
    }

    function onFocusIn(event: FocusEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.matches?.(":focus-visible")) return;
      const element = target.closest<HTMLElement>("[title]");
      if (element) show(element, false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && current.current) hide();
    }

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);

    return () => {
      hide();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  if (!tip) return null;
  return createPortal(<TipBubble tip={tip} />, document.body);
}

/** La bulle : au-dessus de l'élément (ou de la souris, sur une grande zone), en dessous s'il n'y a pas la place, toujours dans la fenêtre. */
function TipBubble({ tip }: { tip: Tip }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const bubble = ref.current;
    if (!bubble) return;
    const { width, height } = bubble.getBoundingClientRect();
    const { anchor } = tip;
    const above = anchor.top - GAP - height;
    const top = above >= GAP ? above : Math.min(anchor.bottom + GAP, window.innerHeight - GAP - height);
    const left = Math.max(GAP, Math.min(anchor.left + anchor.width / 2 - width / 2, window.innerWidth - GAP - width));
    setPosition({ top, left });
  }, [tip]);

  return (
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none fixed z-(--z-tooltip) max-w-72 rounded-lg border bg-popover px-2.5 py-1.5 text-xs leading-5 whitespace-pre-line text-popover-foreground shadow-lg"
      style={position ? { top: position.top, left: position.left } : { top: -9999, left: -9999 }}
    >
      {tip.text}
    </div>
  );
}
