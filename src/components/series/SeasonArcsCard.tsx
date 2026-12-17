import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Waypoints } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { textOnColor } from "@/lib/colorTheme";
import { seasonArcGrid } from "@/lib/seasonArcs";
import { cn } from "@/lib/utils";
import { usePlotStore, useProjectPlot } from "@/stores/plotStore";
import type { StructureNode } from "@/types";

interface SeasonArcsCardProps {
  projectId: string;
  nodes: StructureNode[];
  episodeLevel: number;
  /** Saison montrée (`null` : épisodes hors saison). */
  seasonId: string | null;
  labelOf: (node: StructureNode) => string;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Arcs de la saison : une ligne par trame de la Trame, une colonne par
 * épisode ; une pastille quand la trame avance dans l'épisode (un événement
 * raconté dans une de ses scènes). Rien ne se crée ici : un clic ouvre
 * l'événement dans la lecture de la trame.
 */
export function SeasonArcsCard({ projectId, nodes, episodeLevel, seasonId, labelOf, onOpenFeature }: SeasonArcsCardProps) {
  const { t } = useTranslation("series");
  const { data } = useProjectPlot(projectId);
  const requestFocus = usePlotStore((s) => s.requestFocus);
  const grid = useMemo(() => (data ? seasonArcGrid(nodes, episodeLevel, data, seasonId) : null), [data, nodes, episodeLevel, seasonId]);

  if (!grid || grid.episodes.length === 0) return null;

  const show = (eventId: string) => {
    requestFocus(eventId);
    onOpenFeature("plot.reading");
  };

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-5 py-3">
        <h3 className="text-sm font-semibold">{t("arcs.title")}</h3>
        {grid.unplaced > 0 && <span className="text-xs text-muted-foreground">{t("arcs.unplaced", { count: grid.unplaced })}</span>}
        {/* Au-dessus, à droite : les trames se créent et se relient dans la Trame. */}
        <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => onOpenFeature("plot.board")}>
          <Waypoints />
          {t("arcs.openBoard")}
        </Button>
      </header>
      {grid.rows.length === 0 ? (
        <div className="p-5">
          <SheetTabEmpty icon={Waypoints} text={t("arcs.empty")} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="sticky left-0 bg-card px-5 py-3 text-left font-medium">{t("arcs.lane")}</th>
                {grid.episodes.map((episode, index) => (
                  <th key={episode.id} className="min-w-12 px-1 py-3 text-center font-medium tabular-nums" title={labelOf(episode)}>
                    {index + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {grid.rows.map(({ lane, cells, gaps }) => (
                <tr key={lane.id}>
                  <th scope="row" className="sticky left-0 max-w-56 bg-card px-5 py-2 text-left font-normal">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: lane.color }} aria-hidden="true" />
                      <span className={cn("truncate", lane.main && "font-medium")}>{lane.name}</span>
                    </span>
                    {gaps > 0 && <span className="block text-xs text-warning">{t("arcs.gaps", { count: gaps })}</span>}
                  </th>
                  {cells.map((events, index) => (
                    <td key={grid.episodes[index].id} className="px-1 py-2 text-center">
                      {events.length > 0 && (
                        <button
                          type="button"
                          onClick={() => show(events[0].id)}
                          title={`${labelOf(grid.episodes[index])} — ${events.map((event) => event.title.trim() || t("arcs.untitled")).join(" · ")}`}
                          className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums hover:opacity-80"
                          style={{ backgroundColor: lane.color, color: textOnColor(lane.color) }}
                        >
                          {events.length > 1 ? events.length : ""}
                          <span className="sr-only">{t("arcs.cell", { lane: lane.name, episode: labelOf(grid.episodes[index]), count: events.length })}</span>
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
