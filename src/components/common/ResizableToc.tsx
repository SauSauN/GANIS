import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { readStored, writeStored } from "@/lib/storage";
import { cn } from "@/lib/utils";

const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 200;
const MAX_WIDTH = 560;
/** Pas de redimensionnement au clavier (px). */
const KEYBOARD_STEP = 16;

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));

/** Largeur d'un sommaire gardée sur l'appareil (`storageKey` : une par écran). */
export function readTocWidth(storageKey: string): number {
  const width = Number(readStored(storageKey) ?? DEFAULT_WIDTH);
  return Number.isFinite(width) ? clampWidth(width) : DEFAULT_WIDTH;
}

function resetBodyStyle() {
  document.body.style.removeProperty("cursor");
  document.body.style.removeProperty("user-select");
}

/**
 * Colonne du sommaire (manuscrit, lecture de l'histoire, lecture de la
 * trame). Son bord droit se tire pour l'élargir
 * ou la rétrécir, comme le panneau du milieu (`SideBar`) : double-clic pour
 * la largeur par défaut, flèches gauche et droite au clavier.
 */
export function ResizableToc({ label, storageKey, children }: { label: string; storageKey: string; children: ReactNode }) {
  const { t } = useTranslation("common");
  const [width, setWidth] = useState(() => readTocWidth(storageKey));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  // La colonne peut disparaître en plein glisser : le curseur est rétabli.
  useEffect(() => resetBodyStyle, []);

  function save(next: number) {
    const value = clampWidth(next);
    setWidth(value);
    writeStored(storageKey, String(value));
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Largeur à l'écran : sur une page étroite, elle est plus petite que celle gardée.
    drag.current = { startX: event.clientX, startWidth: event.currentTarget.parentElement?.offsetWidth ?? width };
    setDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current) setWidth(clampWidth(drag.current.startWidth + event.clientX - drag.current.startX));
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
    const next = { ArrowLeft: width - KEYBOARD_STEP, ArrowRight: width + KEYBOARD_STEP, Home: MIN_WIDTH, End: MAX_WIDTH }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    // Dans la lecture de la trame, ces touches passent aussi d'un événement à l'autre.
    event.stopPropagation();
    save(next);
  }

  return (
    <div className="relative flex max-w-1/2 shrink-0" style={{ width }}>
      <nav aria-label={label} className="min-w-0 flex-1 overflow-y-auto border-r bg-card/40 py-2">
        {children}
      </nav>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("resizeToc")}
        title={t("resizeToc")}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onDoubleClick={() => save(DEFAULT_WIDTH)}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none outline-none",
          "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-primary after:opacity-0 after:transition-opacity",
          "hover:after:opacity-100 focus-visible:after:opacity-100",
          dragging && "after:opacity-100",
        )}
      />
    </div>
  );
}
