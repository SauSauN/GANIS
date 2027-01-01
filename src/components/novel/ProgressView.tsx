import { DisclosureIcon } from "@/components/common/DisclosureIcon";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { NumberStepper } from "@/components/common/NumberStepper";
import { StatusMark, statusProgress } from "@/components/common/StatusMark";
import { type CSSProperties, type Dispatch, memo, type SetStateAction, useCallback, useId, useMemo, useState } from "react";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { doubleClickHint, onRowDoubleClick } from "@/lib/doubleClick";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChartNoAxesColumn, MoreHorizontal, Settings2, Target, X } from "lucide-react";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { useManuscript } from "@/components/novel/useManuscript";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { fieldClass, PageShell } from "@/components/workspace/views/PageShell";
import { WritingTodayCard } from "@/components/novel/WritingToday";
import { SETTINGS_PREFIX, type WorkspaceFeature } from "@/components/workspace/modules";
import { Button } from "@/components/ui/button";
import { readStored, writeStored } from "@/lib/storage";
import { chapterLevel, goalPercent, narrationReport, sceneLevel, STATUS_COLORS, statusOf } from "@/lib/novel";
import { buildStructureTree, structureNodeTabId, type StructureTreeNode } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { saveNovelFields } from "@/stores/nodeFields";
import { WRITING_STATUSES, type NovelFields, type Project, type StructureNode, type WritingStatus } from "@/types";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

interface ProgressViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/** Onglets : les objectifs (roman, journée), puis l'avancement élément par élément. */
const TABS = [
  { id: "goals", icon: Target },
  { id: "elements", icon: ChartNoAxesColumn },
] as const;
type ProgressTab = (typeof TABS)[number]["id"];

/**
 * Suivi de rédaction d'un roman, en deux onglets (le dernier ouvert est
 * gardé, par projet) :
 * - les objectifs : mots du manuscrit face à l'objectif, mots du jour ;
 * - l'avancement : mots et objectifs des parties, chapitres et scènes, états
 *   de rédaction des chapitres, et narration des scènes avec les changements
 *   de personne ou de temps signalés.
 */
