import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartNoAxesColumn, LayoutDashboard, ListTree, ScrollText } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { SelectionBar, SelectionCheckbox } from "@/components/common/SelectionBar";
import { StageDot, StageLegend, stageOptionStyle, StageSelect, useExtraName } from "@/components/manga/ProductionParts";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { fieldClass, PageShell } from "@/components/workspace/views/PageShell";
import { errorText } from "@/lib/errors";
import {
  extrasOfVolume,
  isExtraItem,
  pagesByVolume,
  PRODUCTION_STAGE_COLORS,
  PRODUCTION_STAGES,
  productionPercent,
  stageCounts,
  storedFirstFolio,
  volumeSequence,
  type FlatplanItem,
} from "@/lib/manga";
import { structureNodeTabId } from "@/lib/structure";
import { readStored, writeStored } from "@/lib/storage";
import { useSelection } from "@/lib/useSelection";
import { cn } from "@/lib/utils";
import { useExtraPages, useMangaStore } from "@/stores/mangaStore";
import type { MangaExtraPage, ProductionStage, Project, StructureNode } from "@/types";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { notifyError } from "@/lib/notify";

interface ProductionViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/** Une ligne du suivi : une page du récit, une page hors récit ou une couverture. */
interface Row {
  id: string;
  folio: number | null;
  name: string;
  stage: ProductionStage | null;
  /** Page du récit (sinon : page hors récit). */
  page: StructureNode | null;
  extra: MangaExtraPage | null;
}

interface Section {
  key: string;
  title: string;
  rows: Row[];
}

const TABS = [
  { id: "overview", icon: LayoutDashboard },
  { id: "pages", icon: ChartNoAxesColumn },
] as const;
type ProductionTab = (typeof TABS)[number]["id"];

/** Étapes dans l'ordre, « Pas commencée » en premier. */
const ALL_STAGES = ["none", ...PRODUCTION_STAGES] as const;
type StageFilter = (typeof ALL_STAGES)[number] | "all";

/**
 * Suivi de fabrication d'un tome, pages hors récit comprises, en deux
 * onglets (le dernier ouvert est gardé, par projet) :
 * - l'ensemble : avancement du tome, puis de chaque chapitre ;
 * - les pages : l'étape de chacune (storyboard, crayonné, encrage, trames,
 *   lettrage, validée), filtrées par étape. Une page à la fois, ou toute une
 *   sélection d'un coup.
 */
