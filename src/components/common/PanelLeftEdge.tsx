import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { readStored, writeStored } from "@/lib/storage";
import { cn } from "@/lib/utils";

/** Pas de redimensionnement au clavier (px). */
const KEYBOARD_STEP = 16;

export interface PanelWidth {
  width: number;
  min: number;
  max: number;
  /** Largeur pendant le glisser (pas encore gardée). */
  preview: (width: number) => void;
  /** Largeur choisie, gardée sur l'appareil. */
  save: (width: number) => void;
}

/** Largeur d'un panneau ancré à droite, gardée sur l'appareil ; `min` est aussi la largeur par défaut. */
export function usePanelWidth(storageKey: string, min: number, max: number): PanelWidth {
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));
  const [width, setWidth] = useState(() => {
    const stored = Number(readStored(storageKey) ?? min);
    return Number.isFinite(stored) ? clamp(stored) : min;
  });
  return {
    width,
    min,
    max,
    preview: (next) => setWidth(clamp(next)),
    save: (next) => {
      setWidth(clamp(next));
      writeStored(storageKey, String(clamp(next)));
    },
  };
}

function resetBodyStyle() {
  document.body.style.removeProperty("cursor");
  document.body.style.removeProperty("user-select");
}

/**
 * Bord gauche d'un panneau ancré à droite (enfant direct du panneau, qui est
 * en `relative`) : se tire pour l'élargir ou le rétrécir. Double-clic :
 * largeur par défaut ; flèches gauche et droite, Origine et Fin au clavier.
 */
export function PanelLeftEdge({ panel }: { panel: PanelWidth }) {
  const { t } = useTranslation("common");
  const { width, min, max, preview, save } = panel;
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  // Le panneau peut se fermer en plein glisser : le curseur est rétabli.
  useEffect(() => resetBodyStyle, []);

  /** Largeur à l'écran : dans une fenêtre étroite, elle est plus petite que celle gardée. */
  const shownWidth = (handle: HTMLElement) => handle.parentElement?.offsetWidth ?? width;

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: shownWidth(event.currentTarget) };
    setDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current) preview(drag.current.startWidth + drag.current.startX - event.clientX);
  }

  function stopDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setDragging(false);
    resetBodyStyle();
    // Simple clic : rien n'a bougé, rien à garder.
    if (event.clientX !== current.startX) save(width);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const shown = shownWidth(event.currentTarget);
    const next = { ArrowLeft: shown + KEYBOARD_STEP, ArrowRight: shown - KEYBOARD_STEP, Home: min, End: max }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    save(next);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t("resizePanel")}
      title={t("resizePanel")}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onDoubleClick={() => save(min)}
      onKeyDown={onKeyDown}
      className={cn(
        "absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none",
        "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-primary after:opacity-0 after:transition-opacity",
        "hover:after:opacity-100 focus-visible:after:opacity-100",
        dragging && "after:opacity-100",
      )}
    />
  );
}