export function ProgressView({ project, feature, onOpenFeature }: ProgressViewProps) {
  const { t } = useTranslation("novel");
  const { structure, labelOf } = useProjectStructure(project.id);
  const label = useCallback((node: StructureNode) => labelOf(node), [labelOf]);
  const manuscript = useManuscript(project.id, label);

  const tabKey = `ganis.novel.progressTab:${project.id}`;
  const [tab, setTab] = useState<ProgressTab>(() => TABS.find((item) => item.id === readStored(tabKey))?.id ?? TABS[0].id);
  function chooseTab(id: ProgressTab) {
    setTab(id);
    writeStored(tabKey, id);
  }

  const [filter, setFilter] = useState<WritingStatus | "all">("all");
  /** Élément modifié (bouton « ⋯ » de sa ligne). */
  const [editedNode, setEditedNode] = useState<StructureNode | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Message de narration masqué : il revient si la narration change.
  const narrationKey = `ganis-narration-dismissed:${project.id}`;
  const [narrationDismissed, setNarrationDismissed] = useState(() => readStored(narrationKey));

  const goal = structure?.manuscriptGoal ?? null;

  const levelCount = structure?.levels.length ?? 0;
  const chapters = chapterLevel(levelCount);
  const scenes = sceneLevel(levelCount);
  const nodes = useMemo(() => structure?.nodes ?? [], [structure]);
  const tree = useMemo(() => buildStructureTree(nodes), [nodes]);

  const chapterNodes = nodes.filter((n) => n.level === chapters);
  const sceneNodes = useMemo(() => nodes.filter((n) => n.level >= scenes), [nodes, scenes]);
  const report = useMemo(() => narrationReport(sceneNodes), [sceneNodes]);
  const total = useMemo(() => nodes.reduce((sum, n) => sum + manuscript.ownWords(n), 0), [nodes, manuscript]);
  const percent = goalPercent(total, goal);

  const counts = useMemo(() => {
    const out = Object.fromEntries(WRITING_STATUSES.map((s) => [s, 0])) as Record<WritingStatus, number>;
    for (const node of chapterNodes) out[statusOf(node)]++;
    return out;
  }, [chapterNodes]);

  const saveFields = (node: StructureNode, changes: Partial<NovelFields>) => saveNovelFields(project.id, node, changes);

  /** Un élément est montré si le filtre retient un chapitre en lui ou au-dessus. */
  const matches = useCallback(
    (node: StructureTreeNode): boolean => {
      if (filter === "all") return true;
      if (node.level === chapters) return statusOf(node) === filter;
      if (node.level < chapters) return node.children.some(matches);
      return true;
    },
    [filter, chapters],
  );

  const ready = structure !== null && manuscript.ready;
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
      {/* Filtre des chapitres par état, avec leur nombre */}
      {tab === "elements" && (
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          {t("progress.filter")}
          <StatusSelect
            value={filter}
            disabled={!ready}
            onChange={setFilter}
            allLabel={ready ? `${t("progress.all")} (${chapterNodes.length})` : t("progress.all")}
            counts={ready ? counts : undefined}
            className="h-8 w-52"
          />
        </label>
      )}
    </>
  );

  if (!structure || !manuscript.ready) {
    return (
      <PageShell title={feature.label} toolbar={toolbar}>
        <ProgressSkeleton label={t("text.loading")} tab={tab} />
      </PageShell>
    );
  }

  const personLabel = report.person ? t(`personShort.${report.person}`) : "";
  const tenseLabel = report.tense ? t(`tense.${report.tense}`).toLowerCase() : "";
  const changes = new Set([...report.personChanges, ...report.tenseChanges]).size;
  const narrationSignature = `${report.person ?? ""}|${report.tense ?? ""}|${changes}`;
  const dismissNarration = () => {
    writeStored(narrationKey, narrationSignature);
    setNarrationDismissed(narrationSignature);
  };

  if (tab === "goals") {
    return (
      <PageShell title={feature.label} toolbar={toolbar}>
        <div className="space-y-6">
          {/* Manuscrit et objectif (l'objectif se règle dans les paramètres du projet) */}
          <ManuscriptGoalCard total={total} goal={goal} percent={percent} onEditGoal={() => onOpenFeature(`${SETTINGS_PREFIX}status`)} />

          {/* Aujourd'hui : objectif quotidien, séance, série */}
          <WritingTodayCard projectId={project.id} />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title={feature.label} toolbar={toolbar}>
      <div className="space-y-6">
        {/* Narration */}
        {narrationDismissed !== narrationSignature && (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 py-1.5 pr-1.5 pl-4 text-sm text-muted-foreground">
            <p className="flex flex-1 items-start gap-2 py-1">
              {report.person || report.tense ? (
                <>
                  {changes > 0 && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />}
                  <span>
                    {t("progress.narrationSummary", { person: personLabel || t("notSet"), tense: tenseLabel || t("notSet").toLowerCase() })}{" "}
                    {changes > 0 && t("progress.changes", { count: changes })}
                  </span>
                </>
              ) : (
                t("progress.narrationNone")
              )}
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0"
              onClick={dismissNarration}
              aria-label={t("progress.dismissNarration")}
              title={t("progress.dismissNarration")}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}

        {/* Tableau */}
        {chapterNodes.length === 0 && nodes.length === 0 ? (
          <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">{t("progress.noChapters")}</p>
        ) : (
          <ElementsTable
            tree={tree}
            matches={matches}
            collapsed={collapsed}
            onCollapse={setCollapsed}
            chapters={chapters}
            scenes={scenes}
            totals={manuscript.totals}
            report={report}
            labelOf={label}
            onOpenFeature={onOpenFeature}
            onEdit={setEditedNode}
          />
        )}
      </div>

      {editedNode && (
        <EditDialog
          name={labelOf(editedNode)}
          goal={editedNode.wordGoal}
          status={editedNode.level === chapters ? statusOf(editedNode) : null}
          onClose={() => setEditedNode(null)}
          onSave={(changes) => saveFields(editedNode, changes)}
        />
      )}
    </PageShell>
  );
}

interface ElementsTableProps {
  tree: StructureTreeNode[];
  /** Élément retenu par le filtre d'état. */
  matches: (node: StructureTreeNode) => boolean;
  collapsed: Set<string>;
  onCollapse: Dispatch<SetStateAction<Set<string>>>;
  /** Niveaux des chapitres et des scènes. */
  chapters: number;
  scenes: number;
  /** Mots de chaque élément, éléments contenus compris. */
  totals: Map<string, number>;
  report: ReturnType<typeof narrationReport>;
  labelOf: (node: StructureNode) => string;
  onOpenFeature: (featureId: string) => void;
  onEdit: (node: StructureNode) => void;
}

/**
 * Tableau de l'avancement. Colonnes de largeur fixe : filtrer ou replier ne
 * déplace rien. Mémorisé : ouvrir ou fermer la fenêtre « ⋯ » ne
 * redessine pas toutes les lignes (lent sur un grand roman).
 */
const ElementsTable = memo(function ElementsTable({
  tree,
  matches,
  collapsed,
  onCollapse,
  chapters,
  scenes,
  totals,
  report,
  labelOf,
  onOpenFeature,
  onEdit,
}: ElementsTableProps) {
  const { t } = useTranslation("novel");
  const rows: Array<{ node: StructureTreeNode; depth: number }> = [];
  const walk = (list: StructureTreeNode[], depth: number) => {
    for (const node of list) {
      if (!matches(node)) continue;
      rows.push({ node, depth });
      if (!collapsed.has(node.id)) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);

  // Sans filtre, le tableau aurait cette hauteur : un filtre qui garde peu de
  // lignes ne rétrécit pas son cadre (au plus la hauteur de l'écran). En-tête : 3 rem, ligne : 4,25 rem.
  const allRows = useMemo(() => {
    const count = (list: StructureTreeNode[]): number => list.reduce((sum, node) => sum + 1 + (collapsed.has(node.id) ? 0 : count(node.children)), 0);
    return count(tree);
  }, [tree, collapsed]);
  const minHeight = `min(${3 + allRows * 4.25}rem, calc(100dvh - 15rem))`;

  const toggle = (id: string) =>
    onCollapse((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const personLabel = report.person ? t(`personShort.${report.person}`) : "";
  const tenseLabel = report.tense ? t(`tense.${report.tense}`).toLowerCase() : "";

  return (
    <div className="@container overflow-x-auto rounded-xl border bg-card shadow-sm" style={{ minHeight }}>
      <table className="w-full min-w-[38rem] table-fixed text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-4 font-medium">{t("progress.element")}</th>
            <th className="w-22 px-3 py-4 text-right font-medium">{t("progress.words")}</th>
            <th className="w-22 px-3 py-4 text-right font-medium">{t("progress.goalColumn")}</th>
            <th className="w-18 px-3 py-4 font-medium @4xl:w-32" />
            <th className="w-34 px-3 py-4 font-medium">{t("progress.statusColumn")}</th>
            <th className="w-14 py-4 pr-4 pl-2">
              <span className="sr-only">{t("progress.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ node, depth }) => {
            const words = totals.get(node.id) ?? 0;
            const rowPercent = goalPercent(words, node.wordGoal);
            const isChapter = node.level === chapters;
            const isScene = node.level >= scenes && !node.children.length;
            // Scène dont la narration s'écarte du reste du roman : un simple triangle, le détail au survol.
            const narrationWarning = isScene
              ? [
                  report.personChanges.has(node.id) && t("progress.personChange", { usual: personLabel }),
                  report.tenseChanges.has(node.id) && t("progress.tenseChange", { usual: tenseLabel }),
                ]
                  .filter(Boolean)
                  .join("\n")
              : "";
            return (
              <tr
                key={node.id}
                // Double-clic sur la ligne : ouvre la fiche (objectif et état se modifient avec « ⋯ »).
                onDoubleClick={onRowDoubleClick(() => onOpenFeature(structureNodeTabId(node.id)))}
                title={doubleClickHint("openSheet")}
                className={cn("h-17 border-b last:border-0 hover:bg-muted/30", node.level < chapters && "bg-muted/20 font-medium")}
              >
                <td className="px-4 py-1.5">
                  <div className="flex items-center gap-1" style={{ paddingLeft: `${depth * 1.1}rem` }}>
                    {node.children.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggle(node.id)}
                        className="rounded-md p-0.5 text-muted-foreground hover:bg-muted"
                        aria-expanded={!collapsed.has(node.id)}
                        aria-label={t(collapsed.has(node.id) ? "progress.expand" : "progress.collapse", { name: labelOf(node) })}
                      >
                        <DisclosureIcon open={!collapsed.has(node.id)} />
                      </button>
                    ) : (
                      <span className="w-5 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFeature(structureNodeTabId(node.id))}
                      title={`${labelOf(node)}\n${t("progress.open")}`}
                      className="truncate text-left hover:text-primary hover:underline"
                    >
                      {labelOf(node)}
                    </button>
                    {narrationWarning && (
                      <span role="img" aria-label={narrationWarning} title={narrationWarning} className="ml-1 shrink-0 text-warning">
                        <AlertTriangle className="size-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{words.toLocaleString()}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{node.wordGoal ? node.wordGoal.toLocaleString() : null}</td>
                <td className="px-3 py-1.5">
                  {rowPercent !== null && (
                    <div className="flex items-center gap-2" title={rowPercent >= 100 ? t("progress.over") : t("progress.under")}>
                      <ProgressBar percent={rowPercent} className="hidden @4xl:block" />
                      <span className="w-12 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {t("percent", { value: rowPercent })}
                      </span>
                    </div>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  {isChapter && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <StatusMark color={STATUS_COLORS[statusOf(node)]} progress={statusProgress(WRITING_STATUSES, statusOf(node))} />
                      {t(`status.${statusOf(node)}`)}
                    </span>
                  )}
                </td>
                <td className="py-1.5 pr-4 pl-2 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-haspopup="dialog"
                    aria-label={t("progress.more", { name: labelOf(node) })}
                    title={t("progress.more", { name: labelOf(node) })}
                    onClick={() => onEdit(node)}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

interface StatusSelectProps<T extends WritingStatus | "all"> {
  id?: string;
  value: T;
  onChange: (value: T) => void;
  /** Premier choix « Tous » (filtre) ; absent : seulement les états. */
  allLabel?: string;
  /** Nombre de chapitres de chaque état, affiché après son nom. */
  counts?: Record<WritingStatus, number>;
  disabled?: boolean;
  className?: string;
}

/** Choix d'un état de rédaction, avec sa couleur à gauche (dans la liste et dans le champ). */
function StatusSelect<T extends WritingStatus | "all">({ id, value, onChange, allLabel, counts, disabled, className }: StatusSelectProps<T>) {
  const { t } = useTranslation("novel");
  return (
    <span className="relative block">
      {value !== "all" && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-2 -translate-y-1/2 rounded-full"
          style={{ backgroundColor: STATUS_COLORS[value as WritingStatus] }}
        />
      )}
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className={cn(fieldClass, value !== "all" && "pl-7", className)}
      >
        {allLabel !== undefined && (
          <option value="all" className="option-dot">
            {allLabel}
          </option>
        )}
        {WRITING_STATUSES.map((status) => (
          <option key={status} value={status} className="option-dot" style={{ "--option-dot": STATUS_COLORS[status] } as CSSProperties}>
            {counts ? `${t(`status.${status}`)} (${counts[status]})` : t(`status.${status}`)}
          </option>
        ))}
      </select>
    </span>
  );
}

interface EditDialogProps {
  name: string;
  goal: number | null;
  /** État de rédaction ; `null` : l'élément n'en a pas (partie, scène). */
  status: WritingStatus | null;
  onClose: () => void;
  onSave: (changes: Partial<NovelFields>) => void;
}

/** Petite fenêtre du bouton « ⋯ » : l'objectif et, pour un chapitre, l'état. */
function EditDialog({ name, goal, status, onClose, onSave }: EditDialogProps) {
  const { t } = useTranslation(["novel", "common"]);
  const [nextGoal, setNextGoal] = useState(goal);
  const [nextStatus, setNextStatus] = useState(status);
  const id = useId();

  function save() {
    const changes: Partial<NovelFields> = {};
    // Champ vidé (ou 0) : plus d'objectif.
    if ((nextGoal || null) !== goal) changes.wordGoal = nextGoal || null;
    if (nextStatus && nextStatus !== status) changes.writingStatus = nextStatus;
    if (Object.keys(changes).length > 0) onSave(changes);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogHeader>
        <DialogTitle>{name}</DialogTitle>
      </DialogHeader>
      <div className="mt-5 flex flex-wrap gap-5">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-goal`} className="block text-sm font-medium">
            {t("progress.goalWords")}
          </label>
          <NumberStepper id={`${id}-goal`} value={nextGoal} min={0} step={100} allowEmpty onChange={setNextGoal} valueClassName="w-24" />
        </div>
        {nextStatus && (
          <div className="min-w-40 flex-1 space-y-1.5">
            <label htmlFor={`${id}-status`} className="block text-sm font-medium">
              {t("progress.statusColumn")}
            </label>
            <StatusSelect id={`${id}-status`} value={nextStatus} onChange={setNextStatus} className="h-9" />
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {t("common:actions.cancel")}
        </Button>
        <Button onClick={save}>{t("common:actions.save")}</Button>
      </DialogFooter>
    </Dialog>
  );
}

/**
 * Manuscrit face à l'objectif du roman : mots écrits, objectif, reste (ou
 * dépassement) et barre. L'objectif se règle dans Paramètres du projet ›
 * Statut et organisation ; le bouton, en haut à droite, y mène.
 */
function ManuscriptGoalCard({ total, goal, percent, onEditGoal }: { total: number; goal: number | null; percent: number | null; onEditGoal: () => void }) {
  const { t } = useTranslation("novel");
  const reached = goal !== null && total >= goal;
  const stat = "min-w-0 space-y-1";
  const statLabel = "text-xs font-medium uppercase tracking-wide text-muted-foreground";
  const statValue = "truncate text-2xl font-semibold tabular-nums";

  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <h2 className="font-semibold">{t("progress.manuscript")}</h2>
        <Button type="button" variant="outline" size="sm" onClick={onEditGoal}>
          <Settings2 />
          {goal ? t("progress.editGoal") : t("progress.setGoal")}
        </Button>
      </header>
      <div className="space-y-4 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className={stat}>
            <p className={statLabel}>{t("progress.written")}</p>
            <p className={statValue}>{total.toLocaleString()}</p>
          </div>
          <div className={stat}>
            <p className={statLabel}>{t("progress.goal")}</p>
            <p className={cn(statValue, !goal && "text-muted-foreground")}>{goal ? goal.toLocaleString() : "—"}</p>
          </div>
          {goal ? (
            <div className={stat}>
              <p className={statLabel}>{reached ? t("progress.beyond") : t("progress.left")}</p>
              <p className={cn(statValue, reached && "text-success")}>{reached ? `+${(total - goal).toLocaleString()}` : (goal - total).toLocaleString()}</p>
            </div>
          ) : null}
        </div>
        {goal && percent !== null ? (
          <div className="space-y-1.5">
            {/* Objectif atteint : plus de barre, le texte suffit. */}
            {!reached && <ProgressBar percent={percent} className="h-2" />}
            <p className={cn("text-sm tabular-nums", reached ? "text-success" : "text-muted-foreground")}>
              {reached
                ? t("progress.reachedTimes", { times: (total / goal).toLocaleString(undefined, { maximumFractionDigits: 1 }) })
                : t("percent", { value: percent })}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("progress.noGoal")}</p>
        )}
      </div>
    </section>
  );
}

/** Carte à chiffres (Manuscrit, Aujourd'hui) : en-tête, trois chiffres, barre et légende. */
function StatCardSkeleton({ action }: { action: string }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <SkeletonLine className="text-base" width="w-28" />
        <Skeleton className={cn("h-8 rounded-md", action)} />
      </div>
      <div className="space-y-4 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((stat) => (
            <div key={stat} className="space-y-1">
              <SkeletonLine className="text-xs" width="w-24" />
              <SkeletonLine className="text-2xl" width="w-20" />
            </div>
          ))}
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-2 rounded-full" />
          <SkeletonLine className="text-sm" width="w-28" />
        </div>
      </div>
    </div>
  );
}

/** Chargement du suivi de rédaction : mêmes blocs que l'onglet ouvert (deux cartes, ou tableau). */
function ProgressSkeleton({ label, tab }: { label: string; tab: ProgressTab }) {
  if (tab === "goals") {
    return (
      <SkeletonStatus label={label} className="space-y-6">
        <StatCardSkeleton action="w-40" />
        <StatCardSkeleton action="w-8" />
      </SkeletonStatus>
    );
  }
  return (
    <SkeletonStatus label={label} className="space-y-6">
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex gap-10 border-b bg-muted/40 px-4 py-4 text-xs">
          <SkeletonLine width="w-16" />
          <SkeletonLine className="ml-auto" width="w-10" />
          <SkeletonLine width="w-12" />
        </div>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex min-h-17 items-center gap-3 border-b px-4 text-sm last:border-0">
            <span className="w-5 shrink-0" />
            <SkeletonLine className="min-w-0 flex-1" width={widthAt(index)} />
            <SkeletonLine className="w-16" width="w-full" />
            <Skeleton className="h-1.5 w-32 rounded-full" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}
