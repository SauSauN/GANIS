import type { PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Plus } from "lucide-react";
import { inWindow, linkPath, rowsInWindow, rowTop, type Metrics, type PlotWindow } from "@/components/plot/geometry";
import type { PlotView } from "@/components/plot/PlotViewMenu";
import type { PlotLinks } from "@/components/plot/usePlotLinks";
import { doubleClickHint } from "@/lib/doubleClick";
import { momentNumber, type PlotData, type PlotEvent } from "@/lib/plot";
import type { PlotLane } from "@/lib/plotTypes";
import { cn } from "@/lib/utils";

/*
 * Parties du plateau de la trame (`PlotBoard`) : en-têtes des trames,
 * colonne des moments, noms des liens et débuts d'actes.
 */

type PlotLink = PlotData["links"][number];
type Geometry = { cx: number; cy: number; column: number; color: string };

interface LaneHeadersProps {
  lanes: PlotLane[];
  m: Metrics;
  links: PlotLinks;
  selectedLane: string | null;
  /** Trame en cours de glisser, et son décalage horizontal. */
  dragging: { id: string; dx: number } | null;
  onStartDrag: (event: ReactPointerEvent, laneId: string) => void;
  onRename: (laneId: string) => void;
  onSelect: (laneId: string) => void;
  onAdd: (laneId: string) => void;
}

/** En-têtes des trames : sélection, glisser pour réordonner, « + » pour ajouter un événement. */
export function PlotLaneHeaders({ lanes, m, links, selectedLane, dragging, onStartDrag, onRename, onSelect, onAdd }: LaneHeadersProps) {
  const { t } = useTranslation(["plot", "common"]);
  return (
    <>
      {lanes.map((lane, index) => {
        const isDragging = dragging?.id === lane.id;
        return (
          // En-tête de piste : un groupe (pas un bouton) qui contient le
          // bouton de sélection (toute la surface) et le bouton « + ».
          <div
            key={lane.id}
            role="group"
            aria-label={t("board.laneAria", { name: lane.name, index: index + 1 })}
            onPointerDown={(e) => !(e.target as Element).closest("[data-add]") && onStartDrag(e, lane.id)}
            onDoubleClick={(e) => !(e.target as Element).closest("[data-add]") && onRename(lane.id)}
            className={cn(
              "group relative flex shrink-0 cursor-pointer flex-col justify-center border-r border-border/60 pr-10 pl-6 select-none hover:bg-muted/50 has-[[data-select]:focus-visible]:ring-2 has-[[data-select]:focus-visible]:ring-ring has-[[data-select]:focus-visible]:ring-inset",
              lane.main && "bg-[color-mix(in_oklch,var(--lane)_10%,transparent)]",
              selectedLane === lane.id && "shadow-[inset_0_-3px_0_var(--lane)]",
              isDragging && "z-40 cursor-grabbing bg-card opacity-95 shadow-lg",
            )}
            style={{
              width: m.lane,
              borderTop: `${lane.main ? 6 : 4}px solid ${lane.color}`,
              ["--lane" as string]: lane.color,
              transform: isDragging ? `translateX(${dragging.dx}px)` : undefined,
            }}
            title={`${lane.main ? t("board.mainLane") : lane.characterId && links.characterName(lane.characterId) ? t("board.characterLane", { name: links.characterName(lane.characterId) }) : t("board.parallelLane")} · ${t("board.dragLane")} · ${doubleClickHint("renameLane")}`}
          >
            {/* Clavier : sélectionne la piste. À la souris, le clic est
              géré par le glisser (un clic sans déplacement sélectionne). */}
            <button
              type="button"
              data-select
              aria-pressed={selectedLane === lane.id}
              aria-label={t("board.laneAria", { name: lane.name, index: index + 1 })}
              onClick={(e) => e.detail === 0 && onSelect(lane.id)}
              className="absolute inset-0 outline-none"
            />
            <span
              className="absolute top-1/2 left-2 h-5 w-2.5 -translate-y-1/2 cursor-grab opacity-40 group-hover:opacity-90"
              aria-hidden="true"
              style={{ background: "radial-gradient(circle, currentColor 1.2px, transparent 1.6px) 0 0 / 5px 6px" }}
            />
            <span className={cn("truncate font-semibold", lane.main ? "text-[0.95rem]" : "text-sm")}>{lane.name || t("untitled")}</span>
            <button
              type="button"
              data-add
              onClick={() => onAdd(lane.id)}
              style={{ zIndex: 1 }}
              aria-label={t("board.addTo", { name: lane.name })}
              title={t("board.addTo", { name: lane.name })}
              className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/80 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
        );
      })}
    </>
  );
}

