import { DisclosureIcon } from "@/components/common/DisclosureIcon";
import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarRange, ExternalLink, ListChecks } from "lucide-react";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { ExportMenu } from "@/components/novel/ExportMenu";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { PageShell } from "@/components/workspace/views/PageShell";
import { buildBreakdownDoc, buildScheduleDoc, dayOrNight, shootingSchedule, type BreakdownLabels, type BreakdownScene } from "@/lib/filmDocs";
import { structureNodeTabId } from "@/lib/structure";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSceneBreakdowns } from "@/stores/seriesStore";
import { useWorldEntries } from "@/stores/worldStore";
import { BREAKDOWN_FIELDS, type BreakdownField, type Project, type SceneBreakdown, type ScenePlace } from "@/types";
import { useFilmScript } from "./useFilmScript";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

const EMPTY: SceneBreakdown = { extras: "", props: "", costumes: "", makeup: "", vehicles: "", effects: "", sound: "", notes: "" };

interface FilmBreakdownViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Dépouillement du film : pour chaque scène, ce que la régie doit prévoir.
 * L'en-tête, les personnages et leur état, les objets et autres fiches du
 * monde liés à la scène viennent du reste du projet ; figurants,
 * accessoires, costumes, maquillage, véhicules, effets, son et notes
 * s'écrivent ici. Le plan de travail regroupe les scènes par décor et par
 * moment. Exports pour la régie.
 */
