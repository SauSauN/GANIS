import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChartNoAxesColumn, Clapperboard, Flag, MessageCircle, Waypoints } from "lucide-react";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { PageShell } from "@/components/workspace/views/PageShell";
import { goalPercent } from "@/lib/novel";
import {
  EPISODE_STATUS_COLORS,
  episodeProgress,
  episodeStatusOf,
  formatMinutes,
  isFilmProject,
  isOverdue,
  seriesLevels,
  type EpisodeProgress,
} from "@/lib/series";
import { structureNodeTabId } from "@/lib/structure";
import { readStored, writeStored } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { useFilmDetails, useSeriesBlocks } from "@/stores/seriesStore";
import { FilmDetailsCard } from "./FilmDetailsCard";
import { FilmDossierExport } from "./FilmDossierExport";
import { FilmProgressExtras } from "./FilmProgressExtras";
import { SeasonArcsCard } from "./SeasonArcsCard";
import { SeriesBibleExport } from "./SeriesBibleExport";
import { saveEpisodeFields } from "@/stores/nodeFields";
import { EPISODE_STATUSES, type EpisodeStatus, type Project, type StructureNode } from "@/types";
import { SkeletonStats } from "@/components/ui/skeleton";

interface SeriesProgressViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/** Onglets du Suivi du film : la fiche à remplir, l'avancement par acte, le rythme (repères, temps de parole). */
const FILM_TABS = [
  { id: "details", icon: Clapperboard },
  { id: "progress", icon: ChartNoAxesColumn },
  { id: "rhythm", icon: Flag },
] as const;
/** Onglets du Suivi des épisodes : l'avancement par saison, les arcs, le temps de parole. */
const SERIES_TABS = [
  { id: "episodes", icon: ChartNoAxesColumn },
  { id: "arcs", icon: Waypoints },
  { id: "speaking", icon: MessageCircle },
] as const;
type ProgressTab = (typeof FILM_TABS | typeof SERIES_TABS)[number]["id"];

/**
 * Trois onglets ; le dernier ouvert est gardé, par projet.
 *
 * Suivi des épisodes :
 * - les épisodes : statut (modifiable ici), scénariste, scènes écrites,
 *   durée estimée par rapport à la durée visée, saison par saison ;
 * - les arcs : les trames, épisode par épisode, saison par saison ;
 * - le temps de parole par personnage sur toute la série.
 *
 * Suivi du film :
 * - la fiche du film (logline, durée visée, scénariste, pitch, intention) ;
 * - l'avancement : durée estimée par rapport à la durée visée, puis chaque
 *   acte avec sa durée et sa part du film (un acte trop long se voit), et
 *   ses séquences avec leur statut ;
 * - le rythme : repères de structure et temps de parole par personnage.
 */
