import { doubleClickHint } from "@/lib/doubleClick";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpenText, FileText, ListTree, PanelLeftClose, PanelLeftOpen, PenLine, RefreshCw, FileUp } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { ExportMenu } from "@/components/novel/ExportMenu";
import { useManuscript } from "@/components/novel/useManuscript";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { goalPercent, readingMinutes, type ManuscriptEntry } from "@/lib/novel";
import { authorName, htmlToBlocks, type ExportBlock, type ExportDocument } from "@/lib/novelExport";
import { structureNodeTabId } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";
import type { Project, StructureNode } from "@/types";
import "@/components/novel/manuscript.css";
import { ResizableToc, readTocWidth } from "@/components/common/ResizableToc";
import { IconSwap } from "@/components/common/IconSwap";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { readStored, writeStored } from "@/lib/storage";

interface ManuscriptViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

const TOC_KEY = "ganis.manuscript.toc";
const TOC_WIDTH_KEY = "ganis.manuscript.tocWidth";

/**
 * Manuscrit continu : le roman d'un seul tenant, assemblé dans l'ordre du
 * plan à partir du texte des scènes (fiche, sinon documents texte). Aucune
 * copie n'est gardée : déplacer une scène dans le plan la déplace ici.
 */
export function ManuscriptView({ project, feature, onOpenFeature }: ManuscriptViewProps) {
  const { t, i18n } = useTranslation("novel");
  const { structure, labelOf } = useProjectStructure(project.id);
  const author = useAuthStore((s) => authorName(s.user));
  const label = useCallback((node: StructureNode) => labelOf(node), [labelOf]);
  const manuscript = useManuscript(project.id, label);
  const [toc, setToc] = useState(() => {
    try {
      return readStored(TOC_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const scrollRef = useRef<HTMLDivElement>(null);

  const total = useMemo(() => manuscript.entries.reduce((sum, e) => sum + (e.kind === "text" ? e.words : 0), 0), [manuscript.entries]);
  const goal = structure?.manuscriptGoal ?? null;
  const percent = goalPercent(total, goal);
  const headings = manuscript.entries.filter((e): e is Extract<ManuscriptEntry, { kind: "heading" }> => e.kind === "heading");

  function toggleToc() {
    setToc(!toc);
    try {
      writeStored(TOC_KEY, toc ? "0" : "1");
    } catch {
      // Préférence gardée pour cette séance.
    }
  }

  function scrollTo(nodeId: string) {
    scrollRef.current?.querySelector(`[data-manuscript="${CSS.escape(nodeId)}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  /** Document exporté : page de titre, chapitres sur une nouvelle page. */
  function buildExport(): ExportDocument {
    const blocks: ExportBlock[] = [];
    let previousHeading = false;
    for (const entry of manuscript.entries) {
      if (entry.kind === "heading") {
        blocks.push({
          type: "heading",
          level: entry.depth === 0 ? 1 : entry.depth === 1 ? 2 : 3,
          text: entry.label,
          pageBreakBefore: !previousHeading && blocks.length > 0,
        });
        previousHeading = true;
      } else {
        if (entry.breakBefore) blocks.push({ type: "sceneBreak" });
        blocks.push(...htmlToBlocks(entry.html));
        previousHeading = false;
      }
    }
    const rounded = total < 1000 ? total : Math.round(total / 1000) * 1000;
    return {
      title: project.name,
      author: author || undefined,
      language: i18n.language.slice(0, 2),
      subtitle: [...(author ? [author] : []), t("manuscript.approxWords", { words: rounded.toLocaleString() })],
      titlePage: true,
      blocks,
    };
  }

  if (!structure || !manuscript.ready) {
    return <ManuscriptSkeleton label={t("text.loading")} toc={toc} tocWidthKey={TOC_WIDTH_KEY} />;
  }

  const empty = !manuscript.entries.some((e) => e.kind === "text");

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{feature.label}</h1>

      {/* Barre du manuscrit */}
      <div className="flex flex-wrap items-center gap-3 border-b bg-card/60 px-3 py-2">
        <Button variant="ghost" size="icon-sm" onClick={toggleToc} aria-label={t("manuscript.toc")} aria-expanded={toc} title={t("manuscript.toc")}>
          <IconSwap state={toc}>{toc ? <PanelLeftClose /> : <PanelLeftOpen />}</IconSwap>
        </Button>
        {/* Une seule ligne, sobre : le nombre de mots. Durée de lecture et
            objectif sont dans l’info-bulle. */}
        <div className="flex min-w-0 items-center gap-3">
          <p
            className="truncate text-sm font-medium tabular-nums"
            title={[
              t("manuscript.reading", { minutes: readingMinutes(total).toLocaleString(i18n.language) }),
              percent !== null && goal
                ? t("manuscript.goalLine", { percent: t("percent", { value: percent }), goal: goal.toLocaleString(i18n.language) })
                : null,
            ]
              .filter(Boolean)
              .join("\n")}
          >
            {t("manuscript.words", { count: total, value: total.toLocaleString(i18n.language) })}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {manuscript.loading && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
              <LoadingDots className="size-3.5" />
              {t("manuscript.loadingDocuments")}
            </span>
          )}
          {/* Manuscrit vide : par où commencer (jamais de bouton dans le cadre vide). */}
          {empty && (
            <>
              <Button variant="outline" size="sm" onClick={() => onOpenFeature("structure.plan")}>
                <ListTree />
                {t("manuscript.openPlan")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => onOpenFeature("manuscript.import")}>
                <FileUp />
                {t("import.title")}
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={manuscript.refresh} title={t("manuscript.refresh")}>
            <RefreshCw />
            {t("manuscript.refresh")}
          </Button>
          <ExportMenu
            label={t("manuscript.export")}
            dialogTitle={t("manuscript.dialogTitle")}
            fileBase={project.name}
            build={buildExport}
            disabled={empty}
            projectId={project.id}
            epub
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Sommaire */}
        {toc && headings.length > 0 && (
          <ResizableToc label={t("manuscript.toc")} storageKey={TOC_WIDTH_KEY}>
            {headings.map((entry) => (
              <button
                key={entry.node.id}
                type="button"
                onClick={() => scrollTo(entry.node.id)}
                // Simple clic : aller au passage ; double-clic : ouvrir sa fiche.
                onDoubleClick={() => onOpenFeature(structureNodeTabId(entry.node.id))}
                title={doubleClickHint("openSheet")}
                className="flex w-full items-baseline justify-between gap-2 py-1.5 pr-3 text-left text-sm hover:bg-muted"
                style={{ paddingLeft: `${0.75 + entry.depth * 0.9}rem` }}
              >
                <span className={cn("truncate", entry.depth === 0 && "font-medium")}>{entry.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{(manuscript.totals.get(entry.node.id) ?? 0).toLocaleString()}</span>
              </button>
            ))}
          </ResizableToc>
        )}

        {/* Texte */}
        <div ref={scrollRef} className="screen-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
          {empty ? (
            <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
              <BookOpenText className="size-8 text-muted-foreground/60" aria-hidden="true" />
              <p className="mt-4 font-medium">{t("manuscript.empty")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("manuscript.emptyHint")}</p>
            </div>
          ) : (
            // Rien ne doit dépasser en largeur (pas de défilement horizontal).
            <div className="overflow-x-clip">
              <article className="manuscript mx-auto max-w-[42rem] px-8 py-12">
                <header className="mb-16 text-center">
                  <p className="manuscript-title">{project.name}</p>
                  {author && <p className="mt-2 text-sm text-muted-foreground">{author}</p>}
                </header>
                {manuscript.entries.map((entry, index) =>
                  entry.kind === "heading" ? (
                    <h2
                      key={`h-${entry.node.id}`}
                      data-manuscript={entry.node.id}
                      className={cn(
                        "manuscript-heading scroll-mt-6",
                        `depth-${Math.min(entry.depth, 2)}`,
                        // Nouveau chapitre (ou partie) après du texte : séparation nette.
                        manuscript.entries[index - 1]?.kind === "text" && "manuscript-new-section",
                      )}
                    >
                      {entry.label}
                    </h2>
                  ) : (
                    <section key={`t-${entry.node.id}`} data-manuscript={entry.node.id} className="group relative scroll-mt-6">
                      {entry.breakBefore && (
                        <p className="manuscript-break" aria-hidden="true">
                          *&nbsp;&nbsp;*&nbsp;&nbsp;*
                        </p>
                      )}
                      {/* Texte déjà nettoyé (fiche ou document) : rendu tel quel. */}
                      <div className="manuscript-text" dangerouslySetInnerHTML={{ __html: entry.html }} />
                      <div className="pointer-events-none absolute top-0 right-0 flex -translate-y-[calc(100%+0.25rem)] flex-col items-end font-sans opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => onOpenFeature(structureNodeTabId(entry.node.id))}
                          title={`${t("manuscript.editScene")} — ${labelOf(entry.node)}`}
                          className="flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-xs text-muted-foreground shadow-sm hover:text-foreground"
                        >
                          {entry.source === "documents" ? <FileText className="size-3.5" /> : <PenLine className="size-3.5" />}
                          {labelOf(entry.node)}
                        </button>
                        {entry.source === "documents" && (
                          <p className="mt-1 max-w-56 text-right text-xs leading-tight text-muted-foreground">{t("manuscript.fromDocuments")}</p>
                        )}
                      </div>
                    </section>
                  ),
                )}
              </article>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

/** Un paragraphe du manuscrit : lignes à l'interligne du livre, la première en retrait. */
function ManuscriptParagraphSkeleton({ lines, indent = true }: { lines: number; indent?: boolean }) {
  return (
    <div>
      {Array.from({ length: lines }, (_, line) => (
        <SkeletonLine key={line} className={cn(line === 0 && indent && "pl-[1.5em]")} width={line === lines - 1 ? widthAt(lines) : "w-full"} />
      ))}
    </div>
  );
}

/**
 * Chargement du manuscrit (et de la lecture de l'histoire) : même barre, même sommaire et même page de livre
 * (titre, titre de chapitre centré, paragraphes justifiés avec retrait).
 */
export function ManuscriptSkeleton({ label, toc, tocWidthKey, summary = true }: { label: string; toc: boolean; tocWidthKey: string; summary?: boolean }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SkeletonStatus label={label} className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b bg-card/60 px-3 py-2">
          <Skeleton className="size-7 rounded-md" />
          {summary && <SkeletonLine className="text-sm" width="w-28" />}
          <div className="ml-auto flex items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {toc && (
            <div className="max-w-1/2 shrink-0 border-r bg-card/40 py-2" style={{ width: readTocWidth(tocWidthKey) }}>
              {Array.from({ length: 8 }, (_, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-2 py-1.5 pr-3 text-sm"
                  style={{ paddingLeft: `${0.75 + (index % 3 === 0 ? 0 : 0.75)}rem` }}
                >
                  <SkeletonLine className="min-w-0 flex-1" width={widthAt(index)} />
                  <SkeletonLine className="text-xs" width="w-8" />
                </div>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            <div className="manuscript mx-auto max-w-[42rem] px-8 py-12">
              <div className="mb-16">
                <SkeletonLine className="manuscript-title justify-center" width="w-1/2" />
                <SkeletonLine className="mt-2 justify-center text-sm" width="w-24" />
              </div>
              <div className="manuscript-heading depth-0">
                <SkeletonLine className="justify-center" width="w-1/3" />
              </div>
              <ManuscriptParagraphSkeleton lines={5} indent={false} />
              <ManuscriptParagraphSkeleton lines={4} />
              <ManuscriptParagraphSkeleton lines={6} />
            </div>
          </div>
        </div>
      </SkeletonStatus>
    </main>
  );
}
