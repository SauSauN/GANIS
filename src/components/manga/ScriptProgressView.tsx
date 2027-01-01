import { NumberStepper } from "@/components/common/NumberStepper";
import { StatusMark, statusProgress } from "@/components/common/StatusMark";
import { type CSSProperties, useId, useMemo, useState } from "react";
import { InfoTip } from "@/components/common/InfoTip";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { readStored, writeStored } from "@/lib/storage";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChartNoAxesColumn, CheckCircle2, LayoutDashboard, MessageSquareOff, MessageSquareText, MoreHorizontal } from "lucide-react";
import { SCRIPT_STATUS_COLORS, scriptStatusOf } from "@/components/manga/MangaChapterCard";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { fieldClass, PageShell } from "@/components/workspace/views/PageShell";
import { Skeleton, SkeletonStatus } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import {
  episodeLength,
  isWebtoonProject,
  mangaLevels,
  pagesInOrder,
  pageStats,
  pageVolume,
  panelsByPage,
  panelVolume,
  silentShare,
  textStats,
} from "@/lib/manga";
import { goalPercent } from "@/lib/novel";
import { structureNodeTabId } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { useMangaSettings, useMangaStore, useScriptPanels } from "@/stores/mangaStore";
import { useStructureStore } from "@/stores/structureStore";
import { PANEL_TEXT_KINDS, SCRIPT_STATUSES, type MangaSettings, type Project, type ScriptStatus, type StructureNode } from "@/types";

interface ScriptProgressViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

const KIND_COLORS: Record<string, string> = {
  dialogue: "#0ea5e9",
  thought: "#8b5cf6",
  narration: "#f59e0b",
  sfx: "#f43f5e",
  sign: "#10b981",
};

const TABS = [
  { id: "overview", icon: LayoutDashboard },
  { id: "chapters", icon: ChartNoAxesColumn },
  { id: "text", icon: MessageSquareText },
] as const;
type ProgressTab = (typeof TABS)[number]["id"];

/** Alertes : page trop chargée, case trop chargée, case sans texte. */
const ISSUE_KINDS = ["page", "panel", "silent"] as const;
type IssueKind = (typeof ISSUE_KINDS)[number];

interface Issue {
  key: string;
  pageId: string;
  chapter: string;
  /** « Page 02 · Case 1 ». */
  place: string;
  kind: IssueKind;
  words: number;
  /** Seuil dépassé (`null` : case sans texte). */
  limit: number | null;
}

/**
 * Suivi du scénario, en trois onglets (le dernier ouvert est gardé, par
 * projet) :
 * - l'ensemble : pages, cases et mots de toute l'histoire ;
 * - les chapitres : pages prévues et écrites, cases, statut (moyenne par
 *   page et mots au survol) ;
 * - le volume de texte : alertes (indicatives), filtrées par sorte, selon des
 *   seuils réglables (bouton « ⋯ »).
 */