export function ProductionView({ project, feature, onOpenFeature }: ProductionViewProps) {
  const { t } = useTranslation(["manga", "common"]);
  const { structure, labelOf } = useProjectStructure(project.id);
  const { extras, error: extrasError } = useExtraPages(project.id);
  const setStage = useMangaStore((s) => s.setStage);
  const extraName = useExtraName();
  const [volumeId, setVolumeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<StageFilter>("all");

  const tabKey = `ganis.manga.productionTab:${project.id}`;
  const [tab, setTab] = useState<ProductionTab>(() => TABS.find((item) => item.id === readStored(tabKey))?.id ?? TABS[0].id);
  function chooseTab(id: ProductionTab) {
    setTab(id);
    writeStored(tabKey, id);
  }

  const levelCount = structure?.levels.length ?? 0;
  const groups = useMemo(() => (structure ? pagesByVolume(structure.nodes, levelCount) : []), [structure, levelCount]);
  const group = groups.find((g) => g.volume?.id === volumeId) ?? groups[0];
  const groupVolumeId = group?.volume?.id ?? null;
  const volumeExtras = useMemo(() => extrasOfVolume(extras ?? [], groupVolumeId), [extras, groupVolumeId]);
  const firstFolio = storedFirstFolio(groupVolumeId ?? project.id);
  const items = useMemo(() => volumeSequence(group?.entries ?? [], volumeExtras, firstFolio), [group, volumeExtras, firstFolio]);

  const sections = useMemo<Section[]>(() => {
    const rowOf = (item: FlatplanItem): Row =>
      isExtraItem(item)
        ? { id: item.extra.id, folio: item.folio, name: extraName(item.extra), stage: item.extra.productionStage, page: null, extra: item.extra }
        : { id: item.page.id, folio: item.folio, name: labelOf(item.page), stage: item.page.productionStage, page: item.page, extra: null };
    const coverRow = (extra: MangaExtraPage): Row => ({ id: extra.id, folio: null, name: extraName(extra), stage: extra.productionStage, page: null, extra });

    const out: Section[] = [];
    const covers = [volumeExtras.cover, volumeExtras.backCover].filter((extra): extra is MangaExtraPage => extra !== null);
    if (covers.length) out.push({ key: "covers", title: t("production.covers"), rows: covers.map(coverRow) });
    const front = items.filter((item) => isExtraItem(item) && item.extra.placement === "front");
    if (front.length) out.push({ key: "front", title: t("production.front"), rows: front.map(rowOf) });
    for (const item of items) {
      if (isExtraItem(item)) continue;
      const key = item.chapter?.id ?? "none";
      const last = out[out.length - 1];
      if (last?.key === key) last.rows.push(rowOf(item));
      else out.push({ key, title: item.chapter ? labelOf(item.chapter) : t("production.noChapter"), rows: [rowOf(item)] });
    }
    const back = items.filter((item) => isExtraItem(item) && item.extra.placement === "back");
    if (back.length) out.push({ key: "back", title: t("production.back"), rows: back.map(rowOf) });
    return out;
  }, [items, volumeExtras, labelOf, extraName, t]);

  const rows = useMemo(() => sections.flatMap((section) => section.rows), [sections]);
  /** Sections de l'onglet « Pages », sans celles que le filtre vide. */
  const shownSections = useMemo(
    () =>
      filter === "all"
        ? sections
        : sections
            .map((section) => ({ ...section, rows: section.rows.filter((row) => (row.stage ?? "none") === filter) }))
            .filter((section) => section.rows.length > 0),
    [sections, filter],
  );
  const ids = useMemo(() => shownSections.flatMap((section) => section.rows.map((row) => row.id)), [shownSections]);
  const selection = useSelection(ids);
  const stages = rows.map((row) => row.stage);
  const counts = stageCounts(stages);

  async function apply(targets: Row[], stage: ProductionStage | null) {
    setBusy(true);
    try {
      await setStage(
        project.id,
        targets.filter((row) => row.page).map((row) => row.id),
        targets.filter((row) => row.extra).map((row) => row.id),
        stage,
      );
    } catch (cause) {
      notifyError(errorText(cause), "manga:production");
    } finally {
      setBusy(false);
    }
  }

  const volumeSelect =
    groups.length > 1 ? (
      <select
        aria-label={t("flatplan.volume")}
        value={groupVolumeId ?? ""}
        onChange={(e) => setVolumeId(e.target.value)}
        className={cn(fieldClass, "h-8 w-56")}
      >
        {groups.map((g) => (
          <option key={g.volume?.id ?? ""} value={g.volume?.id ?? ""}>
            {g.volume ? labelOf(g.volume) : t("flatplan.noVolume")}
          </option>
        ))}
      </select>
    ) : null;

  const loading = !structure || (extras === null && !extrasError);
  const selecting = tab === "pages" && selection.count > 0;

  const toolbar = (
    <>
      <div className={SEGMENTED_GROUP} role="tablist" aria-label={feature.label}>
        {TABS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => chooseTab(id)}
            className={cn(SEGMENTED_ITEM, tab === id && SEGMENTED_ON)}
          >
            <Icon aria-hidden="true" />
            {t(`production.tabs.${id}`)}
          </button>
        ))}
      </div>
      {/* Dès qu'une page est cochée, la sélection (« Tout sélectionner », nombre, « Passer à… »)
          prend la place des filtres, hors du flux : rien ne bouge quand elle apparaît. */}
      <div className="relative ml-auto flex min-h-8 items-center">
        {selecting && (
          <SelectionBar selection={selection} disabled={busy} inHeader className="z-10 min-h-8 bg-[color-mix(in_srgb,var(--card)_60%,var(--background))]">
            <StageSelect
              value={null}
              label={t("production.setSelected")}
              disabled={busy}
              className="w-48"
              onChange={(stage) =>
                void apply(
                  rows.filter((row) => selection.isSelected(row.id)),
                  stage,
                )
              }
            />
          </SelectionBar>
        )}
        <div className={cn("flex flex-wrap items-center gap-2", selecting && "invisible")}>
          <InfoTip className="size-7">{t("production.info")}</InfoTip>
          {tab === "pages" && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {t("production.show")}
              <span className="relative block">
                {filter !== "all" && (
                  <StageDot stage={filter === "none" ? null : filter} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
                )}
                <select
                  value={filter}
                  disabled={loading}
                  onChange={(event) => setFilter(event.target.value as StageFilter)}
                  className={cn(fieldClass, "h-8 w-52", filter !== "all" && "pl-7")}
                >
                  <option value="all" className="option-dot">
                    {loading ? t("production.all") : `${t("production.all")} (${rows.length})`}
                  </option>
                  {ALL_STAGES.map((stage) => (
                    <option key={stage} value={stage} className="option-dot" style={stageOptionStyle(stage)}>
                      {loading ? t(`production.stages.${stage}`) : `${t(`production.stages.${stage}`)} (${counts[stage]})`}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          )}
          {volumeSelect}
        </div>
      </div>
    </>
  );

  if (loading) {
    return (
      <PageShell title={feature.label} toolbar={toolbar}>
        <SkeletonStatus label={t("common:loading")} className="space-y-6">
          {tab === "overview" && <Skeleton className="h-40 rounded-xl" />}
          <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex min-h-16.25 items-center gap-4 px-4">
                <SkeletonLine className="min-w-0 flex-1 text-sm" width={widthAt(index)} />
                <SkeletonLine className="w-28 shrink-0 text-sm" width="w-full" />
              </div>
            ))}
          </div>
        </SkeletonStatus>
      </PageShell>
    );
  }

  const percent = productionPercent(stages);

  return (
    <PageShell title={feature.label} toolbar={toolbar}>
      {extrasError && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {extrasError}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
          <ScrollText className="size-8 text-muted-foreground/60" aria-hidden="true" />
          <p className="mt-4 font-medium">{t("read.empty")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("read.emptyHint")}</p>
          <Button className="mt-5" variant="outline" onClick={() => onOpenFeature("structure.plan")}>
            <ListTree />
            {t("read.openPlan")}
          </Button>
        </div>
      ) : (
        <>
          {tab === "overview" && (
            <div className="space-y-6">
              {/* Le tome entier */}
              <section className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">{t("production.progress")}</p>
                    <p className="text-3xl font-semibold tabular-nums">{t("production.percentShort", { percent })}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">{t("production.approved")}</p>
                    <p className="text-3xl font-semibold tabular-nums">
                      {counts.done}
                      <span className="text-lg font-normal text-muted-foreground"> / {rows.length}</span>
                    </p>
                  </div>
                </div>
                <StageBar stages={stages} className="h-2.5" />
                <StageLegend counts={counts} />
              </section>

              {/* Chapitre par chapitre */}
              <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
                <table className="w-full min-w-[38rem] table-fixed text-sm">
                  <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-4 font-medium">{t("production.chapter")}</th>
                      <th className="w-28 px-3 py-4 text-right font-medium">{t("production.approvedShort")}</th>
                      <th className="w-44 px-3 py-4 font-medium" />
                      <th className="w-24 py-4 pr-5 pl-3 text-right font-medium">{t("production.progress")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {sections.map((section) => {
                      const sectionStages = section.rows.map((row) => row.stage);
                      return (
                        <tr key={section.key} className="h-16.25 hover:bg-muted/30">
                          <td className="truncate px-4 py-2 font-medium" title={section.title}>
                            {section.title}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {stageCounts(sectionStages).done}
                            <span className="text-muted-foreground"> / {section.rows.length}</span>
                          </td>
                          <td className="px-3 py-2">
                            <StageBar stages={sectionStages} className="h-1.5" />
                          </td>
                          <td className="py-2 pr-5 pl-3 text-right tabular-nums">
                            {t("production.percentShort", { percent: productionPercent(sectionStages) })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "pages" &&
            (shownSections.length === 0 ? (
              <SheetTabEmpty icon={ScrollText} text={t("production.noneAtStage")} />
            ) : (
              <div className="space-y-8">
                {shownSections.map((section) => (
                  <section key={section.key} className="space-y-3">
                    <h2 className="truncate px-1 text-lg font-semibold">{section.title}</h2>
                    <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
                      {section.rows.map((row) => (
                        <li
                          key={row.id}
                          className={cn("flex min-h-16.25 items-center gap-3 px-4 hover:bg-muted/30", selection.isSelected(row.id) && "bg-accent/60")}
                        >
                          <SelectionCheckbox selection={selection} id={row.id} label={t("production.select", { name: row.name })} disabled={busy} />
                          <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                            {row.folio !== null && t("production.folio", { folio: row.folio })}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenFeature(row.page ? structureNodeTabId(row.page.id) : "script.flatplan")}
                            className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline"
                            title={row.extra?.notes || row.name}
                          >
                            {row.name}
                            {row.extra && row.extra.title && (
                              <span className="ml-2 text-xs font-normal text-muted-foreground">{t(`extras.kinds.${row.extra.kind}`)}</span>
                            )}
                          </button>
                          <StageSelect
                            bare
                            value={row.stage}
                            label={t("production.stageOf", { name: row.name })}
                            disabled={busy}
                            className="w-40 shrink-0"
                            onChange={(stage) => void apply([row], stage)}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ))}
        </>
      )}
    </PageShell>
  );
}

/** Barre des étapes : une part de couleur par étape, les pages validées d'abord. */
function StageBar({ stages, className }: { stages: Array<ProductionStage | null>; className?: string }) {
  const counts = stageCounts(stages);
  return (
    <div className={cn("flex overflow-hidden rounded-full bg-muted", className)} aria-hidden="true">
      {[...ALL_STAGES]
        .reverse()
        .map((stage) =>
          counts[stage] ? (
            <span key={stage} style={{ width: `${(counts[stage] / stages.length) * 100}%`, backgroundColor: PRODUCTION_STAGE_COLORS[stage] }} />
          ) : null,
        )}
    </div>
  );
}
