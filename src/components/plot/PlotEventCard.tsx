import type { PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { StatusMark, statusProgress } from "@/components/common/StatusMark";
import type { Metrics } from "@/components/plot/geometry";
import { InlineTitle } from "@/components/plot/InlineTitle";
import type { PlotLinks } from "@/components/plot/usePlotLinks";
import { textOnColor } from "@/lib/colorTheme";
import { momentNumber, STATUS_COLORS, STATUS_ORDER, type PlotEvent } from "@/lib/plot";
import type { PlotLane } from "@/lib/plotTypes";
import { cn } from "@/lib/utils";

interface PlotEventCardProps {
  event: PlotEvent;
  lane: PlotLane;
  m: Metrics;
  /** Coin haut-gauche de la carte sur la scène. */
  origin: { left: number; top: number };
  links: PlotLinks;
  selected: boolean;
  dimmed: boolean;
  /** Carte en cours de déplacement. */
  dragging: boolean;
  /** Carte visée par un lien en cours de création. */
  linkTarget: boolean;
  /** Carte d'où part un lien en cours de création. */
  linkSource: boolean;
  /** Titre en cours de modification. */
  editing: boolean;
  showNote: boolean;
  onStartMove: (event: ReactPointerEvent) => void;
  onStartLink: (event: ReactPointerEvent) => void;
  onSelect: () => void;
  /** Double clic : ouvre le panneau pour modifier l'événement. */
  onOpen: () => void;
  /** F2 : renomme directement sur la carte. */
  onEdit: () => void;
  /** Fin de la modification du titre (`null` : annulée). */
  onTitleDone: (value: string | null) => void;
}

/**
 * Carte d'un événement sur le plateau : titre, note, personnages, lieu,
 * état, pivot, élément du découpage et poignée de lien (glisser vers une
 * autre carte ou une case vide).
 */
export function PlotEventCard({
  event,
  lane,
  m,
  origin,
  links,
  selected,
  dimmed,
  dragging,
  linkTarget,
  linkSource,
  editing,
  showNote,
  onStartMove,
  onStartLink,
  onSelect,
  onOpen,
  onEdit,
  onTitleDone,
}: PlotEventCardProps) {
  const { t } = useTranslation(["plot", "common"]);
  const people = event.characterIds.map((id) => ({ id, name: links.characterName(id) })).filter((p) => p.name);
  const pov = event.povId ? links.characterName(event.povId) : null;
  const place = event.locationId ? links.locationName(event.locationId) : null;
  const node = event.nodeId ? links.nodeLabel(event.nodeId) : null;
  const small = Math.max(9, 12 * m.zoom);

  return (
    <div
      data-event={event.id}
      // Pendant la modification du titre, la carte contient un
      // champ : elle cesse alors d'être un bouton.
      role={editing ? "group" : "button"}
      tabIndex={editing ? undefined : 0}
      aria-pressed={editing ? undefined : selected}
      aria-label={t("board.eventAria", {
        title: event.title || t("untitled"),
        lane: lane.name,
        moment: momentNumber(event.row),
        status: t(`status.${event.status}`),
      })}
      title={event.note || undefined}
      onPointerDown={(e) => {
        if ((e.target as Element).closest("[data-handle]") || (e.target as Element).closest("textarea")) return;
        onStartMove(e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        // Dans le titre en cours de saisie, un double clic choisit un mot ;
        // sur la poignée, il ne fait que préparer un lien.
        if (!(e.target as Element).closest("textarea, [data-handle]")) onOpen();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        } else if (e.key === "F2") {
          e.preventDefault();
          onEdit();
        }
      }}
      className={cn(
        "group/card absolute z-[2] cursor-grab touch-none overflow-visible rounded-md border bg-card shadow-sm transition-[opacity,box-shadow] select-none hover:border-[var(--lane)] focus-visible:outline-none",
        lane.main && "bg-[color-mix(in_oklch,var(--lane)_6%,var(--card))]",
        selected && "outline-[2.5px] outline-offset-2 outline-[var(--lane)] outline-solid",
        dimmed && !selected && "opacity-25",
        dragging && "z-30 cursor-grabbing shadow-xl transition-none",
        linkTarget && "outline-[3px] outline-offset-[3px] outline-primary outline-solid",
      )}
      style={{
        ...origin,
        width: m.node,
        height: m.nodeHeight,
        borderLeft: `${Math.max(3, Math.round((lane.main ? 8 : 6) * m.zoom))}px solid ${lane.color}`,
        padding: `${7 * m.zoom}px ${9 * m.zoom}px ${6 * m.zoom}px ${11 * m.zoom}px`,
        ["--lane" as string]: lane.color,
      }}
    >
      {editing ? (
        <InlineTitle initial={event.title} fontSize={Math.max(9, 13.5 * m.zoom)} label={t("board.editTitle")} onDone={onTitleDone} />
      ) : (
        <p className={cn("leading-tight font-semibold", m.zoom < 0.75 ? "line-clamp-3" : "line-clamp-2")} style={{ fontSize: Math.max(9, 13.5 * m.zoom) }}>
          {event.title || t("untitled")}
        </p>
      )}
      {showNote && m.zoom >= 0.75 && event.note && (
        <p className="mt-0.5 truncate text-muted-foreground" style={{ fontSize: small }}>
          {event.note}
        </p>
      )}
      {m.zoom >= 0.75 && (
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-muted-foreground" style={{ fontSize: small }}>
          <StatusMark
            className="size-[0.4375rem]"
            color={STATUS_COLORS[event.status]}
            progress={statusProgress(STATUS_ORDER, event.status)}
            label={t(`status.${event.status}`)}
          />
          <span className="min-w-0 truncate">
            {pov && <b className="font-semibold text-foreground">{pov}</b>}
            {people
              .filter((p) => p.id !== event.povId)
              .map((p, i) => (
                <span key={p.id}>
                  {pov || i > 0 ? ", " : ""}
                  {p.name}
                </span>
              ))}
            {place && <i className="opacity-90"> {place}</i>}
            {!pov && !people.length && !place && (node ?? t(`status.${event.status}`))}
          </span>
        </p>
      )}
      {event.pivot && (
        <span
          className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full border-2 border-background text-[0.6rem]"
          style={{ backgroundColor: lane.color, color: textOnColor(lane.color) }}
          title={t("board.pivot")}
        >
          ◆
        </span>
      )}
      {node && m.zoom >= 0.75 && (pov || people.length > 0 || place) && (
        <span
          className="absolute -bottom-2 left-2 max-w-[70%] truncate rounded-full border bg-background px-1.5 leading-4 text-muted-foreground"
          style={{ fontSize: small }}
          title={node}
        >
          {node}
        </span>
      )}
      <span
        data-handle
        onPointerDown={onStartLink}
        title={t("board.handle")}
        className={cn(
          "absolute top-1/2 -right-2.5 size-[1.125rem] -translate-y-1/2 cursor-crosshair touch-none rounded-full border-[2.5px] border-card opacity-0 transition-opacity group-hover/card:opacity-100 after:absolute after:-inset-2",
          (selected || linkSource) && "opacity-100",
        )}
        style={{ backgroundColor: lane.color }}
      />
    </div>
  );
}
