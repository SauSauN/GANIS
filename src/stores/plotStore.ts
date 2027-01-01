import { useEffect } from "react";
import { create } from "zustand";
import i18n from "@/i18n";
import { api } from "@/lib/api";
import { normalizePlot, type PlotData, type PlotSelection } from "@/lib/plot";
import { createSaveQueue } from "@/lib/saveQueue";
import { readStoredDocument } from "@/lib/storedDocument";
import { errorText } from "@/lib/errors";
import { createReader } from "@/stores/helpers";

/*
 * Trame du projet ouvert (voir `lib/plot.ts`).
 *
 * Chaque geste sur le plateau passe par `mutate` : l'état précédent est
 * gardé pour Annuler / Rétablir (150 gestes), puis la trame entière est
 * enregistrée 600 ms après le dernier geste. Les frappes rapprochées sur
 * un même champ (même `key`) ne comptent que pour un seul geste.
 *
 * L'enregistrement passe par une file (voir `lib/saveQueue.ts`) : un geste
 * n'est oublié qu'une fois écrit, même si l'écriture échoue, si on quitte
 * le projet ou si on ferme GANIS aussitôt.
 *
 * Le store est vidé en quittant le projet.
 */

const SAVE_DELAY = 600;
const MAX_UNDO = 150;
const MERGE_MS = 1500;

interface PlotState {
  projectId: string | null;
  data: PlotData | null;
  loading: boolean;
  error: string | null;
  undoStack: PlotData[];
  redoStack: PlotData[];
  /** Choix sur le plateau (partagé avec le panneau et la lecture). */
  selection: PlotSelection;
  /** Événement à montrer à l'ouverture du plateau (demandé par un autre onglet). */
  focusRequest: { eventId: string; at: number } | null;
  /** Trame à montrer sur le plateau ; vidée dès que le plateau y a défilé. */
  laneRequest: { laneId: string } | null;

  load: (projectId: string) => Promise<void>;
  mutate: (projectId: string, fn: (draft: PlotData) => void, options?: { key?: string }) => void;
  undo: () => void;
  redo: () => void;
  /** Écrit tout de suite ce qui attend ; `false` si l'écriture a échoué. */
  flush: () => Promise<boolean>;
  select: (selection: PlotSelection) => void;
  requestFocus: (eventId: string) => void;
  /** Choisit une trame et fait défiler le plateau jusqu'à elle. */
  requestLane: (laneId: string) => void;
  /** Relit la trame (après la restauration d'une version). */
  reload: (projectId: string) => Promise<void>;
  reset: () => void;
}

let lastKey: string | null = null;
let lastTime = 0;
/** Écritures finies : une lecture commencée avant l'une d'elles est refaite. */
let written = 0;
const reader = createReader(() => [written]);

const mainName = () => i18n.t("plot:defaults.mainLane");

function clone(data: PlotData): PlotData {
  return typeof structuredClone === "function" ? structuredClone(data) : JSON.parse(JSON.stringify(data));
}

/** Trames modifiées pas encore écrites : une par projet. */
const queue = createSaveQueue<PlotData>({
  prefix: "plot",
  delay: SAVE_DELAY,
  write: async (projectId, _itemId, data) => {
    await api.updatePlot(projectId, JSON.stringify(data));
    written++;
  },
  failed: (error) => errorText(error, "errors:load.plot"),
});

const saveLater = (projectId: string, data: PlotData) => queue.push(projectId, "", data, i18n.t("unsaved:items.plot"));

export const usePlotStore = create<PlotState>((set, get) => ({
  projectId: null,
  data: null,
  loading: false,
  error: null,
  undoStack: [],
  redoStack: [],
  selection: null,
  focusRequest: null,
  laneRequest: null,

  load: async (projectId) => {
    const state = get();
    if (state.projectId === projectId && (state.data || state.loading)) return;
    set({ projectId, loading: true, error: null, data: null, undoStack: [], redoStack: [], selection: null });
    await reader.read(
      () => api.getPlot(projectId),
      (plot) => {
        // Ce qui n'a pas encore pu être écrit l'emporte sur la version lue.
        const waiting = queue.waiting(projectId, "");
        const raw = readStoredDocument(plot.data);
        // Illisible : signalée, sans trame vide que le prochain geste
        // enregistrerait par-dessus (`mutate` n'agit pas sans `data`).
        if (!waiting && (!raw || (raw.lanes !== undefined && !Array.isArray(raw.lanes)))) {
          set({ loading: false, error: i18n.t("plot:unreadable") });
          return;
        }
        set({ data: waiting ? clone(waiting) : normalizePlot(raw, mainName()), loading: false });
      },
      (error) => {
        set({ loading: false, error: errorText(error, "errors:load.plot") });
      },
    );
  },

  mutate: (projectId, fn, options = {}) => {
    const state = get();
    if (state.projectId !== projectId || !state.data) return;
    const before = state.data;
    const draft = clone(before);
    fn(draft);

    const now = Date.now();
    const merge = options.key !== undefined && options.key === lastKey && now - lastTime < MERGE_MS;
    lastKey = options.key ?? null;
    lastTime = now;

    set({
      data: draft,
      undoStack: merge ? state.undoStack : [...state.undoStack, before].slice(-MAX_UNDO),
      redoStack: [],
    });
    saveLater(projectId, draft);
  },

  undo: () => {
    const state = get();
    const previous = state.undoStack[state.undoStack.length - 1];
    if (!previous || !state.data || !state.projectId) return;
    lastKey = null;
    set({
      data: previous,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, state.data],
    });
    saveLater(state.projectId, previous);
  },

  redo: () => {
    const state = get();
    const next = state.redoStack[state.redoStack.length - 1];
    if (!next || !state.data || !state.projectId) return;
    lastKey = null;
    set({
      data: next,
      redoStack: state.redoStack.slice(0, -1),
      undoStack: [...state.undoStack, state.data],
    });
    saveLater(state.projectId, next);
  },

  flush: () => queue.flush(),

  select: (selection) => set({ selection }),

  requestFocus: (eventId) => set({ focusRequest: { eventId, at: Date.now() }, selection: { type: "event", id: eventId } }),

  requestLane: (laneId) => set({ laneRequest: { laneId }, selection: { type: "lane", id: laneId } }),

  reload: async (projectId) => {
    if (get().projectId !== projectId) return;
    reader.cancel();
    // La version restaurée remplace ce qui n'avait pas encore été écrit.
    queue.forget(projectId, "");
    set({ data: null, loading: false, projectId: null });
    await get().load(projectId);
  },

  reset: () => {
    // Dernier enregistrement de la trame du projet qu'on quitte.
    void queue.flush();
    reader.cancel();
    lastKey = null;
    set({
      projectId: null,
      data: null,
      loading: false,
      error: null,
      undoStack: [],
      redoStack: [],
      selection: null,
      focusRequest: null,
      laneRequest: null,
    });
  },
}));

/** Trame du projet (chargée à la première demande). */
export function useProjectPlot(projectId: string) {
  const data = usePlotStore((state) => (state.projectId === projectId ? state.data : null));
  const loading = usePlotStore((state) => state.projectId !== projectId || state.loading);
  const error = usePlotStore((state) => (state.projectId === projectId ? state.error : null));
  const load = usePlotStore((state) => state.load);

  useEffect(() => {
    void load(projectId);
  }, [load, projectId]);

  return { data, loading: loading && !data, error };
}