export function ScriptProgressView({ project, feature, onOpenFeature }: ScriptProgressViewProps) {
  const { t } = useTranslation("manga");
  const { structure, labelOf } = useProjectStructure(project.id);
  const { panels, error: panelsError } = useScriptPanels(project.id);
  const settings = useMangaSettings(project.id);
  const saveSettings = useMangaStore((s) => s.saveSettings);
  const applyNode = useStructureStore((s) => s.applyNode);
  // Webtoon : un épisode se mesure en cases à faire défiler, pas en pages.
  const webtoon = isWebtoonProject(project);
  const episodeTarget = webtoon ? (settings?.episodePanelsTarget ?? null) : null;
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "manga:progress");
  };

  const tabKey = `ganis.manga.progressTab:${project.id}`;
  const [tab, setTab] = useState<ProgressTab>(() => TABS.find((item) => item.id === readStored(tabKey))?.id ?? TABS[0].id);
  function chooseTab(id: ProgressTab) {
    setTab(id);
    writeStored(tabKey, id);
  }

  /** Alertes affichées (onglet « Volume de texte »). */
  const [issueFilter, setIssueFilter] = useState<IssueKind | "all">("all");
  /** Fenêtre des seuils (bouton « ⋯ »). */
  const [editingThresholds, setEditingThresholds] = useState(false);

  const levelCount = structure?.levels.length ?? 0;
  const { chapter: chapterLevel } = mangaLevels(levelCount);
  const entries = useMemo(() => (structure ? pagesInOrder(structure.nodes, levelCount) : []), [structure, levelCount]);
  const byPage = useMemo(() => panelsByPage(panels ?? []), [panels]);
  const chapterNodes = useMemo(() => (structure?.nodes ?? []).filter((n) => n.level === chapterLevel), [structure, chapterLevel]);
  const orderedChapters = useMemo(() => {
    const order = new Map<string, number>();
    entries.forEach((e, i) => e.chapter && !order.has(e.chapter.id) && order.set(e.chapter.id, i));
    return [...chapterNodes].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  }, [chapterNodes, entries]);

  // Chiffres par chapitre et alertes.
  const rows = orderedChapters.map((chapter) => {
    const pages = entries.filter((e) => e.chapter?.id === chapter.id);
    const written = pages.filter((e) => (byPage.get(e.page.id)?.length ?? 0) > 0).length;
    const panelCount = pages.reduce((sum, e) => sum + (byPage.get(e.page.id)?.length ?? 0), 0);
    const chapterPanels = pages.flatMap((e) => byPage.get(e.page.id) ?? []);
    const words = pageStats(chapterPanels).words;
    return { chapter, pages: pages.length, written, panelCount, words, silent: silentShare(chapterPanels) };
  });
  const all = pageStats(panels ?? []);
  const writtenPages = entries.filter((e) => (byPage.get(e.page.id)?.length ?? 0) > 0).length;
  // Pages prévues : l'objectif du chapitre, sinon ses pages du découpage.
  const plannedPages = rows.reduce((sum, r) => sum + (r.chapter.pageGoal ?? r.pages), 0);
  const panelTotal = panels?.length ?? 0;

  const issues = entries.flatMap((entry) => {
    const list = byPage.get(entry.page.id) ?? [];
    const out: Issue[] = [];
    const page = pageStats(list);
    const chapter = entry.chapter ? labelOf(entry.chapter) : "";
    const pageName = labelOf(entry.page);
    if (pageVolume(page, settings) === "high")
      out.push({
        key: entry.page.id,
        pageId: entry.page.id,
        chapter,
        place: pageName,
        kind: "page",
        words: page.words,
        limit: settings?.pageWordsMax ?? null,
      });
    list.forEach((panel, i) => {
      const stats = textStats(panel.texts);
      const volume = panelVolume(stats, settings);
      if (volume === "ok") return;
      const high = volume === "high";
      out.push({
        key: panel.id,
        pageId: entry.page.id,
        chapter,
        place: `${pageName} · ${t("panel.title", { number: i + 1 })}`,
        kind: high ? "panel" : "silent",
        words: stats.words,
        limit: high ? (settings?.panelWordsMax ?? null) : null,
      });
    });
    return out;
  });
  const count = (kind: IssueKind) => issues.filter((i) => i.kind === kind).length;
  const shownIssues = issueFilter === "all" ? issues : issues.filter((issue) => issue.kind === issueFilter);

  async function setStatus(chapter: StructureNode, status: ScriptStatus) {
    setError(null);
    try {
      applyNode(
        project.id,
        await api.setMangaChapter(project.id, chapter.id, { narrativeGoal: chapter.narrativeGoal, pageGoal: chapter.pageGoal, scriptStatus: status }),
      );
    } catch (e) {
      setError(errorText(e));
    }
  }

  const percent = goalPercent(writtenPages, plannedPages || null);

  // Découpage ou cases pas encore chargés.
  const loading = (!structure || panels === null) && !panelsError;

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
            {t(`progress.tabs.${id}`)}
          </button>
        ))}
      </div>
      {tab === "text" && (
        <div className="ml-auto flex items-center gap-2">
          <InfoTip className="size-7">{t("progress.indicative")}</InfoTip>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("progress.show")}
            <select
              value={issueFilter}
              disabled={loading}
              onChange={(event) => setIssueFilter(event.target.value as IssueKind | "all")}
              className={cn(fieldClass, "h-8 w-56")}
            >
              <option value="all">
                {t("progress.issueFilter.all")}
                {!loading && ` (${issues.length})`}
              </option>
              {ISSUE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`progress.issueFilter.${kind}`)}
                  {!loading && ` (${count(kind)})`}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={loading}
            aria-haspopup="dialog"
            aria-label={t("progress.editThresholds")}
            title={t("progress.editThresholds")}
            onClick={() => setEditingThresholds(true)}
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </div>
      )}
    </>
  );

  if (loading) {
    return (
      <PageShell title={feature.label} toolbar={toolbar}>
        <SkeletonStatus label={t("loading", { ns: "common" })}>
          <Skeleton className={cn("rounded-xl", tab === "overview" ? "h-40" : "h-96")} />
        </SkeletonStatus>
      </PageShell>
    );
  }

  return (
    <PageShell title={feature.label} toolbar={toolbar}>
      {/* Totaux */}
      {tab === "overview" && (
        <section className="grid gap-4 rounded-xl border bg-card p-5 shadow-sm sm:grid-cols-3">
          <div className="min-w-0 space-y-1">
            <p className="text-sm text-muted-foreground">{t("progress.pages")}</p>
            <p className="text-3xl font-semibold tabular-nums">
              {writtenPages}
              {plannedPages ? <span className="text-lg font-normal text-muted-foreground"> / {plannedPages}</span> : null}
            </p>
            {percent !== null && <ProgressBar percent={percent} className="h-2 max-w-60" />}
            <p className="text-xs text-muted-foreground">
              {plannedPages ? t("progress.pagesWritten", { written: writtenPages, goal: plannedPages }) : t("progress.pagesCount", { written: writtenPages })}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">{t("progress.panels")}</p>
            <p className="text-3xl font-semibold tabular-nums">{panelTotal}</p>
            <p className="text-xs text-muted-foreground">{t("progress.perPage", { value: writtenPages ? (panelTotal / writtenPages).toFixed(1) : "0" })}</p>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm text-muted-foreground">{t("progress.words")}</p>
            <p className="text-3xl font-semibold tabular-nums">{all.words.toLocaleString()}</p>
            {all.words > 0 && (
              <>
                <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={t("progress.breakdown")}>
                  {PANEL_TEXT_KINDS.map((k) => (
                    <div
                      key={k}
                      style={{ width: `${(all.byKind[k] / all.words) * 100}%`, backgroundColor: KIND_COLORS[k] }}
                      title={`${t(`kind.${k}`)} · ${all.byKind[k]}`}
                    />
                  ))}
                </div>
                <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {PANEL_TEXT_KINDS.filter((k) => all.byKind[k] > 0).map((k) => (
                    <span key={k} className="flex items-center gap-1 tabular-nums">
                      <span className="size-2 rounded-full" style={{ backgroundColor: KIND_COLORS[k] }} aria-hidden="true" />
                      {t(`kind.${k}`)} {Math.round((all.byKind[k] / all.words) * 100)} %
                    </span>
                  ))}
                </p>
              </>
            )}
          </div>
        </section>
      )}

      {/* Chapitres */}
      {tab === "chapters" &&
        (rows.length === 0 ? (
          <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">{t("progress.empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-4 font-medium">{t("progress.chapter")}</th>
                  <th className="px-3 py-4 text-right font-medium">{t("progress.pages")}</th>
                  <th className="w-32 px-3 py-4 font-medium" />
                  <th className="px-3 py-4 text-right font-medium">{t("progress.panels")}</th>
                  {webtoon && (
                    <th className="px-3 py-4 text-right font-medium" title={t("progress.silentShareHint")}>
                      {t("progress.silentShare")}
                    </th>
                  )}
                  <th className="w-40 px-3 py-4 font-medium">{t("progress.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ chapter, pages, written, panelCount, words, silent }) => {
                  const length = episodeLength(panelCount, episodeTarget);
                  const p = goalPercent(written, chapter.pageGoal);
                  const status = scriptStatusOf(chapter);
                  // Détails gardés au survol des cases : moyenne par page, mots, longueur de l'épisode.
                  const details = [
                    written > 0 && t("progress.perPage", { value: (panelCount / written).toFixed(1) }),
                    t("words", { count: words, value: words.toLocaleString() }),
                    length && t(`progress.episodeLength.${length}`, { count: panelCount, target: episodeTarget }),
                  ]
                    .filter(Boolean)
                    .join("\n");
                  return (
                    <tr key={chapter.id} className="h-16.25 hover:bg-muted/30">
                      <td className="px-4 py-2">
                        <button type="button" className="text-left font-medium hover:underline" onClick={() => onOpenFeature(structureNodeTabId(chapter.id))}>
                          {labelOf(chapter)}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {written}
                        <span className="text-muted-foreground"> / {chapter.pageGoal ?? pages}</span>
                      </td>
                      <td className="px-3 py-2">{p !== null && <ProgressBar percent={p} />}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", length && length !== "ok" && "text-warning")} title={details}>
                        {panelCount}
                        {/* Webtoon : les cases de l'épisode face à la longueur visée. */}
                        {episodeTarget ? <span className="text-muted-foreground"> / {episodeTarget}</span> : null}
                      </td>
                      {webtoon && <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{silent === null ? "—" : `${silent} %`}</td>}
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-1.5">
                          <StatusMark color={SCRIPT_STATUS_COLORS[status]} progress={statusProgress(SCRIPT_STATUSES, status)} />
                          <select
                            aria-label={t("progress.status")}
                            value={status}
                            onChange={(e) => void setStatus(chapter, e.target.value as ScriptStatus)}
                            // Sans cadre : le statut et sa flèche, comme un simple texte.
                            className="h-8 w-auto cursor-pointer rounded-md border-0 bg-transparent px-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {SCRIPT_STATUSES.map((s) => (
                              <option key={s} value={s} className="option-dot" style={{ "--option-dot": SCRIPT_STATUS_COLORS[s] } as CSSProperties}>
                                {t(`status.${s}`)}
                              </option>
                            ))}
                          </select>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {/* Volume de texte */}
      {tab === "text" &&
        (issues.length === 0 ? (
          <SheetTabEmpty icon={CheckCircle2} text={t("progress.allGood")} />
        ) : (
          // Le cadre garde sa hauteur quand un filtre ne laisse que peu de lignes
          // (au plus l'écran). En-tête : 3 rem, ligne : 65 px.
          <div
            className="overflow-x-auto rounded-xl border bg-card shadow-sm"
            style={{ minHeight: `min(${3 + issues.length * 4.0625}rem, calc(100dvh - 15rem))` }}
          >
            <table className="w-full min-w-[44rem] table-fixed text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-4 font-medium">{t("progress.chapter")}</th>
                  <th className="w-44 px-3 py-4 font-medium">{t("progress.place")}</th>
                  <th className="w-48 px-3 py-4 font-medium">{t("progress.issue")}</th>
                  <th className="w-32 py-4 pr-5 pl-3 text-right font-medium">{t("progress.words")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shownIssues.map((issue) => {
                  const Icon = issue.kind === "silent" ? MessageSquareOff : AlertTriangle;
                  return (
                    // Toute la ligne ouvre la page : le bouton du nom s'étend dessus.
                    <tr key={`${issue.kind}-${issue.key}`} className="relative h-16.25 hover:bg-muted/30">
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => onOpenFeature(structureNodeTabId(issue.pageId))}
                          title={issue.chapter || undefined}
                          className="block max-w-full truncate text-left font-medium outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:underline"
                        >
                          {issue.chapter || t("progress.noChapter")}
                        </button>
                      </td>
                      <td className="truncate px-3 py-2" title={issue.place}>
                        {issue.place}
                      </td>
                      <td className="px-3 py-2">
                        <span className={cn("flex items-center gap-2 whitespace-nowrap", issue.kind === "silent" ? "text-muted-foreground" : "text-warning")}>
                          <Icon className="size-4 shrink-0" aria-hidden="true" />
                          {t(`progress.issueKind.${issue.kind}`)}
                        </span>
                      </td>
                      <td className="py-2 pr-5 pl-3 text-right tabular-nums">
                        {issue.limit !== null && (
                          <>
                            {issue.words.toLocaleString()}
                            <span className="text-muted-foreground"> / {issue.limit.toLocaleString()}</span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {editingThresholds && (
        <ThresholdsDialog settings={settings} webtoon={webtoon} onClose={() => setEditingThresholds(false)} onSave={(next) => saveSettings(project.id, next)} />
      )}
    </PageShell>
  );
}

interface ThresholdsDialogProps {
  settings: MangaSettings | null;
  webtoon: boolean;
  onClose: () => void;
  onSave: (settings: MangaSettings) => Promise<void>;
}

/** Petite fenêtre du bouton « ⋯ » : mots par case et par page ; webtoon : longueur visée d'un épisode. */
function ThresholdsDialog({ settings, webtoon, onClose, onSave }: ThresholdsDialogProps) {
  const { t } = useTranslation(["manga", "common"]);
  const [panelMax, setPanelMax] = useState(settings?.panelWordsMax ?? null);
  const [pageMax, setPageMax] = useState(settings?.pageWordsMax ?? null);
  const [episodeTarget, setEpisodeTarget] = useState(settings?.episodePanelsTarget ?? null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function save() {
    setBusy(true);
    try {
      // Champ vidé (ou 0) : pas de seuil.
      await onSave({ panelWordsMax: panelMax || null, pageWordsMax: pageMax || null, episodePanelsTarget: episodeTarget || null });
      onClose();
    } catch (e) {
      // En notification : la fenêtre reste ouverte et ne bouge pas.
      notifyError(errorText(e), "manga:progress");
      setBusy(false);
    }
  }

  const fields = [
    { key: "panel", label: t("progress.panelMax"), value: panelMax, step: 5, onChange: setPanelMax },
    { key: "page", label: t("progress.pageMax"), value: pageMax, step: 10, onChange: setPageMax },
    ...(webtoon
      ? [
          {
            key: "episode",
            label: t("progress.episodeTarget"),
            hint: t("progress.episodeTargetHint"),
            value: episodeTarget,
            step: 5,
            onChange: setEpisodeTarget,
          },
        ]
      : []),
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogHeader>
        <DialogTitle>{t("progress.thresholds")}</DialogTitle>
      </DialogHeader>
      <div className="mt-5 flex flex-wrap gap-5">
        {fields.map((field) => (
          <div key={field.key} className="space-y-1.5">
            <div className="flex h-5 items-center gap-1">
              <label htmlFor={`${id}-${field.key}`} className="text-sm font-medium">
                {field.label}
              </label>
              {"hint" in field && <InfoTip>{field.hint}</InfoTip>}
            </div>
            <NumberStepper
              id={`${id}-${field.key}`}
              value={field.value}
              min={0}
              step={field.step}
              allowEmpty
              placeholder={t("progress.none")}
              disabled={busy}
              onChange={field.onChange}
              valueClassName="w-20"
            />
          </div>
        ))}
      </div>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {t("common:actions.cancel")}
        </Button>
        <Button disabled={busy} onClick={() => void save()}>
          {t("common:actions.save")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
