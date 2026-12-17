import { NumberStepper } from "@/components/common/NumberStepper";
import { StatusMark, statusProgress } from "@/components/common/StatusMark";
import { useCallback, useEffect, useMemo, useState } from "react";
import { doubleClickHint, onRowDoubleClick } from "@/lib/doubleClick";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChevronDown, ChevronRight, Settings2, X } from "lucide-react";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { useManuscript } from "@/components/novel/useManuscript";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { PageShell } from "@/components/workspace/views/PageShell";
import { WritingTodayCard } from "@/components/novel/WritingToday";
import { SETTINGS_PREFIX, type WorkspaceFeature } from "@/components/workspace/modules";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fullName } from "@/lib/characters";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { readStored, writeStored } from "@/lib/storage";
import { chapterLevel, goalPercent, narrationReport, sceneLevel, STATUS_COLORS, statusOf } from "@/lib/novel";
import { buildStructureTree, structureNodeTabId, type StructureTreeNode } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { useProjectCharacters } from "@/stores/characterStore";
import { useProjectStructureLinks, useStructureStore } from "@/stores/structureStore";
import { WRITING_STATUSES, type NovelFields, type Project, type StructureNode, type WritingStatus } from "@/types";
import { IconSwap } from "@/components/common/IconSwap";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

interface ProgressViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Suivi de rédaction d'un roman : mots et objectifs (manuscrit, parties,
 * chapitres, scènes), états de rédaction des chapitres, et narration des
 * scènes avec les changements de personne ou de temps signalés.
 */
