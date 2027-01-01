import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronLeft, ChevronRight, Eye, Pencil, PanelLeftClose, PanelLeftOpen, Plus, Rows3, StepForward } from "lucide-react";
import { usePlotLinks } from "@/components/plot/usePlotLinks";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { fieldClass } from "@/components/workspace/views/PageShell";
import { laneOf, momentNumber, tourList, type TourMode, EMPTY_FILTER } from "@/lib/plot";
import { cn } from "@/lib/utils";
import { usePlotStore, useProjectPlot } from "@/stores/plotStore";
import { PlotPanel } from "@/components/plot/PlotPanel";
import { addEventSmart } from "@/components/plot/actions";
import { ActionMenu } from "@/components/documents/ActionMenu";
import { IconSwap } from "@/components/common/IconSwap";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { readStored, writeStored } from "@/lib/storage";
import { ResizableToc, readTocWidth } from "@/components/common/ResizableToc";
import { EventReading } from "@/components/plot/PlotEventReading";

const TOC_KEY = "ganis.plot.reading.toc";
const TOC_WIDTH_KEY = "ganis.plot.reading.tocWidth";
const MODE_KEY = "ganis.plot.reading.mode";

interface PlotReadingViewProps {
  projectId: string;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Lecture de l'histoire : les événements dans l'ordre où le lecteur les
 * découvre (ou l'ordre du plan, ou le long d'une trame), chacun avec tout
 * ce qui s'y rattache dans le projet : point de vue et personnages
 * présents (et leurs relations), lieu, chapitre du découpage et ses
 * documents, notes, causes et conséquences, questions, indices et
 * révélations. Pas à pas, ou en continu comme un manuscrit.
 */
export function PlotReadingView({ projectId, feature, onOpenFeature }: PlotReadingViewProps) {
  const { t } = useTranslation("plot");
  const { data, loading, error } = useProjectPlot(projectId);
  const links = usePlotLinks(projectId);
  const focusRequest = usePlotStore((s) => s.focusRequest);
  const requestFocus = usePlotStore((s) => s.requestFocus);
  const select = usePlotStore((s) => s.select);
  const selection = usePlotStore((s) => s.selection);
  // Panneau de modification à droite (le même que sur le plateau) : fermé
  // à chaque ouverture de la lecture ; il ne s'affiche que sur « Modifier ».
  const [editing, setEditing] = useState(false);

  // Deux lectures : par plan (ordre du plateau, moment par moment) ou
  // par trame (une seule trame du début à la fin).
  const [mode, setMode] = useState<TourMode>("structure");
  const [laneId, setLaneId] = useState<string | null>(null);
  const [continuous, setContinuous] = useState(() => {
    try {
      return readStored(MODE_KEY) === "continuous";
    } catch {
      return false;
    }
  });
  const [toc, setToc] = useState(() => {
    try {
      return readStored(TOC_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [currentId, setCurrentId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const skipObserver = useRef(false);

  const effectiveLane = mode === "lane" ? (laneId ?? data?.lanes.find((l) => l.main)?.id ?? data?.lanes[0]?.id ?? null) : null;
  const list = useMemo(() => (data ? tourList(data, mode, effectiveLane, links.structureOrder) : []), [data, mode, effectiveLane, links.structureOrder]);

  // Point de départ : l'événement demandé par un autre onglet, sinon le premier.
  useEffect(() => {
    if (!list.length) return;
    if (focusRequest && list.some((e) => e.id === focusRequest.eventId) && Date.now() - focusRequest.at < 10_000) {
      setCurrentId(focusRequest.eventId);
    } else if (!currentId || !list.some((e) => e.id === currentId)) {
      setCurrentId(list[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length > 0, focusRequest?.at, mode, effectiveLane]);

  const index = Math.max(
    0,
    list.findIndex((e) => e.id === currentId),
  );
  const current = list[index];

  // Le panneau montre l'événement qu'on lit.
  useEffect(() => {
    if (editing && current && !(selection?.type === "event" && selection.id === current.id)) select({ type: "event", id: current.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, current?.id]);

  // Déplacé dans une autre trame (lecture par trame) : la lecture le suit.
  const edited = editing && selection?.type === "event" ? data?.events.find((e) => e.id === selection.id) : undefined;
  useEffect(() => {
    if (!edited) return;
    if (mode === "lane" && edited.laneId !== effectiveLane) setLaneId(edited.laneId);
    if (currentId !== edited.id) setCurrentId(edited.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edited?.id, edited?.laneId]);

  const go = useCallback(
    (id: string) => {
      setCurrentId(id);
      if (continuous) {
        skipObserver.current = true;
        scrollRef.current?.querySelector(`[data-reading="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
        window.setTimeout(() => (skipObserver.current = false), 700);
      } else {
        scrollRef.current?.scrollTo({ top: 0 });
      }
    },
    [continuous],
  );

  // Clavier : ← → (pas à pas), Début, Fin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!scrollRef.current?.isConnected || scrollRef.current.offsetParent === null) return;
      if (e.key === "ArrowRight" && list[index + 1]) {
        e.preventDefault();
        go(list[index + 1].id);
      } else if (e.key === "ArrowLeft" && list[index - 1]) {
        e.preventDefault();
        go(list[index - 1].id);
      } else if (e.key === "Home" && list.length) {
        e.preventDefault();
        go(list[0].id);
      } else if (e.key === "End" && list.length) {
        e.preventDefault();
        go(list[list.length - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list, index, go]);

  // En continu : l'événement au milieu de l'écran devient l'événement courant.
  useEffect(() => {
    if (!continuous || !scrollRef.current) return;
    const root = scrollRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        if (skipObserver.current) return;
        for (const entry of entries) if (entry.isIntersecting) setCurrentId((entry.target as HTMLElement).dataset.reading ?? null);
      },
      { root, rootMargin: "-45% 0px -50% 0px" },
    );
    root.querySelectorAll("[data-reading]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [continuous, list]);

  // Arrivée en continu : se placer sur l'événement courant.
  useEffect(() => {
    if (continuous && currentId) {
      requestAnimationFrame(() => scrollRef.current?.querySelector(`[data-reading="${CSS.escape(currentId)}"]`)?.scrollIntoView({ block: "start" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [continuous]);

  if (loading || !data) {
    if (error) {
      return (
        <main className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
          <p role="alert" className="text-destructive">
            {error}
          </p>
        </main>
      );
    }
    return <PlotReadingSkeleton label={t("loading")} toc={toc} />;
  }

  const setPref = (key: string, value: string) => {
    try {
      writeStored(key, value);
    } catch {
      // Préférence gardée pour cette séance.
    }
  };

  const modes: TourMode[] = ["structure", "lane"];

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{feature.label}</h1>

      {/* Barre de lecture */}
      <div className="flex flex-wrap items-center gap-2 border-b bg-card/60 px-3 py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            setToc(!toc);
            setPref(TOC_KEY, toc ? "0" : "1");
          }}
          aria-label={t("reading.toc")}
          aria-expanded={toc}
          title={t("reading.toc")}
        >
          <IconSwap state={toc}>{toc ? <PanelLeftClose /> : <PanelLeftOpen />}</IconSwap>
        </Button>
        {/* Même sélecteur que le Chemin de fer : cadre, choix actif en bleu. */}
        <div className={SEGMENTED_GROUP} role="tablist" aria-label={t("tour.order")}>
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              title={t(`tour.modes.${m}Hint`)}
              onClick={() => {
                setMode(m);
                if (m === "lane" && current) setLaneId(current.laneId);
              }}
              className={cn(SEGMENTED_ITEM, mode === m && SEGMENTED_ON)}
            >
              {t(`reading.modes.${m as "structure" | "lane"}`)}
            </button>
          ))}
        </div>
        <div className={SEGMENTED_GROUP} role="group" aria-label={t("reading.display")}>
          <button
            type="button"
            aria-pressed={!continuous}
            aria-label={t("reading.step")}
            title={t("reading.step")}
            onClick={() => {
              setContinuous(false);
              setPref(MODE_KEY, "step");
            }}
            className={cn(SEGMENTED_ITEM, !continuous && SEGMENTED_ON)}
          >
            <StepForward className="size-4" />
          </button>
          <button
            type="button"
            aria-pressed={continuous}
            aria-label={t("reading.continuous")}
            title={t("reading.continuous")}
            onClick={() => {
              setContinuous(true);
              setPref(MODE_KEY, "continuous");
            }}
            className={cn(SEGMENTED_ITEM, continuous && SEGMENTED_ON)}
          >
            <Rows3 className="size-4" />
          </button>
        </div>
        {/* Trame suivie : après les deux réglages, pour ne pas s'intercaler entre eux. */}
        {mode === "lane" && (
          <select
            aria-label={t("tour.pickLane")}
            value={effectiveLane ?? ""}
            onChange={(e) => setLaneId(e.target.value)}
            className={cn(fieldClass, "h-8 w-44 min-w-0")}
          >
            {data.lanes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          {list.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
              {index + 1} / {list.length}
            </span>
          )}
          <Button
            variant="outline"
            size="icon-sm"
            disabled={index <= 0}
            onClick={() => go(list[index - 1].id)}
            aria-label={t("tour.previous")}
            title={`${t("tour.previous")} (←)`}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={index >= list.length - 1}
            onClick={() => go(list[index + 1].id)}
            aria-label={t("tour.next")}
            title={`${t("tour.next")} (→)`}
          >
            <ChevronRight />
          </Button>
          {current && (
            <Button
              variant={editing ? "secondary" : "outline"}
              size="sm"
              aria-pressed={editing}
              onClick={() => {
                setEditing(!editing);
              }}
              title={t("reading.editHint")}
            >
              <Pencil />
              {t("reading.edit")}
            </Button>
          )}
          {/* Actions moins courantes : rangées dans « … ». */}
          <ActionMenu
            label={t("toolbar.more")}
            items={[
              {
                id: "new",
                label: t("reading.newEvent"),
                icon: Plus,
                run: () => {
                  // Juste après l'événement lu, dans sa trame (comme sur le plateau).
                  if (current) select({ type: "event", id: current.id });
                  const id = addEventSmart(projectId);
                  if (!id) return;
                  setCurrentId(id);
                  setEditing(true);
                },
              },
              {
                id: "board",
                label: t("reading.showOnBoard"),
                icon: Eye,
                disabled: !current,
                run: () => {
                  if (!current) return;
                  requestFocus(current.id);
                  onOpenFeature("plot.board");
                },
              },
            ]}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {toc && list.length > 0 && (
          <ResizableToc label={t("reading.toc")} storageKey={TOC_WIDTH_KEY}>
            {list.map((event, i) => {
              const act = data.acts[event.row];
              const showAct = act && (i === 0 || mode !== "structure" || list[i - 1].row !== event.row);
              const lane = laneOf(data, event.laneId);
              return (
                <div key={event.id}>
                  {showAct && mode === "structure" && (
                    <p className="px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{act}</p>
                  )}
                  <div className={cn("group/toc flex items-center hover:bg-muted", event.id === current?.id && "bg-muted")}>
                    <button
                      type="button"
                      onClick={() => go(event.id)}
                      aria-current={event.id === current?.id ? "true" : undefined}
                      className={cn("flex min-w-0 flex-1 items-start gap-2 py-3 pr-3 pl-3 text-left text-sm", event.id === current?.id && "font-medium")}
                    >
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: lane?.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{event.title || t("untitled")}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {event.nodeId && links.nodePath(event.nodeId)
                            ? links.nodePath(event.nodeId)
                            : `${lane?.name}, ${t("board.moment", { number: momentNumber(event.row) }).toLowerCase()}`}
                        </span>
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </ResizableToc>
        )}

        <div ref={scrollRef} className="screen-scroll min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          {!list.length ? (
            <div className="mx-auto max-w-md px-6 py-16 text-center text-sm text-muted-foreground">
              <BookOpen className="mx-auto mb-3 size-8" />
              <p className="font-medium text-foreground">{t("reading.emptyTitle")}</p>
              <p className="mt-1">{t("reading.emptyHint")}</p>
              <Button className="mt-4" onClick={() => onOpenFeature("plot.board")}>
                {t("reading.openBoard")}
              </Button>
            </div>
          ) : continuous ? (
            <div className="mx-auto max-w-3xl px-6 py-8">
              {list.map((event, i) => (
                <div key={event.id} data-reading={event.id} className={cn("scroll-mt-4", i > 0 && "mt-10 border-t pt-10")}>
                  <EventReading projectId={projectId} data={data} links={links} event={event} onGo={go} onOpenFeature={onOpenFeature} compact />
                </div>
              ))}
            </div>
          ) : (
            current && (
              <div className="mx-auto max-w-3xl px-6 py-8">
                <EventReading projectId={projectId} data={data} links={links} event={current} onGo={go} onOpenFeature={onOpenFeature} />
              </div>
            )
          )}
        </div>

        {/* Modifier l'événement lu : trame, moment, date, statut, personnages… */}
        {editing && current && selection?.type === "event" && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l bg-card" aria-label={t("reading.editPanel")}>
            <PlotPanel
              projectId={projectId}
              data={data}
              links={links}
              onOpenFeature={onOpenFeature}
              onStartTour={() => onOpenFeature("plot.board")}
              filter={EMPTY_FILTER}
              onFilter={() => {}}
              inReading
              // La croix ferme l'édition : le bouton « Modifier » se relâche aussi.
              onClose={() => setEditing(false)}
            />
          </aside>
        )}
      </div>
    </main>
  );
}

/**
 * Chargement de la lecture de l'intrigue : même barre d'outils, même
 * sommaire (actes, événements) et un événement (étiquettes, titre, note,
 * sections repliables).
 */
function PlotReadingSkeleton({ label, toc }: { label: string; toc: boolean }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <SkeletonStatus label={label} className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b bg-card/60 px-3 py-2">
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="h-8 w-48 rounded-md" />
          <Skeleton className="h-8 w-16 rounded-md" />
          <Skeleton className="h-8 w-44 rounded-lg" />
          <div className="ml-auto flex items-center gap-1.5">
            <SkeletonLine className="text-xs" width="w-10" />
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {toc && (
            <div className="max-w-1/2 shrink-0 border-r bg-card/40 py-2" style={{ width: readTocWidth(TOC_WIDTH_KEY) }}>
              {[0, 1].map((act) => (
                <div key={act}>
                  <SkeletonLine className="px-3 pt-3 pb-1 text-xs" width="w-16" />
                  {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="flex min-h-15 items-center gap-2 px-3 text-sm">
                      <Skeleton className="size-2 shrink-0 rounded-full" />
                      <SkeletonLine className="min-w-0 flex-1" width={widthAt(act * 4 + index)} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="mx-auto max-w-3xl px-6 py-8">
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-14 rounded" />
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <SkeletonLine className="mt-3 text-3xl leading-tight" width="w-2/3" />
              <div className="mt-5 max-w-[68ch] font-serif text-[1.1rem] leading-8">
                {["w-full", "w-full", "w-11/12", "w-2/5"].map((width, index) => (
                  <SkeletonLine key={index} width={width} />
                ))}
              </div>
              <div className="mt-8 space-y-2.5">
                {[0, 1, 2].map((section) => (
                  <div key={section} className="flex min-h-11 items-center gap-2.5 rounded-xl border bg-card/60 px-4 py-2.5 text-sm">
                    <Skeleton className="size-4 shrink-0 rounded" />
                    <SkeletonLine width={widthAt(section + 2)} className="w-32" />
                    <Skeleton className="ml-auto size-4 shrink-0 rounded" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </SkeletonStatus>
    </main>
  );
}
