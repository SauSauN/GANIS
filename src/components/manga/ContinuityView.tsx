import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, ChevronRight, Clock, History, MapPin, MessageSquare } from "lucide-react";
import { ContinuityLevelSelect, ContinuityModeSwitch, type ContinuityMode } from "@/components/structure/ContinuityControls";
import { PresenceTable } from "@/components/structure/PresenceTable";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { PageShell } from "@/components/workspace/views/PageShell";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { fullName } from "@/lib/characters";
import { panelPresences, presenceTable } from "@/lib/continuity";
import { mangaLevels, pagesInOrder, panelsByPage } from "@/lib/manga";
import { structureNodeTabId } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { useProjectCharacters } from "@/stores/characterStore";
import { useProjectLocations } from "@/stores/locationStore";
import { useScriptPanels } from "@/stores/mangaStore";
import type { Project, Rhythm } from "@/types";

interface ContinuityViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Continuité : toutes les cases où apparaît un personnage, dans l'ordre de
 * lecture, avec le lieu, le moment et la fonction de la page. Un état qui change d'une
 * case à l'autre est signalé : c'est là que naissent les incohérences.
 */
export function ContinuityView({ project, feature, onOpenFeature }: ContinuityViewProps) {
  const { t } = useTranslation(["manga", "structure"]);
  const { structure, labelOf, levels } = useProjectStructure(project.id);
  const [tab, setTab] = useState<ContinuityMode>("path");
  const [level, setLevel] = useState<number | null>(null);
  const { panels, error: panelsError } = useScriptPanels(project.id);
  const { characters } = useProjectCharacters(project.id);
  const { locations } = useProjectLocations(project.id);
  const [characterId, setCharacterId] = useState("");
  const [locationId, setLocationId] = useState("");

  const levelCount = structure?.levels.length ?? 0;
  const entries = useMemo(() => (structure ? pagesInOrder(structure.nodes, levelCount) : []), [structure, levelCount]);
  const byPage = useMemo(() => panelsByPage(panels ?? []), [panels]);

  // Personnages qui apparaissent (présents ou qui parlent), par nombre de cases.
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const panel of panels ?? []) {
      const ids = new Set([...panel.characters.map((c) => c.characterId), ...panel.texts.map((x) => x.characterId).filter((x): x is string => Boolean(x))]);
      ids.forEach((id) => map.set(id, (map.get(id) ?? 0) + 1));
    }
    return map;
  }, [panels]);
  const appearing = characters.filter((c) => counts.has(c.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const selected = characterId || appearing[0]?.id || "";

  const rows = useMemo(() => {
    const out: Array<{
      key: string;
      pageId: string;
      chapter: string;
      page: string;
      location: string;
      moment: string;
      number: number;
      state: string;
      changed: boolean;
      rhythm: Rhythm | null;
      lines: number;
      action: string;
    }> = [];
    let previous = "";
    for (const entry of entries) {
      (byPage.get(entry.page.id) ?? []).forEach((panel, index) => {
        const presence = panel.characters.find((c) => c.characterId === selected);
        const lines = panel.texts.filter((x) => x.characterId === selected && x.content.trim()).length;
        if (!presence && lines === 0) return;
        if (locationId && panel.locationId !== locationId) return;
        const state = presence?.state.trim() ?? "";
        const changed = Boolean(state) && Boolean(previous) && state !== previous;
        if (state) previous = state;
        out.push({
          key: panel.id,
          pageId: entry.page.id,
          chapter: entry.chapter ? labelOf(entry.chapter) : "",
          page: labelOf(entry.page),
          location: locations.find((l) => l.id === panel.locationId)?.name ?? "",
          moment: panel.moment.trim(),
          number: index + 1,
          state,
          changed,
          rhythm: entry.page.rhythm,
          lines,
          action: panel.action.trim(),
        });
      });
    }
    return out;
  }, [entries, byPage, selected, locationId, labelOf, locations]);

  // Tableau des présences : pages où apparaît chaque personnage, par chapitre (ou niveau choisi).
  const columnLevel = level ?? mangaLevels(levelCount).chapter;
  const table = useMemo(() => (structure ? presenceTable(structure.nodes, panelPresences(panels ?? []), columnLevel) : null), [structure, panels, columnLevel]);
  const characterName = (id: string) => {
    const c = characters.find((item) => item.id === id);
    return c ? fullName(c) || "—" : "—";
  };

  const select =
    "h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

  // Découpage ou cases pas encore chargés : un indicateur dans la page.
  if ((!structure || panels === null) && !panelsError) {
    return (
      // Même page que le parcours : barre (mode, personnage), puis frise de cases.
      <PageShell
        title={feature.label}
        toolbar={
          <>
            <Skeleton className="h-8 w-56 rounded-md" />
            <Skeleton className="h-8 w-72 rounded-md" />
          </>
        }
      >
        <SkeletonStatus label={t("loading", { ns: "common" })} className="relative space-y-3 border-l border-border/70 pl-6">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-xl border bg-card px-5 py-4 shadow-sm">
              <SkeletonLine className="text-xs" width="w-40" />
              <SkeletonLine className="mt-3 text-base" width="w-20" />
              <div className="mt-1.5 text-sm leading-6">
                <SkeletonLine width="w-full" />
                <SkeletonLine width={widthAt(index)} />
              </div>
              <div className="mt-4 flex gap-4 border-t pt-3 text-xs">
                <SkeletonLine width="w-24" />
                <SkeletonLine width="w-20" />
              </div>
            </div>
          ))}
        </SkeletonStatus>
      </PageShell>
    );
  }

  return (
    <PageShell
      title={feature.label}
      toolbar={
        <>
          <ContinuityModeSwitch
            mode={tab}
            onMode={setTab}
            label={feature.label}
            labels={{ path: t("continuity.tabPanels"), presence: t("structure:continuity.tabs.presence") }}
          />
          {tab === "presence" ? (
            <ContinuityLevelSelect levels={levels} level={columnLevel} onLevel={setLevel} hint={t("structure:continuity.presenceHintManga")} />
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">{t("continuity.character")}</span>
                <select value={selected} onChange={(e) => setCharacterId(e.target.value)} className={cn(select, "w-64 text-foreground")}>
                  {appearing.length === 0 && <option value="">—</option>}
                  {appearing.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fullName(c) || "—"} ({counts.get(c.id)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">{t("continuity.location")}</span>
                <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={cn(select, "w-56 text-foreground")}>
                  <option value="">{t("continuity.allLocations")}</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <p className="ml-auto text-xs text-muted-foreground tabular-nums">
            {tab === "presence"
              ? table && t("structure:continuity.characters", { count: table.rows.length })
              : selected && t("continuity.appearances", { count: rows.length })}
          </p>
        </>
      }
    >
      <div className="space-y-5">
        {tab === "presence" ? (
          table && (
            <PresenceTable
              table={table}
              labelOf={labelOf}
              characterName={characterName}
              onOpenFeature={onOpenFeature}
              onCharacter={(id) => {
                setCharacterId(id);
                setTab("path");
              }}
            />
          )
        ) : (
          <>
            {!selected ? (
              <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">{t("continuity.choose")}</p>
            ) : rows.length === 0 ? (
              <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">{t("continuity.none")}</p>
            ) : (
              <ol className="relative space-y-3 border-l border-border/70 pl-6">
                {rows.map((row) => (
                  <li key={row.key} className="relative">
                    {/* Repère sur la ligne du temps, à la hauteur de l'en-tête. */}
                    <span
                      className={cn(
                        "absolute top-[1.125rem] -left-[1.86rem] size-3 rounded-full border-2 border-background ring-1",
                        row.changed ? "bg-warning ring-warning/40" : "bg-primary/70 ring-primary/30",
                      )}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => onOpenFeature(structureNodeTabId(row.pageId))}
                      className="w-full rounded-xl border bg-card px-5 py-4 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {/* En-tête : où se trouve la case ; à droite, l'état modifié et les répliques. */}
                      <div className="flex items-center gap-3">
                        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
                          {row.chapter && (
                            <>
                              <span className="truncate">{row.chapter}</span>
                              <ChevronRight className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                            </>
                          )}
                          <span className="truncate">{row.page}</span>
                        </p>
                        {row.lines > 0 && (
                          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
                            <MessageSquare className="size-3.5" aria-hidden="true" />
                            {t("continuity.speaks", { count: row.lines })}
                          </span>
                        )}
                        {row.changed && (
                          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-warning" title={`${t("continuity.state")} : ${row.state}`}>
                            <History className="size-3.5" aria-hidden="true" />
                            {t("continuity.changed")}
                          </span>
                        )}
                      </div>

                      <p className="mt-3 text-base font-semibold">{t("panel.title", { number: row.number })}</p>
                      {row.action && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-foreground/90">{row.action}</p>}

                      {/* Pied : lieu et moment à gauche, fonction de la page à droite. */}
                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                        {row.location && (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="size-3.5" aria-hidden="true" />
                            {row.location}
                          </span>
                        )}
                        {row.moment && (
                          <span className="flex items-center gap-1.5">
                            <Clock className="size-3.5" aria-hidden="true" />
                            {row.moment}
                          </span>
                        )}
                        <span className={cn("ml-auto flex items-center gap-1.5", !row.rhythm && "opacity-70")} title={t("page.rhythm")}>
                          <Activity className="size-3.5" aria-hidden="true" />
                          {row.rhythm ? t(`rhythm.${row.rhythm}`) : t("continuity.noState")}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
}