export function FilmBreakdownView({ project, feature, onOpenFeature }: FilmBreakdownViewProps) {
  const { t } = useTranslation(["series", "common"]);
  const script = useFilmScript(project);
  const { entries, numbers, times, headingOf, characters, locations, links, duration, loading } = script;
  const { breakdowns, damaged, error, reload, save } = useSceneBreakdowns(project.id);
  const items = useWorldEntries(project.id, "item").entries;
  const species = useWorldEntries(project.id, "species").entries;
  const factions = useWorldEntries(project.id, "faction").entries;
  const peoples = useWorldEntries(project.id, "people").entries;
  const magic = useWorldEntries(project.id, "magic").entries;
  const [tab, setTab] = useState<"scenes" | "schedule">("scenes");
  const [open, setOpen] = useState<string | null>(null);

  const scenes = useMemo<BreakdownScene[]>(() => {
    const worldName = (kind: string, id: string) => {
      const list = { item: items, species, faction: factions, people: peoples, magic }[kind] ?? [];
      return list.find((e) => e.id === id)?.name ?? null;
    };
    return entries.map((entry) => {
      const id = entry.scene.id;
      const castLinks = (links?.characters ?? []).filter((l) => l.nodeId === id);
      const speakers = new Set((script.byScene.get(id) ?? []).filter((b) => b.kind === "dialogue" && b.characterId).map((b) => b.characterId!));
      const castIds = [...new Set([...castLinks.map((l) => l.characterId), ...speakers])];
      const cast = castIds
        .map((cid) => ({ id: cid, name: script.characterName(cid), state: castLinks.find((l) => l.characterId === cid)?.state ?? "" }))
        .filter((c) => characters.some((x) => x.id === c.id));
      const worldEntries = (links?.entries ?? [])
        .filter((l) => l.nodeId === id)
        .map((l) => ({ kind: l.kind, name: worldName(l.kind, l.entryId) }))
        .filter((e): e is { kind: typeof e.kind; name: string } => e.name !== null);
      const locationId = entry.scene.sceneLocationId;
      return {
        sceneId: id,
        number: numbers.get(id) ?? "",
        heading: headingOf(entry.scene),
        place: entry.scene.scenePlace,
        time: entry.scene.sceneTime,
        locationId,
        location: (locationId && locations.find((l) => l.id === locationId)?.name) || "",
        minutes: times.get(id)?.minutes ?? 0,
        cast,
        entries: worldEntries,
        breakdown: breakdowns?.get(id) ?? EMPTY,
      };
    });
  }, [entries, numbers, times, headingOf, links, script, characters, locations, breakdowns, items, species, factions, peoples, magic]);

  const schedule = useMemo(() => shootingSchedule(scenes), [scenes]);

  const labels: BreakdownLabels = {
    subtitle: t("breakdown.subtitle"),
    scheduleSubtitle: t("breakdown.scheduleSubtitle"),
    fields: {
      ...(Object.fromEntries(BREAKDOWN_FIELDS.map((f) => [f, t(`breakdown.fields.${f}`)])) as Record<BreakdownField, string>),
      cast: t("breakdown.cast"),
      entries: t("breakdown.entries"),
      duration: t("breakdown.duration"),
    },
    place: (v: ScenePlace) => t(`place.${v}`),
    moment: (v) => t(`breakdown.moment.${v}`),
    noLocation: t("breakdown.noLocation"),
    scenes: t("breakdown.scenes"),
  };

  const ready = !loading && breakdowns !== null && scenes.length > 0;
  const toolbar = ready ? (
    <>
      <div className={SEGMENTED_GROUP} role="tablist" aria-label={feature.label}>
        {(["scenes", "schedule"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(SEGMENTED_ITEM, tab === id && SEGMENTED_ON)}
          >
            {id === "scenes" ? <ListChecks aria-hidden="true" /> : <CalendarRange aria-hidden="true" />}
            {t(`breakdown.tabs.${id}`)}
          </button>
        ))}
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        {tab === "scenes" ? t("breakdown.sceneCount", { count: scenes.length }) : t("breakdown.groupCount", { count: schedule.length })}
      </p>
      <div className="ml-auto">
        {tab === "scenes" ? (
          <ExportMenu
            label={t("breakdown.export")}
            dialogTitle={t("breakdown.exportTitle")}
            fileBase={`${project.name} — ${t("breakdown.subtitle")}`}
            build={() => buildBreakdownDoc(project, scenes, duration, labels)}
          />
        ) : (
          <ExportMenu
            label={t("breakdown.export")}
            dialogTitle={t("breakdown.exportScheduleTitle")}
            fileBase={`${project.name} — ${t("breakdown.scheduleSubtitle")}`}
            build={() => buildScheduleDoc(project, schedule, duration, labels)}
          />
        )}
      </div>
    </>
  ) : (
    <span className="h-8" />
  );

  return (
    <PageShell title={feature.label} toolbar={toolbar}>
      {error && !breakdowns ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button variant="outline" onClick={reload}>
            {t("common:actions.retry")}
          </Button>
        </div>
      ) : loading || !breakdowns ? (
        // Mêmes lignes que le dépouillement : flèche, numéro, en-tête et détail, durée, compte.
        <SkeletonStatus label={t("read.loading")} className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="flex min-h-20 items-center gap-3 px-4 py-3 text-sm">
              <Skeleton className="size-4 shrink-0 rounded" />
              <SkeletonLine className="w-10 shrink-0 font-mono" width="w-6" />
              <div className="min-w-0 flex-1">
                <SkeletonLine className="font-mono" width={widthAt(index)} />
                <SkeletonLine className="text-xs" width={widthAt(index + 3)} />
              </div>
              <Skeleton className="h-5 w-12 shrink-0 rounded-full" />
              <SkeletonLine className="w-16 shrink-0 justify-end" width="w-10" />
              <SkeletonLine className="w-16 shrink-0 justify-end text-xs" width="w-12" />
            </div>
          ))}
        </SkeletonStatus>
      ) : scenes.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{t("film.empty")}</p>
      ) : (
        <div className="space-y-5">
          {scenes.some((s) => damaged.has(s.sceneId)) && (
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {t("breakdown.damaged", {
                  scenes: scenes
                    .filter((s) => damaged.has(s.sceneId))
                    .map((s) => s.number)
                    .join(", "),
                })}
              </p>
              <UnreadableNotice />
            </div>
          )}
          {tab === "scenes" ? (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm" data-testid="breakdown-scenes">
              {scenes.map((s) => {
                const expanded = open === s.sceneId;
                const filled = BREAKDOWN_FIELDS.filter((f) => s.breakdown[f].trim()).length;
                return (
                  <li key={s.sceneId}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : s.sceneId)}
                      className="flex min-h-20 w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/40"
                    >
                      <DisclosureIcon open={expanded} />
                      <span className="w-10 shrink-0 font-mono font-semibold tabular-nums">{s.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono font-semibold">{s.heading}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {s.cast.map((c) => c.name).join(", ") || t("breakdown.noCast")}
                          {s.entries.length > 0 && ` · ${s.entries.map((e) => e.name).join(", ")}`}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-xs",
                          dayOrNight(s.time) === "night" ? "bg-slate-800 text-slate-100" : "bg-amber-100 text-amber-900",
                        )}
                      >
                        {t(`breakdown.moment.${dayOrNight(s.time)}`)}
                      </span>
                      <span className="w-16 shrink-0 text-right tabular-nums text-muted-foreground">{duration(s.minutes)}</span>
                      <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">{t("breakdown.filled", { count: filled })}</span>
                    </button>
                    {expanded && (
                      <BreakdownEditor
                        scene={s}
                        damaged={damaged.has(s.sceneId)}
                        onSave={(changes) => save(s.sceneId, changes)}
                        onOpen={() => onOpenFeature(structureNodeTabId(s.sceneId))}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="space-y-3" data-testid="shooting-schedule">
              <p className="text-sm text-muted-foreground">{t("breakdown.scheduleHint")}</p>
              {schedule.map((g) => (
                <section key={`${g.location}-${g.place}-${g.moment}`} className="rounded-xl border bg-card p-4 shadow-sm">
                  <h2 className="flex flex-wrap items-baseline gap-2 font-mono text-sm font-semibold">
                    <span>{[g.place ? t(`place.${g.place}`) : "", g.location || t("breakdown.noLocation")].filter(Boolean).join(" ").toUpperCase()}</span>
                    <span className="text-muted-foreground">— {t(`breakdown.moment.${g.moment}`).toUpperCase()}</span>
                    <span className="ml-auto font-sans font-normal tabular-nums text-muted-foreground">
                      {t("breakdown.groupMeta", { count: g.scenes.length, duration: duration(g.minutes) })}
                    </span>
                  </h2>
                  <p className="mt-2 text-sm">
                    <span className="font-medium">{t("breakdown.scenes")} : </span>
                    {g.scenes.map((s) => s.number).join(", ")}
                  </p>
                  {g.cast.length > 0 && (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{t("breakdown.cast")} : </span>
                      {g.cast.join(", ")}
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}

/** Champs du dépouillement d'une scène ; chacun s'enregistre quand on le quitte. */
function BreakdownEditor({
  scene,
  damaged,
  onSave,
  onOpen,
}: {
  scene: BreakdownScene;
  damaged: boolean;
  onSave: (changes: Partial<SceneBreakdown>) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation("series");
  const [draft, setDraft] = useState<SceneBreakdown>(scene.breakdown);
  useEffect(() => setDraft(scene.breakdown), [scene.breakdown]);

  function commit(field: BreakdownField) {
    if (draft[field] !== scene.breakdown[field]) onSave({ [field]: draft[field] });
  }

  return (
    <div className="space-y-4 border-t bg-muted/20 px-4 py-4 sm:px-12">
      {/* Ce que la scène contient déjà (lecture seule), séparé des champs à remplir. */}
      <div className="space-y-4 pb-2">
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{t("breakdown.cast")}</h3>
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onOpen}>
              <ExternalLink />
              {t("read.openScene")}
            </Button>
          </div>
          {scene.cast.length > 0 ? (
            <ul className="flex flex-wrap gap-3">
              {scene.cast.map((c) => (
                <li key={c.id} className="max-w-full min-w-0 rounded-lg border bg-background px-4 py-3 text-base">
                  <span className="block font-medium break-words">{c.name}</span>
                  {c.state && <span className="mt-0.5 block text-sm break-words text-muted-foreground">{c.state}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("breakdown.noCast")}</p>
          )}
        </section>
        {scene.entries.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("breakdown.entries")}</h3>
            <ul className="flex flex-wrap gap-3">
              {scene.entries.map((entry, index) => (
                <li key={`${entry.kind}-${index}`} className="max-w-full min-w-0 rounded-lg border bg-background px-4 py-3 text-base break-words">
                  {entry.name}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {BREAKDOWN_FIELDS.map((field) => (
          <label key={field} className="block space-y-1">
            <span className="text-xs font-medium">{t(`breakdown.fields.${field}`)}</span>
            <textarea
              rows={2}
              value={draft[field]}
              disabled={damaged}
              placeholder={t(`breakdown.placeholders.${field}`)}
              onChange={(e) => setDraft((d) => ({ ...d, [field]: e.target.value }))}
              onBlur={() => commit(field)}
              className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