export function SeriesProgressView({ project, feature, onOpenFeature }: SeriesProgressViewProps) {
  const { t } = useTranslation("series");
  const { structure, labelOf } = useProjectStructure(project.id);
  const { blocks, error } = useSeriesBlocks(project.id);
  const film = isFilmProject(project);
  const { film: details, save: saveDetails } = useFilmDetails(project.id, film);

  const tabs = film ? FILM_TABS : SERIES_TABS;
  const tabKey = `ganis.${film ? "film" : "series"}.progressTab:${project.id}`;
  const [tab, setTab] = useState<ProgressTab>(() => tabs.find((item) => item.id === readStored(tabKey))?.id ?? tabs[0].id);
  function chooseTab(id: ProgressTab) {
    setTab(id);
    writeStored(tabKey, id);
  }

  const levelCount = structure?.levels.length ?? 0;
  const progress = useMemo(() => (structure && blocks ? episodeProgress(structure.nodes, levelCount, blocks) : []), [structure, levelCount, blocks]);

  // Épisodes regroupés par saison (niveau juste au-dessus).
  const seasons = useMemo(() => {
    if (!structure) return [];
    const seasonLevel = seriesLevels(levelCount).episode - 1;
    const byId = new Map(structure.nodes.map((n) => [n.id, n]));
    const seasonOf = (node: StructureNode): StructureNode | null => {
      let current = node.parentId ? byId.get(node.parentId) : undefined;
      while (current && current.level > seasonLevel) current = current.parentId ? byId.get(current.parentId) : undefined;
      return seasonLevel >= 0 && current?.level === seasonLevel ? current : null;
    };
    const groups: Array<{ season: StructureNode | null; episodes: EpisodeProgress[] }> = [];
    for (const item of progress) {
      const season = seasonOf(item.episode);
      const last = groups[groups.length - 1];
      if (last && last.season?.id === season?.id) last.episodes.push(item);
      else groups.push({ season, episodes: [item] });
    }
    return groups;
  }, [structure, levelCount, progress]);

  const duration = (minutes: number) =>
    formatMinutes(minutes, {
      lessThanOne: t("duration.lessThanOne"),
      minutes: (n) => t("duration.minutes", { count: n }),
      hours: (h, m) => t("duration.hours", { hours: h, minutes: m }),
    });

  const totals0 = progress.reduce(
    (sum, p) => ({
      minutes: sum.minutes + p.minutes,
      goal: sum.goal + (p.episode.runtimeGoal ?? 0),
      scenes: sum.scenes + p.scenes,
      written: sum.written + p.writtenScenes,
      final: sum.final + (episodeStatusOf(p.episode) === "final" ? 1 : 0),
    }),
    { minutes: 0, goal: 0, scenes: 0, written: 0, final: 0 },
  );
  // Film : la durée visée est celle du film entier, pas la somme des séquences.
  const totals = film ? { ...totals0, goal: details?.runtimeGoal ?? 0 } : totals0;

  const setStatus = (episode: StructureNode, status: EpisodeStatus) => saveEpisodeFields(project.id, episode, { episodeStatus: status });

  const toolbar = (
    <>
      <div className={SEGMENTED_GROUP} role="tablist" aria-label={feature.label}>
        {tabs.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => chooseTab(id)}
            className={cn(SEGMENTED_ITEM, tab === id && SEGMENTED_ON)}
          >
            <Icon aria-hidden="true" />
            {t(`progress.tabs.${id}`)}
          </button>
        ))}
      </div>
      <div className="ml-auto">{film ? <FilmDossierExport project={project} /> : <SeriesBibleExport project={project} />}</div>
    </>
  );

  return (
    <PageShell title={feature.label} toolbar={toolbar}>
      {tab === "details" ? (
        <FilmDetailsCard details={details} onSave={saveDetails} />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {t("progress.failed")}
        </p>
      ) : !structure || !blocks ? (
        <SkeletonStats label={t("progress.loading")} title />
      ) : progress.length === 0 && !film ? (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{t("progress.empty")}</p>
      ) : (
        <div className="space-y-6">
          {film && progress.length === 0 && (
            <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{t("film.progressEmpty")}</p>
          )}
          {/* Film : repères et temps de parole ; série : temps de parole seul. */}
          {progress.length > 0 && (tab === "rhythm" || tab === "speaking") && <FilmProgressExtras project={project} />}
          {/* Série : les intrigues de la Trame, épisode par épisode. */}
          {tab === "arcs" &&
            seasons.map((group) => (
              <SeasonArcsCard
                key={group.season?.id ?? "none"}
                projectId={project.id}
                nodes={structure.nodes}
                episodeLevel={seriesLevels(levelCount).episode}
                seasonId={group.season?.id ?? null}
                title={group.season ? labelOf(group.season) : t("progress.noSeason")}
                labelOf={labelOf}
                onOpenFeature={onOpenFeature}
              />
            ))}
          {progress.length > 0 && (tab === "progress" || tab === "episodes") && (
            <>
              {/* Totaux */}
              <section className="grid gap-4 rounded-xl border bg-card p-5 shadow-sm sm:grid-cols-3">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">
                    {film ? t("film.sequences", { count: progress.length }) : t("progress.episodes", { count: progress.length })}
                  </p>
                  <p className="text-3xl font-semibold tabular-nums">
                    {totals.final}
                    <span className="text-lg font-normal text-muted-foreground"> / {progress.length}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{t("progress.final")}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">{t("progress.totalDuration")}</p>
                  <p className="text-3xl font-semibold tabular-nums">
                    {duration(totals.minutes)}
                    {totals.goal > 0 && <span className="text-lg font-normal text-muted-foreground"> / {duration(totals.goal)}</span>}
                  </p>
                  {totals.goal > 0 && <ProgressBar percent={goalPercent(totals.minutes, totals.goal) ?? 0} className="h-2 max-w-60" />}
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">{t("progress.scenesWritten")}</p>
                  <p className="text-3xl font-semibold tabular-nums">
                    {totals.written}
                    <span className="text-lg font-normal text-muted-foreground"> / {totals.scenes}</span>
                  </p>
                  {totals.scenes > 0 && <ProgressBar percent={goalPercent(totals.written, totals.scenes) ?? 0} className="h-2 max-w-60" />}
                </div>
              </section>

              {/* Épisodes par saison */}
              {seasons.map((group) => {
                const minutes = group.episodes.reduce((sum, p) => sum + p.minutes, 0);
                const label = group.season ? labelOf(group.season) : film ? t("film.noAct") : t("progress.noSeason");
                const share = totals.minutes > 0 ? Math.round((minutes / totals.minutes) * 100) : 0;
                return (
                  <section key={group.season?.id ?? "none"} className="space-y-3 pt-2">
                    {/* Titre au-dessus du tableau, pas dedans : nom à gauche, durée à droite. */}
                    <header className="flex items-baseline justify-between gap-4 px-1">
                      <h2 className="min-w-0 truncate text-lg font-semibold" title={label}>
                        {label}
                      </h2>
                      <p className="shrink-0 text-sm text-muted-foreground tabular-nums">
                        {film ? t("film.act", { duration: duration(minutes), share }) : duration(minutes)}
                      </p>
                    </header>
                    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
                      {/* Colonnes fixes : alignées d'un acte (ou d'une saison) à l'autre. */}
                      <table className={cn("w-full table-fixed text-sm", film ? "min-w-[40rem]" : "min-w-[56rem]")}>
                        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                          <tr className="border-b">
                            <th className="px-5 py-4 font-medium">{film ? t("film.sequence") : t("progress.columns.episode")}</th>
                            <th className={cn("px-3 py-4 font-medium", film ? "w-44" : "w-38")}>{t("progress.columns.status")}</th>
                            {!film && <th className="w-30 px-3 py-4 font-medium">{t("progress.columns.writer")}</th>}
                            <th className={cn("px-3 py-4 text-right font-medium", film ? "w-28" : "w-20")}>{t("progress.columns.scenes")}</th>
                            <th className={cn("py-4 text-right font-medium", film ? "w-32 px-5" : "w-26 px-3")}>{t("progress.columns.duration")}</th>
                            {!film && <th className="w-26 px-3 py-4 text-right font-medium">{t("progress.columns.goal")}</th>}
                            {!film && <th className="w-34 px-5 py-4 text-right font-medium">{t("progress.columns.due")}</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {group.episodes.map((p) => {
                            const status = episodeStatusOf(p.episode);
                            const over = p.episode.runtimeGoal !== null && p.minutes > p.episode.runtimeGoal * 1.1;
                            return (
                              <tr key={p.episode.id} className="h-17.5 border-b last:border-0 hover:bg-muted/40">
                                <td className="px-5 py-2">
                                  <button
                                    type="button"
                                    className="block max-w-full truncate text-left font-medium hover:underline"
                                    title={labelOf(p.episode)}
                                    onClick={() => onOpenFeature(structureNodeTabId(p.episode.id))}
                                  >
                                    {labelOf(p.episode)}
                                  </button>
                                </td>
                                <td className="px-3 py-2">
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className="size-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: EPISODE_STATUS_COLORS[status] }}
                                      aria-hidden="true"
                                    />
                                    <select
                                      aria-label={t("progress.columns.status")}
                                      value={status}
                                      onChange={(e) => setStatus(p.episode, e.target.value as EpisodeStatus)}
                                      className="h-7 rounded-lg border-transparent bg-transparent pr-6 text-sm outline-none hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                                    >
                                      {EPISODE_STATUSES.map((s) => (
                                        <option key={s} value={s}>
                                          {t(`status.${s}`)}
                                        </option>
                                      ))}
                                    </select>
                                  </span>
                                </td>
                                {!film && (
                                  <td className="truncate px-3 py-2 text-muted-foreground" title={p.episode.writer || undefined}>
                                    {p.episode.writer || "—"}
                                  </td>
                                )}
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {p.writtenScenes} / {p.scenes}
                                </td>
                                <td className={film ? "px-5 py-2 text-right tabular-nums" : "px-3 py-2 text-right tabular-nums"}>
                                  <span className="inline-flex items-center gap-1">
                                    {over && <AlertTriangle className="size-3.5 text-warning" aria-label={t("progress.overGoal")} />}
                                    {duration(p.minutes)}
                                  </span>
                                </td>
                                {!film && (
                                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                                    {p.episode.runtimeGoal ? duration(p.episode.runtimeGoal) : "—"}
                                  </td>
                                )}
                                {!film && (
                                  <td
                                    className={cn(
                                      "px-5 py-2 text-right tabular-nums",
                                      isOverdue(p.episode) ? "font-medium text-destructive" : "text-muted-foreground",
                                    )}
                                  >
                                    {/* Retard signalé aussi par une icône (pas seulement le rouge, WCAG 1.4.1). */}
                                    {isOverdue(p.episode) && (
                                      <AlertTriangle className="mr-1.5 inline size-3.5 -translate-y-px" aria-hidden="true">
                                        <title>{t("episode.overdue")}</title>
                                      </AlertTriangle>
                                    )}
                                    {p.episode.dueDate ? new Date(`${p.episode.dueDate}T00:00:00`).toLocaleDateString() : "—"}
                                    {isOverdue(p.episode) && <span className="sr-only"> — {t("episode.overdue")}</span>}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </>
          )}
        </div>
      )}
    </PageShell>
  );
}
