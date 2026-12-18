import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { CalendarClock, X } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { YearInput } from "@/components/plot/YearInput";
import { Button } from "@/components/ui/button";
import { DEFAULT_YEAR, laneOf, momentNumber, type PlotData, type PlotEvent } from "@/lib/plot";
import { useCloseOnScroll } from "@/lib/useCloseOnScroll";
import { cn } from "@/lib/utils";

const FOCUS_RING = "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
const WIDTH = 480;

interface TimelineUndatedPanelProps {
  id: string;
  open: boolean;
  /** Bouton « N sans année » : le panneau s'ouvre juste dessous. */
  anchorRef: RefObject<HTMLElement | null>;
  data: PlotData;
  events: PlotEvent[];
  /** « 1er janvier 2000 » : où l'événement est placé en attendant. */
  defaultDate: string;
  onSelect: (eventId: string) => void;
  onYear: (eventId: string, year: number | null) => void;
  onClose: () => void;
}

/**
 * Événements sans année de la frise, dans un panneau flottant ouvert par le
 * bouton « N sans année » de la barre d'outils, au lieu d'une section sous
 * la frise : on corrige les années à part, sans pousser la frise.
 *
 * Se ferme avec Échap, la croix, un clic à l'extérieur ou un défilement de
 * l'écran ; il disparaît de lui-même quand le dernier événement a son année.
 */
export function TimelineUndatedPanel({ id, open, anchorRef, data, events, defaultDate, onSelect, onYear, onClose }: TimelineUndatedPanelProps) {
  const { t } = useTranslation("plot");
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const shown = open && events.length > 0;

  useLayoutEffect(() => {
    if (!shown || !anchorRef.current) {
      setPosition(null);
      return;
    }
    const button = anchorRef.current.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.min(Math.max(8, button.left), window.innerWidth - width - 8);
    const top = button.bottom + 6;
    setPosition({ top, left, width, maxHeight: Math.max(200, window.innerHeight - top - 16) });
    panelRef.current?.focus({ preventScroll: true });
  }, [shown, anchorRef]);

  useCloseOnScroll(shown, panelRef, onClose);

  useEffect(() => {
    if (!shown) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [shown, anchorRef, onClose]);

  if (!shown) return null;

  return createPortal(
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }}
      style={{ top: position?.top ?? -9999, left: position?.left ?? -9999, width: position?.width, maxHeight: position?.maxHeight }}
      className="fixed z-(--z-popover) flex flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg outline-none"
    >
      <div className="flex shrink-0 items-center gap-2 border-b py-2 pr-2 pl-4">
        <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <h2 id={`${id}-title`} className="min-w-0 flex-1 truncate text-sm font-semibold">
          {t("timeline.undated")}
        </h2>
        <InfoTip>{t("timeline.undatedInfo", { year: defaultDate })}</InfoTip>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t("timeline.hideUndated")} title={t("timeline.hideUndated")}>
          <X aria-hidden="true" />
        </Button>
      </div>

      <p className="shrink-0 px-4 pt-3 text-xs text-muted-foreground">{t("timeline.undatedHint", { year: defaultDate })}</p>
      <ul className="min-h-0 divide-y overflow-y-auto px-4 pt-1 pb-2">
        {events.map((event) => {
          const lane = laneOf(data, event.laneId);
          return (
            <li key={event.id} className="flex items-center gap-3 py-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: lane?.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onSelect(event.id)}
                  className={cn("block max-w-full truncate rounded-sm text-left text-sm font-medium hover:text-primary", FOCUS_RING)}
                >
                  {event.title || t("untitled")}
                </button>
                <span className="block truncate text-xs text-muted-foreground">
                  {lane?.name} · {t("board.moment", { number: momentNumber(event.row) })}
                </span>
              </span>
              <YearInput
                id={`timeline-undated-${event.id}`}
                value={event.year}
                placeholder={String(DEFAULT_YEAR)}
                aria-label={`${t("event.year")} : ${event.title || t("untitled")}`}
                onChange={(year) => onYear(event.id, year)}
                className="w-36 shrink-0"
              />
            </li>
          );
        })}
      </ul>
    </div>,
    document.body,
  );
}