interface MomentsProps {
  /** Lignes affichées (passé narratif compris). */
  total: number;
  shown: PlotWindow;
  past: number;
  rowHeight: number;
  rowLabels: PlotData["rowLabels"];
  selectedRow: number | null;
  onSelect: (row: number) => void;
}

/** Numéros (et noms) des moments et repère du début de l'histoire, colonne de gauche. Le passé narratif a des numéros négatifs. */
export function PlotMoments({ total, shown, past, rowHeight, rowLabels, selectedRow, onSelect }: MomentsProps) {
  const { t } = useTranslation(["plot", "common"]);
  return (
    <>
      {rowsInWindow(shown, rowHeight, total).map((index) => {
        const row = index - past;
        const label = rowLabels[row];
        return (
          <button
            key={row}
            type="button"
            onClick={() => onSelect(row)}
            title={row < 0 ? t("board.pastMoment", { number: momentNumber(row) }) : t("board.moment", { number: momentNumber(row) })}
            className={cn(
              "absolute inset-x-0 flex flex-col items-center justify-center gap-0.5 px-1 text-center hover:bg-muted",
              row < 0 && "text-muted-foreground",
              selectedRow === row && "bg-muted shadow-[inset_3px_0_0_var(--foreground)]",
            )}
            style={{ top: index * rowHeight, height: rowHeight }}
          >
            <span className="text-sm font-semibold tabular-nums">{momentNumber(row)}</span>
            {label && <span className="line-clamp-2 text-xs leading-tight break-words text-muted-foreground">{label}</span>}
          </button>
        );
      })}
      {/* Début de l'histoire principale (le passé narratif est au-dessus) :
        une flèche du côté du temps, jamais sur les trames ; le texte au survol. */}
      <span
        role="img"
        aria-label={t("board.storyStart")}
        className="absolute right-0.5 z-[1] flex size-5 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm select-none"
        style={{ top: past * rowHeight }}
        title={`${t("board.storyStart")} — ${t("board.storyStartHint")}`}
      >
        <ArrowRight className="size-3" strokeWidth={3} aria-hidden="true" />
      </span>
    </>
  );
}

interface OverlayProps {
  data: PlotData;
  eventById: Map<string, PlotEvent>;
  shown: PlotWindow;
  view: PlotView;
  m: Metrics;
  selectedLink: string | null;
  geometryOf: (event: PlotEvent) => Geometry | null;
  /** Lien estompé (hors du focus ou du filtre). */
  linkDimmed: (link: PlotLink, a: PlotEvent | undefined, b: PlotEvent | undefined) => boolean;
  onSelectLink: (linkId: string) => void;
  onSelectRow: (row: number) => void;
}

/** Noms des liens et débuts d'actes, par-dessus la scène. */
export function PlotBoardOverlay({ data, eventById, shown, view, m, selectedLink, geometryOf, linkDimmed, onSelectLink, onSelectRow }: OverlayProps) {
  const { t } = useTranslation(["plot", "common"]);
  return (
    <div className="pointer-events-none absolute inset-0 z-[3]">
      {view.labels &&
        data.links.map((link) => {
          if (!view.kinds[link.kind] || !link.label) return null;
          const a = eventById.get(link.from);
          const b = eventById.get(link.to);
          const ga = a && geometryOf(a);
          const gb = b && geometryOf(b);
          if (!ga || !gb) return null;
          const path = linkPath(m, ga, gb);
          if (!inWindow(shown, path.mx, path.my, path.mx, path.my)) return null;
          const selected = selectedLink === link.id;
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => onSelectLink(link.id)}
              title={link.label}
              className={cn(
                "pointer-events-auto absolute max-w-[150px] truncate rounded-full select-none border-[1.5px] bg-card px-2 text-xs leading-[1.55] font-medium shadow-sm transition-opacity",
                path.sameColumn ? "-translate-y-1/2" : "-translate-x-1/2 -translate-y-1/2",
                linkDimmed(link, a, b) && "opacity-20",
                selected && "text-white",
              )}
              style={{ left: path.mx, top: path.my, borderColor: ga.color, backgroundColor: selected ? ga.color : undefined }}
            >
              {link.label}
            </button>
          );
        })}
      {Object.entries(data.acts).map(([row, act]) => (
        <button
          key={row}
          type="button"
          onClick={() => onSelectRow(Number(row))}
          title={t("board.actHint")}
          className="pointer-events-auto absolute left-2 max-w-[260px] truncate rounded-b bg-foreground px-2.5 py-0.5 text-xs font-semibold text-background"
          style={{ top: rowTop(m, Number(row)) }}
        >
          {act}
        </button>
      ))}
    </div>
  );
}