export function ProgressView({ project, feature, onOpenFeature }: ProgressViewProps) {
  const { t } = useTranslation("novel");
  const { structure, labelOf } = useProjectStructure(project.id);
  const label = useCallback((node: StructureNode) => labelOf(node), [labelOf]);
  const manuscript = useManuscript(project.id, label);
  const links = useProjectStructureLinks(project.id);
  const { characters } = useProjectCharacters(project.id);
  const applyNode = useStructureStore((s) => s.applyNode);

  const [filter, setFilter] = useState<WritingStatus | "all">("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Message de narration masqué : il revient si la narration change.
  const narrationKey = `ganis-narration-dismissed:${project.id}`;
  const [narrationDismissed, setNarrationDismissed] = useState(() => readStored(narrationKey));
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "novel:progress");
  };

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

  const povOf = (nodeId: string) => {
    const id = links?.characters.find((l) => l.nodeId === nodeId && l.role === "pov")?.characterId;
    const character = id ? characters.find((c) => c.id === id) : undefined;
    return character ? fullName(character) : null;
  };

  async function saveFields(node: StructureNode, changes: Partial<NovelFields>) {
    setError(null);
    try {
      const saved = await api.setStructureNodeNovel(project.id, node.id, {
        wordGoal: node.wordGoal,
        writingStatus: node.writingStatus,
        narrativePerson: node.narrativePerson,
        narrativeTense: node.narrativeTense,
        ...changes,
      });
      applyNode(project.id, saved);
    } catch (e) {
      setError(errorText(e));
    }
  }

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

  if (!structure || !manuscript.ready) {
    return (
      <PageShell title={feature.label}>
        <ProgressSkeleton label={t("text.loading")} />
      </PageShell>
    );
  }

  const rows: Array<{ node: StructureTreeNode; depth: number }> = [];
  const walk = (list: StructureTreeNode[], depth: number) => {
    for (const node of list) {
      if (!matches(node)) continue;
      rows.push({ node, depth });
      if (!collapsed.has(node.id)) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const personLabel = report.person ? t(`personShort.${report.person}`) : "";
  const tenseLabel = report.tense ? t(`tense.${report.tense}`).toLowerCase() : "";
  const changes = new Set([...report.personChanges, ...report.tenseChanges]).size;
  const narrationSignature = `${report.person ?? ""}|${report.tense ?? ""}|${changes}`;
  const dismissNarration = () => {
    writeStored(narrationKey, narrationSignature);
    setNarrationDismissed(narrationSignature);
  };

  return (
    <PageShell title={feature.label}>
      <div className="space-y-6">
        {/* Manuscrit et objectif (l'objectif se règle dans les paramètres du projet) */}
        <ManuscriptGoalCard total={total} goal={goal} percent={percent} onEditGoal={() => onOpenFeature(`${SETTINGS_PREFIX}status`)} />

        {/* Aujourd'hui : objectif quotidien, séance, série */}
        <WritingTodayCard projectId={project.id} />

        {/* États des chapitres */}
        <section className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-muted-foreground">{t("progress.filter")}</span>
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label={t("progress.all")} count={chapterNodes.length} />
          {WRITING_STATUSES.map((status) => (
            <FilterChip
              key={status}
              active={filter === status}
              onClick={() => setFilter(filter === status ? "all" : status)}
              label={t(`status.${status}`)}
              count={counts[status]}
              color={STATUS_COLORS[status]}
            />
          ))}
        </section>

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
          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-4 font-medium">{t("progress.element")}</th>
                  <th className="px-3 py-4 text-right font-medium">{t("progress.words")}</th>
                  <th className="px-3 py-4 text-right font-medium">{t("progress.goalColumn")}</th>
                  <th className="w-32 px-3 py-4 font-medium" />
                  <th className="px-3 py-4 font-medium">{t("progress.statusColumn")}</th>
                  <th className="px-3 py-4 font-medium">{t("progress.narration")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ node, depth }) => {
                  const words = manuscript.totals.get(node.id) ?? 0;
                  const rowPercent = goalPercent(words, node.wordGoal);
                  const isChapter = node.level === chapters;
                  const isScene = node.level >= scenes && !node.children.length;
                  const pov = isScene ? povOf(node.id) : null;
                  return (
                    <tr
                      key={node.id}
                      // Double-clic sur la ligne : ouvre la fiche (statut et objectif restent modifiables à côté).
                      onDoubleClick={onRowDoubleClick(() => onOpenFeature(structureNodeTabId(node.id)))}
                      title={doubleClickHint("openSheet")}
                      className={cn("border-b last:border-0 hover:bg-muted/30", node.level < chapters && "bg-muted/20 font-medium")}
                    >
                      <td className="px-4 py-1.5">
                        <div className="flex items-center gap-1" style={{ paddingLeft: `${depth * 1.1}rem` }}>
                          {node.children.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => toggle(node.id)}
                              className="rounded-md p-0.5 text-muted-foreground hover:bg-muted"
                              aria-expanded={!collapsed.has(node.id)}
                            >
                              <IconSwap state={collapsed.has(node.id)}>
                                {collapsed.has(node.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                              </IconSwap>
                            </button>
                          ) : (
                            <span className="w-5" />
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenFeature(structureNodeTabId(node.id))}
                            title={t("progress.open")}
                            className="truncate text-left hover:text-primary hover:underline"
                          >
                            {labelOf(node)}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{words.toLocaleString()}</td>
                      <td className="px-3 py-1.5 text-right">
                        <GoalInput
                          value={node.wordGoal}
                          onCommit={(value) => void saveFields(node, { wordGoal: value })}
                          label={`${t("progress.goalColumn")} — ${labelOf(node)}`}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        {rowPercent !== null && (
                          <div className="flex items-center gap-2" title={rowPercent >= 100 ? t("progress.over") : t("progress.under")}>
                            <ProgressBar percent={rowPercent} />
                            <span className="w-12 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                              {t("percent", { value: rowPercent })}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        {isChapter && (
                          <span className="inline-flex items-center gap-1.5">
                            <StatusMark color={STATUS_COLORS[statusOf(node)]} progress={statusProgress(WRITING_STATUSES, statusOf(node))} />
                            <select
                              aria-label={`${t("progress.statusColumn")} — ${labelOf(node)}`}
                              value={statusOf(node)}
                              onChange={(e) => void saveFields(node, { writingStatus: e.target.value as WritingStatus })}
                              className="h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                            >
                              {WRITING_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {t(`status.${status}`)}
                                </option>
                              ))}
                            </select>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-xs">
                        {isScene && (
                          <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                            <span className="text-foreground">{pov ?? t("progress.povMissing")}</span>
                            {node.narrativePerson && (
                              <NarrationTag
                                text={t(`personShort.${node.narrativePerson}`)}
                                warning={report.personChanges.has(node.id) ? t("progress.personChange", { usual: personLabel }) : null}
                              />
                            )}
                            {node.narrativeTense && (
                              <NarrationTag
                                text={t(`tense.${node.narrativeTense}`)}
                                warning={report.tenseChanges.has(node.id) ? t("progress.tenseChange", { usual: tenseLabel }) : null}
                              />
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}

function FilterChip({ active, onClick, label, count, color }: { active: boolean; onClick: () => void; label: string; count: number; color?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors hover:bg-muted",
        active && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
      )}
    >
      {color && <span className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
      {label}
      <span className={cn("tabular-nums", active ? "opacity-80" : "text-muted-foreground")}>{count}</span>
    </button>
  );
}

function NarrationTag({ text, warning }: { text: string; warning: string | null }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-px", warning && "border-warning/60 bg-warning/10 text-foreground")}
      title={warning ?? undefined}
    >
      {warning && <AlertTriangle className="size-3 text-warning" aria-hidden="true" />}
      {text}
    </span>
  );
}

/** Objectif modifiable dans une ligne du tableau (enregistré en quittant le champ). */
function GoalInput({ value, onCommit, label }: { value: number | null; onCommit: (value: number | null) => void; label: string }) {
  const [draft, setDraft] = useState(value ? String(value) : "");
  useEffect(() => setDraft(value ? String(value) : ""), [value]);
  const commit = (text = draft) => {
    const parsed = text.trim() === "" ? null : Number.parseInt(text, 10);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) return setDraft(value ? String(value) : "");
    if ((parsed || null) !== value) onCommit(parsed || null);
  };
  return (
    <NumberStepper
      value={value ?? null}
      min={0}
      step={100}
      allowEmpty
      aria-label={label}
      onChange={(next) => {
        const text = next === null ? "" : String(Math.round(next));
        setDraft(text);
        commit(text);
      }}
      size="sm"
      valueClassName="w-16"
    />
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

/** Chargement du suivi de rédaction : mêmes blocs que la page (deux cartes, filtres, tableau des chapitres). */
function ProgressSkeleton({ label }: { label: string }) {
  return (
    <SkeletonStatus label={label} className="space-y-6">
      <StatCardSkeleton action="w-40" />
      <StatCardSkeleton action="w-44" />
      <div className="flex flex-wrap items-center gap-2">
        <SkeletonLine className="mr-1 text-sm" width="w-14" />
        {[0, 1, 2, 3].map((chip) => (
          <Skeleton key={chip} className="h-7 w-24 rounded-full" />
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex gap-10 border-b bg-muted/40 px-4 py-4 text-xs">
          <SkeletonLine width="w-16" />
          <SkeletonLine className="ml-auto" width="w-10" />
          <SkeletonLine width="w-12" />
        </div>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex min-h-9 items-center gap-3 border-b px-4 text-sm last:border-0">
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
