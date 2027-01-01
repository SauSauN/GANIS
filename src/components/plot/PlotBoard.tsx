import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Columns3, Eye, ListX, Plus } from "lucide-react";
import {
  addEvent,
  addEventSmart,
  addLane,
  createLink,
  createLinkedEvent,
  deleteEvent,
  deleteLink,
  moveEvent,
  nudgeSelected,
  openOrCreateAt,
} from "@/components/plot/actions";
import {
  cardOrigin,
  cellCenter,
  clampZoom,
  ZOOM_MAX,
  ZOOM_MIN,
  GUTTER,
  HEAD,
  metrics,
  rowAt,
  glideTo,
  inWindow,
  scrollToCell,
  scrollToLane,
  slotAt,
  TENSION_W,
} from "@/components/plot/geometry";
import { PlotBoardToolbar } from "@/components/plot/PlotBoardToolbar";
import { PlotBoardFooter } from "@/components/plot/PlotBoardFooter";
import { PlotPanel } from "@/components/plot/PlotPanel";
import { PlotStructureImportDialog, PlotTemplatesDialog } from "@/components/plot/PlotDialogs";
import { PlotTour, type TourState } from "@/components/plot/PlotTour";
import { PlotViewMenu, type PlotView } from "@/components/plot/PlotViewMenu";
import { usePlotLinks } from "@/components/plot/usePlotLinks";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { useRegisterCommands } from "@/lib/commands";
import {
  computeFocus,
  EMPTY_FILTER,
  eventOf,
  firstPlotEvent,
  filterActive,
  matchesFilter,
  occupant,
  pastRowsCount,
  rowsCount,
  visibleLanes,
  type PlotEvent,
  type PlotFilter,
} from "@/lib/plot";
import { usePlotStore, useProjectPlot } from "@/stores/plotStore";
import { useStatusZoom } from "@/stores/zoomStore";
import { BoardSvg } from "@/components/plot/BoardSvg";
import { INFO_KEY, PANEL_KEY, readView, writeView } from "@/components/plot/plotViewPrefs";
import { TensionCurve } from "@/components/plot/TensionCurve";
import { TabLoading } from "@/components/common/TabLoading";
import { readStored, writeStored } from "@/lib/storage";
import { PlotEventCard } from "@/components/plot/PlotEventCard";
import { PlotBoardOverlay, PlotLaneHeaders, PlotMoments } from "@/components/plot/PlotBoardParts";
import { handlePlotBoardKey } from "@/components/plot/plotBoardKeys";
import { usePlotAutoScroll, type Drag } from "@/components/plot/usePlotAutoScroll";
import { usePlotWindow } from "@/components/plot/usePlotWindow";

/** Partie visible d'un cadre qui défile. */
const viewOf = (el: HTMLElement) => ({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight });

interface PlotBoardProps {
  projectId: string;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Plateau de la trame : une colonne par trame, le temps vers le bas, les
 * événements dans les cases, les liens de cause à effet entre eux, la
 * colonne de tension à droite. Le panneau de droite montre ce qui est
 * choisi (événement, lien, trame, moment) ou l'ensemble du projet.
 */
export function PlotBoard({ projectId, feature, onOpenFeature }: PlotBoardProps) {
  const { t } = useTranslation(["plot", "common"]);
  const { data, loading, error } = useProjectPlot(projectId);
  const links = usePlotLinks(projectId);
  const selection = usePlotStore((s) => s.selection);
  const select = usePlotStore((s) => s.select);
  const undo = usePlotStore((s) => s.undo);
  const redo = usePlotStore((s) => s.redo);
  const canUndo = usePlotStore((s) => s.undoStack.length > 0);
  const canRedo = usePlotStore((s) => s.redoStack.length > 0);
  const flush = usePlotStore((s) => s.flush);
  const mutate = usePlotStore((s) => s.mutate);
  const focusRequest = usePlotStore((s) => s.focusRequest);
  const laneRequest = usePlotStore((s) => s.laneRequest);

  const [view, setViewState] = useState<PlotView>(readView);
  const [filter, setFilter] = useState<PlotFilter>(EMPTY_FILTER);
  const [clean, setClean] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => readStored(PANEL_KEY) !== "0");
  const [infoOpen, setInfoOpen] = useState(() => readStored(INFO_KEY) === "1");
  const [menuOpen, setMenuOpen] = useState(false);
  const [tour, setTour] = useState<TourState | null>(null);
  const [drag, setDrag] = useState<Drag>(null);
  const [editing, setEditing] = useState<string | null>(null);
  /** Augmente à chaque double clic sur un événement : le panneau ouvert, on va à son titre. */
  const [titleRequest, setTitleRequest] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (titleRequest > 0) panelRef.current?.querySelector<HTMLElement>("[data-event-title]")?.focus();
  }, [titleRequest]);

  /** Ouvre ou ferme le panneau (choix mémorisé sur l'appareil). */
  const setPanel = useCallback((open: boolean) => {
    setPanelOpen(open);
    writeStored(PANEL_KEY, open ? "1" : "0");
  }, []);
  const closePanel = useCallback(() => setPanel(false), [setPanel]);

  const rootRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { shown, viewportHeight } = usePlotWindow(scrollerRef, Boolean(data));
  /** Carte qui a le clavier : elle reste dessinée hors de l'écran, pour ne pas le perdre. */
  const [focusedCard, setFocusedCard] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const tensionPainting = useRef(false);
  const tensionRef = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<"templates" | "import" | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  /** Vrai juste après un glisser : le « click » qui suit ne doit rien désélectionner. */
  const justDragged = useRef(false);
  const markDragged = () => {
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 0);
  };

  /** Lignes du passé narratif, au-dessus du début de l'histoire. */
  const past = data ? pastRowsCount(data) : 0;
  const m = useMemo(() => metrics(view.zoom, past), [view.zoom, past]);
  const setView = useCallback((next: PlotView) => {
    setViewState(next);
    writeView(next);
  }, []);

  const lanes = useMemo(() => (data ? visibleLanes(data) : []), [data]);
  /** Moments de l'histoire principale (à partir du début). */
  // Au moins assez de moments pour remplir l'écran (lignes jusqu'en bas, même vides).
  const rows = data ? Math.max(rowsCount(data), Math.ceil((viewportHeight - HEAD) / m.row)) : 10;
  /** Lignes affichées : passé narratif + histoire principale. */
  const total = past + rows;
  const width = lanes.length * m.lane;
  const height = total * m.row;
  const columns = useMemo(() => new Map(lanes.map((lane, index) => [lane.id, index])), [lanes]);
  const columnOf = useCallback((laneId: string) => columns.get(laneId) ?? -1, [columns]);
  const eventById = useMemo(() => new Map((data?.events ?? []).map((event) => [event.id, event])), [data]);

  // Textes liés à chaque événement (pour la recherche et la mise en avant).
  const linkedText = useCallback(
    (event: PlotEvent) =>
      [
        ...event.characterIds.map(links.characterName),
        event.povId ? links.characterName(event.povId) : "",
        event.locationId ? links.locationName(event.locationId) : "",
        event.nodeId ? links.nodeLabel(event.nodeId) : "",
      ]
        .filter(Boolean)
        .join(" "),
    [links],
  );

  const focus = useMemo(() => (data ? computeFocus(data, selection) : null), [data, selection]);
  /**
   * Panneau réellement affiché (le bouton du haut suit cet état) : ouvert, et
   * quelque chose de choisi, ou aucun événement du tout (panneau vide).
   */
  const panelShown = panelOpen && !clean && !!data && (selection !== null || data.events.length === 0);
  const active = filterActive(filter);
  const dimmed = useCallback(
    (event: PlotEvent) => Boolean((focus && !focus.nodes.has(event.id)) || (active && !matchesFilter(event, filter, linkedText(event)))),
    [focus, active, filter, linkedText],
  );

  // --- Commandes de l'application (Ctrl+N, Ctrl+S) ------------------------

  useRegisterCommands({
    new: { label: t("toolbar.newEvent"), run: () => void addEventSmart(projectId) },
    save: { run: () => void flush() },
  });

  // Enregistrement en quittant l'onglet.
  useEffect(() => () => void usePlotStore.getState().flush(), []);

  // --- Zoom ----------------------------------------------------------------

  const setZoom = useCallback(
    (zoom: number) => {
      const next = clampZoom(zoom);
      if (next === view.zoom) return;
      const scroller = scrollerRef.current;
      const ratio = next / view.zoom;
      const cx = scroller ? scroller.scrollLeft + scroller.clientWidth / 2 : 0;
      const cy = scroller ? scroller.scrollTop + scroller.clientHeight / 2 : 0;
      setView({ ...view, zoom: next });
      if (scroller) {
        requestAnimationFrame(() => {
          scroller.scrollLeft = (cx - GUTTER) * ratio + GUTTER - scroller.clientWidth / 2;
          scroller.scrollTop = (cy - HEAD) * ratio + HEAD - scroller.clientHeight / 2;
        });
      }
    },
    [view, setView],
  );

  const fitZoom = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !lanes.length) return;
    setZoom(Math.min(1.4, (scroller.clientWidth - GUTTER - 6 - (view.tension ? TENSION_W : 0)) / (lanes.length * 236)));
    scroller.scrollLeft = 0;
  }, [lanes.length, setZoom, view.tension]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(view.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [setZoom, view.zoom]);

  // Zoom affiché dans la barre d'état (en bas), plus dans la barre d'outils.
  useStatusZoom({
    value: view.zoom,
    min: ZOOM_MIN,
    max: ZOOM_MAX,
    label: `${Math.round(view.zoom * 100)} %`,
    set: setZoom,
    zoomIn: () => setZoom(view.zoom * 1.15),
    zoomOut: () => setZoom(view.zoom / 1.15),
    reset: fitZoom,
    resetTitle: `${t("toolbar.fit")} (0)`,
  });

  // --- Faire défiler jusqu'à un événement ----------------------------------

  const { zoom } = view;
  const sticky = GUTTER + (view.tension ? TENSION_W : 0);
  const scrollToEvent = useCallback(
    (id: string, center = false) => {
      // Par sa case, et non par sa carte : hors de l'écran, elle n'est pas dessinée.
      requestAnimationFrame(() => {
        const scroller = scrollerRef.current;
        const plot = usePlotStore.getState().data;
        const event = plot && eventOf(plot, id);
        const column = event ? visibleLanes(plot).findIndex((l) => l.id === event.laneId) : -1;
        if (!scroller || !event || column < 0) return;
        glideTo(scroller, scrollToCell(metrics(zoom, pastRowsCount(plot)), column, event.row, center, sticky, viewOf(scroller)));
      });
    },
    [zoom, sticky],
  );

  useEffect(() => {
    if (!focusRequest || !data) return;
    const event = eventOf(data, focusRequest.eventId);
    if (!event) return;
    if (data.lanes.find((l) => l.id === event.laneId)?.hidden) {
      mutate(projectId, (d) => {
        const lane = d.lanes.find((l) => l.id === event.laneId);
        if (lane) lane.hidden = false;
      });
    }
    scrollToEvent(event.id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.at, Boolean(data)]);

  // Trame demandée (liste de gauche, cohérence) : le plateau défile jusqu'à
  // elle, même si elle était déjà choisie ; une trame masquée est réaffichée.
  useEffect(() => {
    if (!laneRequest || !data) return;
    usePlotStore.setState({ laneRequest: null });
    const { laneId } = laneRequest;
    if (data.lanes.find((l) => l.id === laneId)?.hidden) {
      mutate(projectId, (d) => {
        const lane = d.lanes.find((l) => l.id === laneId);
        if (lane) lane.hidden = false;
      });
    }
    // Après l'affichage : le panneau de droite a pu réduire le plateau.
    requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      const plot = usePlotStore.getState().data;
      const column = plot ? visibleLanes(plot).findIndex((l) => l.id === laneId) : -1;
      if (!scroller || !plot || column < 0) return;
      const eventRows = plot.events.filter((e) => e.laneId === laneId).map((e) => e.row);
      glideTo(scroller, scrollToLane(metrics(zoom, pastRowsCount(plot)), column, eventRows, sticky, viewOf(scroller)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laneRequest, Boolean(data)]);

  // --- Glisser : cartes, liens, trames, tension ----------------------------

  const { pointer, stagePoint, start: startAutoScroll, stop: stopAutoScroll, running: autoScrolling } = usePlotAutoScroll(scrollerRef, stageRef);

  function startMove(event: ReactPointerEvent, plotEvent: PlotEvent) {
    if ((event.pointerType === "mouse" && event.button !== 0) || editing === plotEvent.id) return;
    const column = columnOf(plotEvent.laneId);
    const origin = cardOrigin(m, column, plotEvent.row);
    const rect = stageRef.current!.getBoundingClientRect();
    const offset = { x: event.clientX - rect.left - origin.left, y: event.clientY - rect.top - origin.top };
    const start = { x: event.clientX, y: event.clientY };
    pointer.current = start;
    let moved = false;
    let last: Drag = null;

    const apply = () => {
      const p = stagePoint();
      const left = p.x - offset.x;
      const top = p.y - offset.y;
      const slot = slotAt(m, left + m.node / 2, top + m.nodeHeight / 2, lanes.length, total);
      last = { type: "move", id: plotEvent.id, left, top, column: slot.column, row: slot.row, moved: true };
      setDrag(last);
    };
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      if (!moved) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
        moved = true;
        startAutoScroll(apply);
      }
      apply();
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      stopAutoScroll();
      setDrag(null);
      if (!moved) {
        if (commit) select({ type: "event", id: plotEvent.id });
        return;
      }
      markDragged();
      const d = last as Extract<Drag, { type: "move" }> | null;
      if (commit && d) {
        const lane = lanes[d.column];
        if (lane && (lane.id !== plotEvent.laneId || d.row !== plotEvent.row)) moveEvent(projectId, plotEvent.id, lane.id, d.row);
        select({ type: "event", id: plotEvent.id });
      }
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  function startLink(event: ReactPointerEvent, plotEvent: PlotEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointer.current = { x: event.clientX, y: event.clientY };
    let last: Extract<Drag, { type: "link" }> | null = null;

    const apply = () => {
      const p = stagePoint();
      const under = document.elementFromPoint(pointer.current.x, pointer.current.y)?.closest<HTMLElement>("[data-event]");
      const over = under && under.dataset.event !== plotEvent.id ? under.dataset.event! : null;
      const inside = p.x >= 0 && p.x < lanes.length * m.lane && p.y >= 0;
      last = { type: "link", from: plotEvent.id, x: p.x, y: p.y, over, slot: !over && inside ? slotAt(m, p.x, p.y, lanes.length, total) : null };
      setDrag(last);
    };
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      if (!autoScrolling()) startAutoScroll(apply);
      apply();
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      stopAutoScroll();
      setDrag(null);
      markDragged();
      if (!commit || !last || !data) return;
      if (last.over) {
        createLink(projectId, plotEvent.id, last.over);
        return;
      }
      if (last.slot) {
        const lane = lanes[last.slot.column];
        const occ = occupant(data, lane.id, last.slot.row);
        if (occ?.id === plotEvent.id) return;
        if (occ) createLink(projectId, plotEvent.id, occ.id);
        else createLinkedEvent(projectId, plotEvent.id, lane.id, last.slot.row);
      }
    };
    const onUp = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      apply();
      end(true);
    };
    const onCancel = () => end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  function startLaneDrag(event: ReactPointerEvent, laneId: string) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const from = columnOf(laneId);
    if (from < 0) return;
    const startX = event.clientX;
    const scroll0 = scrollerRef.current?.scrollLeft ?? 0;
    pointer.current = { x: event.clientX, y: event.clientY };
    let moved = false;
    let target = from;

    const apply = () => {
      const p = stagePoint();
      target = Math.min(lanes.length - 1, Math.max(0, Math.floor(p.x / m.lane)));
      setDrag({ type: "lane", id: laneId, dx: pointer.current.x - startX + ((scrollerRef.current?.scrollLeft ?? 0) - scroll0), target, moved: true });
    };
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      if (!moved) {
        if (Math.abs(e.clientX - startX) < 6) return;
        moved = true;
        startAutoScroll(apply);
      }
      apply();
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      stopAutoScroll();
      setDrag(null);
      if (!moved) {
        if (commit) select({ type: "lane", id: laneId });
        return;
      }
      markDragged();
      if (commit && target !== from) {
        mutate(projectId, (d) => {
          const v = visibleLanes(d);
          const lane = d.lanes.find((l) => l.id === laneId)!;
          const to = d.lanes.indexOf(v[target]);
          d.lanes.splice(d.lanes.indexOf(lane), 1);
          d.lanes.splice(to, 0, lane);
        });
        select({ type: "lane", id: laneId });
      }
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  /** Valeur de tension sous le pointeur (colonne Tension, à gauche). */
  const tensionAt = useCallback(
    (clientX: number, clientY: number) => {
      if (!tensionRef.current) return null;
      const rect = tensionRef.current.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      return {
        row: rowAt(m, y, total),
        value: Math.min(10, Math.max(0, Math.round(((x - 8) / (TENSION_W - 16)) * 10))),
      };
    },
    [m, total],
  );

  function onTensionPointerDown(event: ReactPointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const first = tensionAt(event.clientX, event.clientY);
    if (!first) return;
    event.preventDefault();
    tensionPainting.current = true;
    const paint = (tn: { row: number; value: number }) =>
      mutate(
        projectId,
        (d) => {
          d.tension[tn.row] = tn.value;
        },
        { key: "tension-paint" },
      );
    paint(first);
    const onMove = (e: PointerEvent) => {
      const tn = tensionAt(e.clientX, e.clientY);
      if (tn) paint(tn);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setTimeout(() => (tensionPainting.current = false), 0);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function onTensionDoubleClick(event: React.MouseEvent) {
    const tn = tensionAt(event.clientX, event.clientY);
    if (tn && data?.tension[tn.row] !== undefined) {
      mutate(projectId, (d) => {
        delete d.tension[tn.row];
      });
    }
  }

  function onStageDoubleClick(event: React.MouseEvent) {
    if (!data) return;
    const target = event.target as Element;
    if (target !== event.currentTarget && !target.closest("svg")) return;
    if (target.closest("[data-link]")) return;
    const rect = stageRef.current!.getBoundingClientRect();
    // À droite des trames (zone vide) : rien à créer.
    if (event.clientX - rect.left > width) return;
    const slot = slotAt(m, event.clientX - rect.left, event.clientY - rect.top, lanes.length, total);
    const lane = lanes[slot.column];
    if (lane) openOrCreateAt(projectId, lane.id, slot.row);
  }

  // --- Parcours ------------------------------------------------------------

  const startTour = useCallback(
    (mode: TourState["mode"] = "structure", laneId: string | null = null) => {
      if (!data?.events.length) return;
      setTour({ mode, laneId, startId: selection?.type === "event" ? selection.id : null });
    },
    [data?.events.length, selection],
  );

  // --- Clavier -------------------------------------------------------------

  const onKeyDown = (event: React.KeyboardEvent) =>
    handlePlotBoardKey(event, {
      selection,
      touring: Boolean(tour),
      undo,
      redo,
      togglePanel: onPanelButton,
      escape: () => {
        if (tour) setTour(null);
        else if (menuOpen) setMenuOpen(false);
        else if (selection) select(null);
        else if (clean) setClean(false);
        else return false;
        return true;
      },
      deleteEvent: (id) => deleteEvent(projectId, id),
      deleteLink: (id) => deleteLink(projectId, id),
      nudge: (id, rows, columns) => {
        nudgeSelected(projectId, rows, columns);
        scrollToEvent(id);
      },
      zoomIn: () => setZoom(view.zoom * 1.15),
      zoomOut: () => setZoom(view.zoom / 1.15),
      fitZoom,
    });

  /**
   * Double-clic sur l'en-tête d'une piste : la sélectionne, ouvre le
   * panneau (s'il était fermé) et place le curseur dans son nom.
   */
  function renameLane(laneId: string) {
    select({ type: "lane", id: laneId });
    setPanel(true);
    window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-lane-name="${CSS.escape(laneId)}"]`);
      input?.focus();
      input?.select();
    }, 50);
  }

  /**
   * Bouton du panneau (et Ctrl+B) : rien n'est choisi au moment de l'ouvrir ?
   * On montre le premier événement de la trame principale, sinon d'une autre
   * piste ; sans aucun événement, le panneau s'ouvre quand même, vide.
   */
  function onPanelButton() {
    if (panelShown) {
      setPanel(false);
      return;
    }
    if (data && !selection) {
      const first = firstPlotEvent(data);
      if (first) select({ type: "event", id: first.id });
    }
    setPanel(true);
  }

  /** Ouvre le panneau d'un événement, même masqué, le titre prêt à modifier. */
  function openEvent(id: string) {
    select({ type: "event", id });
    setClean(false);
    setPanel(true);
    setTitleRequest((count) => count + 1);
  }

  function toggleInfo() {
    setInfoOpen((open) => {
      writeStored(INFO_KEY, open ? "0" : "1");
      return !open;
    });
  }

  const hasData = Boolean(data);

  // Choix fait ailleurs (panneau, parcours) : la carte reste visible.
  useLayoutEffect(() => {
    if (selection?.type === "event" && !drag) scrollToEvent(selection.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection?.type === "event" ? selection.id : null]);

  // --- Passé narratif : ouverture au début de l'histoire --------------------

  // À l'ouverture, le plateau montre le début de l'histoire (moment 1) ; le
  // passé narratif est au-dessus, on y remonte en faisant défiler.
  const positioned = useRef(false);
  const lastPast = useRef(past);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !hasData) return;
    if (!positioned.current) {
      positioned.current = true;
      lastPast.current = past;
      // Un mince bandeau du passé reste visible en haut : il montre le repère
      // « Début de l'histoire » et invite à remonter.
      scroller.scrollTop = Math.max(0, past * m.row - Math.round(m.row * 0.35));
      return;
    }
    // Le passé s'agrandit (événement plus ancien) ou se réduit : on compense
    // pour que ce qui est à l'écran ne saute pas.
    if (past !== lastPast.current) {
      scroller.scrollTop += (past - lastPast.current) * m.row;
      lastPast.current = past;
    }
  }, [hasData, past, m.row]);

  // --- Rendu ---------------------------------------------------------------

  const geometryOf = useCallback(
    (event: PlotEvent) => {
      if (drag?.type === "move" && drag.id === event.id) {
        return { cx: drag.left + m.node / 2, cy: drag.top + m.nodeHeight / 2, column: drag.column, color: lanes[drag.column]?.color ?? "#888" };
      }
      const column = columnOf(event.laneId);
      if (column < 0) return null;
      return { ...cellCenter(m, column, event.row), column, color: lanes[column].color };
    },
    [drag, m, lanes, columnOf],
  );

  const svg = useMemo(() => {
    if (!data) return null;
    return (
      <BoardSvg
        data={data}
        eventById={eventById}
        shown={shown}
        m={m}
        lanes={lanes}
        rows={total}
        height={height}
        view={view}
        selection={selection}
        focus={focus}
        geometryOf={geometryOf}
        dimmed={dimmed}
      />
    );
  }, [data, eventById, shown, m, lanes, total, height, view, selection, focus, geometryOf, dimmed]);

  if (loading || !data) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : (
          <TabLoading label={t("loading")} />
        )}
      </main>
    );
  }

  const written = data.events.filter((e) => e.status === "written" || e.status === "revised").length;
  const unplaced = links.nodes.length ? data.events.filter((e) => !e.nodeId).length : 0;
  const selectedLane = selection?.type === "lane" ? selection.id : null;

  return (
    <main ref={rootRef} className="relative flex min-h-0 flex-1 flex-col outline-none" onKeyDown={onKeyDown} tabIndex={-1}>
      <h1 className="sr-only">{feature.label}</h1>

      {/* Barre d'outils : l'essentiel visible, le reste dans « Plus » */}
      {!clean && (
        <PlotBoardToolbar
          projectId={projectId}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          view={view}
          onView={setView}
          infoOpen={infoOpen}
          onToggleInfo={toggleInfo}
          viewButtonRef={viewButtonRef}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((o) => !o)}
          filterActive={active}
          onDialog={setDialog}
          onClean={() => setClean(true)}
          panelShown={panelShown}
          onPanelButton={onPanelButton}
        />
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* Plateau */}
        <div className="relative min-w-0 flex-1">
          {lanes.length === 0 && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-muted/30 p-6">
              <div className="max-w-sm rounded-xl border bg-card p-6 text-center shadow-sm">
                <Columns3 className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden="true" />
                <p className="font-semibold">{data.lanes.length ? t("board.allHiddenTitle") : t("board.noLanesTitle")}</p>
                <p className="mt-1 text-sm text-muted-foreground">{data.lanes.length ? t("board.allHiddenHint") : t("board.noLanesHint")}</p>
                {!data.lanes.length && (
                  <Button className="mt-4" onClick={() => void addLane(projectId)}>
                    <Plus />
                    {t("toolbar.newLaneShort")}
                  </Button>
                )}
              </div>
            </div>
          )}
          {/* Sans l'espace vide du bas des écrans : le quadrillage va jusqu'en bas
              (les deux derniers moments, vides, servent de marge). */}
          <div ref={scrollerRef} className="absolute inset-0 overflow-auto overscroll-contain bg-muted/30 [scrollbar-gutter:stable]">
            {/* En-têtes des trames */}
            <div className="sticky top-0 z-20 flex w-max min-w-full border-b bg-background" style={{ height: HEAD }}>
              <div
                className="sticky left-0 z-30 flex shrink-0 items-end justify-center border-r bg-background pb-2 text-xs text-muted-foreground italic"
                style={{ width: GUTTER }}
              >
                {t("board.time")}
              </div>
              {view.tension && (
                <div
                  className="sticky z-30 flex shrink-0 flex-col items-center justify-center border-r bg-background text-center"
                  style={{ left: GUTTER, width: TENSION_W }}
                  title={t("board.tensionHelp")}
                >
                  <span className="text-xs font-semibold">{t("board.tension")}</span>
                  <span className="text-xs text-muted-foreground">{t("board.tensionHint")}</span>
                </div>
              )}
              <PlotLaneHeaders
                lanes={lanes}
                m={m}
                links={links}
                selectedLane={selectedLane}
                dragging={drag?.type === "lane" ? { id: drag.id, dx: drag.dx } : null}
                onStartDrag={startLaneDrag}
                onRename={renameLane}
                onSelect={(id) => select({ type: "lane", id })}
                onAdd={(id) => addEvent(projectId, id)}
              />
            </div>

            <div className="flex w-max min-w-full">
              {/* Moments */}
              <div className="sticky left-0 z-10 shrink-0 border-r bg-background" style={{ width: GUTTER, height }}>
                <PlotMoments
                  total={total}
                  shown={shown}
                  past={past}
                  rowHeight={m.row}
                  rowLabels={data.rowLabels}
                  selectedRow={selection?.type === "row" ? selection.id : null}
                  onSelect={(row) => select({ type: "row", id: row })}
                />
              </div>

              {/* Tension (à gauche, toujours visible) */}
              {view.tension && (
                <div
                  ref={tensionRef}
                  className="sticky z-10 shrink-0 cursor-crosshair touch-none border-r bg-background"
                  style={{ left: GUTTER, width: TENSION_W, height }}
                  onPointerDown={onTensionPointerDown}
                  onDoubleClick={onTensionDoubleClick}
                  role="img"
                  aria-label={t("board.tensionAria")}
                  title={t("board.tensionHelp")}
                >
                  <TensionCurve data={data} rows={total} past={past} rowHeight={m.row} width={TENSION_W} rowLines={view.rowLines} shown={shown} />
                </div>
              )}

              {/* Scène */}
              <div
                ref={stageRef}
                // Toute la largeur restante : les lignes des moments vont jusqu'au bord droit.
                className="relative isolate flex-1"
                style={{ minWidth: width, height }}
                onDoubleClick={onStageDoubleClick}
                onFocus={(e) => setFocusedCard((e.target as Element).closest<HTMLElement>("[data-event]")?.dataset.event ?? null)}
                onBlur={() => setFocusedCard(null)}
                onClick={(e) => {
                  if (tensionPainting.current || justDragged.current) return;
                  if (e.target === e.currentTarget && selection) select(null);
                }}
              >
                {svg}

                {/* Liens en cours de création */}
                {drag?.type === "link" &&
                  (() => {
                    const from = eventOf(data, drag.from);
                    const a = from && geometryOf(from);
                    if (!a) return null;
                    const dir = drag.x >= a.cx ? 1 : -1;
                    const x1 = a.cx + (dir * m.node) / 2;
                    const dx = Math.max(30, Math.abs(drag.x - x1) * 0.5);
                    return (
                      <svg className="pointer-events-none absolute inset-0 z-30 overflow-visible" width={width} height={height} aria-hidden="true">
                        <path
                          d={`M${x1},${a.cy} C${x1 + dir * dx},${a.cy} ${drag.x - dir * dx},${drag.y} ${drag.x},${drag.y}`}
                          fill="none"
                          stroke={a.color}
                          strokeWidth={3}
                          strokeDasharray="2 6"
                          strokeLinecap="round"
                        />
                      </svg>
                    );
                  })()}

                {/* Cases d'arrivée */}
                {drag?.type === "move" && lanes[drag.column] && (
                  <div
                    className="pointer-events-none absolute z-[1] rounded-md border-2 border-dashed"
                    style={{
                      ...cardOrigin(m, drag.column, drag.row),
                      width: m.node,
                      height: m.nodeHeight,
                      borderColor: lanes[drag.column].color,
                      background: `color-mix(in oklch, ${lanes[drag.column].color} 12%, transparent)`,
                    }}
                  />
                )}
                {drag?.type === "link" && drag.slot && lanes[drag.slot.column] && (
                  <div
                    className="pointer-events-none absolute z-[1] rounded-md border-2 border-dashed"
                    style={{
                      ...cardOrigin(m, drag.slot.column, drag.slot.row),
                      width: m.node,
                      height: m.nodeHeight,
                      borderColor: lanes[drag.slot.column].color,
                    }}
                  />
                )}
                {drag?.type === "lane" && (
                  <div
                    className="pointer-events-none absolute inset-y-0 z-0 border-2 border-dashed"
                    style={{ left: drag.target * m.lane, width: m.lane, borderColor: lanes[columnOf(drag.id)]?.color }}
                  />
                )}

                {/* Cartes */}
                {data.events.map((event) => {
                  const column = columnOf(event.laneId);
                  if (column < 0) return null;
                  const isDragging = drag?.type === "move" && drag.id === event.id;
                  const selected = selection?.type === "event" && selection.id === event.id;
                  // Hors de l'écran : seulement les cartes en cours d'utilisation.
                  const kept = selected || isDragging || editing === event.id || focusedCard === event.id || (drag?.type === "link" && drag.from === event.id);
                  const { left, top } = cardOrigin(m, column, event.row);
                  if (!kept && !inWindow(shown, left, top, left + m.node, top + m.nodeHeight)) return null;
                  return (
                    <PlotEventCard
                      key={event.id}
                      event={event}
                      lane={lanes[column]}
                      m={m}
                      origin={isDragging ? { left: drag.left, top: drag.top } : { left, top }}
                      links={links}
                      selected={selected}
                      dimmed={dimmed(event)}
                      dragging={isDragging}
                      linkTarget={drag?.type === "link" && drag.over === event.id}
                      linkSource={drag?.type === "link" && drag.from === event.id}
                      editing={editing === event.id}
                      showNote={view.notes}
                      onStartMove={(e) => startMove(e, event)}
                      onStartLink={(e) => startLink(e, event)}
                      onSelect={() => select({ type: "event", id: event.id })}
                      onOpen={() => openEvent(event.id)}
                      onEdit={() => setEditing(event.id)}
                      onTitleDone={(value) => {
                        setEditing(null);
                        if (value !== null && value !== event.title) {
                          mutate(projectId, (d) => {
                            const e = eventOf(d, event.id);
                            if (e) e.title = value || t("untitled");
                          });
                        }
                      }}
                    />
                  );
                })}

                {/* Noms des liens et débuts d'actes */}
                <PlotBoardOverlay
                  data={data}
                  eventById={eventById}
                  shown={shown}
                  view={view}
                  m={m}
                  selectedLink={selection?.type === "link" ? selection.id : null}
                  geometryOf={geometryOf}
                  linkDimmed={(link, a, b) =>
                    Boolean(
                      (focus && !focus.links.has(link.id)) ||
                      (active && a && b && !(matchesFilter(a, filter, linkedText(a)) && matchesFilter(b, filter, linkedText(b)))),
                    )
                  }
                  onSelectLink={(id) => select({ type: "link", id })}
                  onSelectRow={(row) => select({ type: "row", id: row })}
                />

                {!data.events.length && lanes.length > 0 && (
                  <div className="pointer-events-none absolute top-8 left-6 z-[4] max-w-sm rounded-lg border bg-card/95 p-4 text-sm shadow-sm">
                    <p className="font-medium">{t("board.empty.title")}</p>
                    <p className="mt-1 text-muted-foreground">{t("board.empty.hint")}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {tour && <PlotTour data={data} links={links} state={tour} onChange={setTour} onClose={() => setTour(null)} onOpenFeature={onOpenFeature} />}
        </div>

        {/* Panneau */}
        {/* Panneau vide : aucun événement dans la trame (icône et texte, sans bouton). */}
        {panelOpen && !clean && !selection && data.events.length === 0 && (
          <aside className="flex w-[320px] shrink-0 flex-col items-center justify-center gap-3 border-l bg-card p-6 text-center" aria-label={t("panel.label")}>
            <ListX className="size-8 text-muted-foreground opacity-40" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{t("panel.noEvent")}</p>
          </aside>
        )}
        {panelOpen && !clean && selection && (
          <aside ref={panelRef} className="flex w-[320px] shrink-0 flex-col border-l bg-card" aria-label={t("panel.label")}>
            <PlotPanel
              projectId={projectId}
              data={data}
              links={links}
              onOpenFeature={onOpenFeature}
              onStartTour={startTour}
              filter={filter}
              onFilter={setFilter}
              onClose={closePanel}
            />
          </aside>
        )}
      </div>

      {/* Pied : types de liens et avancement */}
      {!clean && infoOpen && <PlotBoardFooter unplaced={unplaced} filter={filter} onFilter={setFilter} written={written} total={data.events.length} />}

      <PlotTemplatesDialog open={dialog === "templates"} projectId={projectId} data={data} onClose={closeDialog} />
      <PlotStructureImportDialog open={dialog === "import"} projectId={projectId} data={data} links={links} onClose={closeDialog} />

      {menuOpen && (
        <PlotViewMenu
          projectId={projectId}
          data={data}
          links={links}
          view={view}
          onView={setView}
          filter={filter}
          onFilter={setFilter}
          anchor={viewButtonRef.current}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {clean && (
        <div className="absolute right-4 bottom-4 z-40 flex items-center gap-1.5 rounded-lg border bg-card p-1.5 opacity-60 shadow-md transition-opacity hover:opacity-100 focus-within:opacity-100">
          <Button size="sm" onClick={() => setClean(false)} title={t("keys.escape")}>
            <Eye />
            {t("toolbar.unclean")}
          </Button>
        </div>
      )}
    </main>
  );
}
