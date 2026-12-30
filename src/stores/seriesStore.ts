import { useCallback, useEffect } from "react";
import { create } from "zustand";
import i18n from "@/i18n";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { createFieldQueue } from "@/lib/saveQueue";
import { BREAKDOWN_FIELDS, type FilmDetails, type SceneBlock, type SceneBreakdown, type SceneBreakdownRow } from "@/types";
import { onSessionEnd } from "@/lib/sessionCache";
import { onTrashRestored } from "@/lib/trashEvents";
import { createReader } from "@/stores/helpers";

/*
 * Scénario de série ou de film du projet ouvert : tous les éléments des scènes (pour
 * la lecture, l'export et le suivi). Relus quand une scène est enregistrée
 * (voir `notifySeriesScriptChanged`).
 */

const EVENT = "ganis:series-script-changed";

export function notifySeriesScriptChanged(projectId: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: projectId }));
}

/** Écoute les changements d'un projet ; renvoie la fonction pour arrêter. */
export function onSeriesScriptChanged(projectId: string, listener: () => void): () => void {
  const handler = (event: Event) => {
    if ((event as CustomEvent<string>).detail === projectId) listener();
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

interface SeriesState {
  projectId: string | null;
  blocks: SceneBlock[] | null;
  error: string | null;
  fetchBlocks: (projectId: string) => Promise<void>;
  /** Fiche du film (projets de type « Film »). */
  filmProjectId: string | null;
  film: FilmDetails | null;
  fetchFilm: (projectId: string) => Promise<void>;
  /** Enregistre les champs changés ; les autres gardent leur dernière valeur. */
  saveFilm: (projectId: string, changes: Partial<FilmDetails>) => void;
}

const blocksReader = createReader(() => [useSeriesStore.getState().blocks]);
// Fiches réécrites en entier : une lecture périmée effacerait, au geste
// suivant, le champ enregistré entre-temps.
const filmReader = createReader(() => [useSeriesStore.getState().film]);
const breakdownReader = createReader(() => [useBreakdownStore.getState().rows]);

export const useSeriesStore = create<SeriesState>((set, get) => ({
  projectId: null,
  blocks: null,
  error: null,

  fetchBlocks: async (projectId) => {
    if (get().projectId !== projectId) set({ projectId, blocks: null, error: null });
    await blocksReader.read(
      () => api.getSeriesBlocks(projectId),
      (blocks) => {
        if (get().projectId === projectId) set({ blocks, error: null });
      },
      (e) => {
        if (get().projectId === projectId) set({ error: errorText(e, "errors:load.series") });
      },
    );
  },

  filmProjectId: null,
  film: null,

  fetchFilm: async (projectId) => {
    if (get().filmProjectId !== projectId) set({ filmProjectId: projectId, film: null });
    await filmReader.read(
      () => api.getFilmDetails(projectId),
      (film) => {
        if (get().filmProjectId === projectId) set({ film });
      },
      (e) => {
        // Pas de fiche vide à la place : le premier champ rempli effacerait
        // tous les autres. Une fiche déjà lue reste affichée ; sinon rouvrir
        // l'écran la relit.
        if (get().filmProjectId === projectId) notifyError(errorText(e, "errors:load.film"), "film:load");
      },
    );
  },

  saveFilm: (projectId, changes) => {
    // Fiche pas encore lue : l'enregistrer viderait les autres champs.
    const known = filmOf(projectId);
    if (known?.damaged && ("beats" in changes || "revision" in changes || "lockedNumbers" in changes)) {
      notifyError(`${i18n.t("errors:stored.unreadable")} ${i18n.t("errors:hints.stored.unreadable")}`, "film:damaged");
      return;
    }
    if (known) pushFilm(projectId, "", known, changes, i18n.t("unsaved:items.film"));
  },
}));

const filmOf = (projectId: string): FilmDetails | undefined => {
  const { filmProjectId, film } = useSeriesStore.getState();
  return (filmProjectId === projectId && film) || undefined;
};

const pushFilm = createFieldQueue<FilmDetails>({
  prefix: "film",
  current: filmOf,
  write: async (projectId, _itemId, details) => {
    const film = await api.setFilmDetails(projectId, details);
    if (useSeriesStore.getState().filmProjectId === projectId) useSeriesStore.setState({ film });
  },
});

/** Fiche du film entier (logline, durée visée, scénariste), si `enabled`. */
export function useFilmDetails(projectId: string, enabled = true) {
  const film = useSeriesStore((s) => (enabled && s.filmProjectId === projectId ? s.film : null));
  const fetchFilm = useSeriesStore((s) => s.fetchFilm);
  const saveFilm = useSeriesStore((s) => s.saveFilm);
  useEffect(() => {
    if (enabled) void fetchFilm(projectId);
  }, [enabled, projectId, fetchFilm]);
  const save = useCallback((changes: Partial<FilmDetails>) => saveFilm(projectId, changes), [saveFilm, projectId]);
  return { film, save };
}

/** Tout le scénario du projet, relu quand une scène change (si `enabled`). */
export function useSeriesBlocks(projectId: string, enabled = true) {
  const blocks = useSeriesStore((s) => (enabled && s.projectId === projectId ? s.blocks : null));
  const error = useSeriesStore((s) => (enabled && s.projectId === projectId ? s.error : null));
  const fetchBlocks = useSeriesStore((s) => s.fetchBlocks);
  const reload = useCallback(() => void fetchBlocks(projectId), [fetchBlocks, projectId]);
  useEffect(() => {
    if (!enabled) return;
    reload();
    return onSeriesScriptChanged(projectId, reload);
  }, [enabled, projectId, reload]);
  return { blocks, error, reload };
}

// ----------------------------------------------------------------------------
// Dépouillement des scènes (film)
// ----------------------------------------------------------------------------

interface BreakdownState {
  projectId: string | null;
  rows: Map<string, SceneBreakdown> | null;
  /** Scènes au dépouillement illisible (données abîmées) : jamais réécrit. */
  damaged: ReadonlySet<string>;
  /** Lecture impossible : rien ne s'enregistre tant qu'elle n'a pas réussi. */
  error: string | null;
  fetch: (projectId: string) => Promise<void>;
  /** Enregistre les champs changés ; les autres gardent leur dernière valeur. */
  save: (projectId: string, sceneId: string, changes: Partial<SceneBreakdown>) => void;
}

const toMap = (rows: SceneBreakdownRow[]) => new Map(rows.map((row) => [row.sceneId, row.breakdown]));

export const useBreakdownStore = create<BreakdownState>((set, get) => ({
  projectId: null,
  rows: null,
  damaged: new Set(),
  error: null,

  fetch: async (projectId) => {
    if (get().projectId !== projectId) set({ projectId, rows: null, damaged: new Set(), error: null });
    await breakdownReader.read(
      () => api.getSceneBreakdowns(projectId),
      (rows) => {
        if (get().projectId !== projectId) return;
        set({ rows: toMap(rows), damaged: new Set(rows.filter((row) => row.damaged).map((row) => row.sceneId)), error: null });
      },
      (e) => {
        if (get().projectId === projectId) set({ error: errorText(e, "errors:load.breakdown") });
      },
    );
  },

  save: (projectId, sceneId, changes) => {
    // Dépouillement pas encore lu : l'enregistrer viderait les autres champs.
    const known = breakdownOf(projectId, sceneId);
    if (known && !get().damaged.has(sceneId)) pushBreakdown(projectId, sceneId, known, changes, i18n.t("unsaved:items.breakdown"));
  },
}));

const EMPTY_BREAKDOWN = Object.fromEntries(BREAKDOWN_FIELDS.map((field) => [field, ""])) as SceneBreakdown;

const breakdownOf = (projectId: string, sceneId: string): SceneBreakdown | undefined => {
  const state = useBreakdownStore.getState();
  return state.projectId === projectId && state.rows ? (state.rows.get(sceneId) ?? EMPTY_BREAKDOWN) : undefined;
};

const pushBreakdown = createFieldQueue<SceneBreakdown>({
  prefix: "breakdown",
  current: breakdownOf,
  write: async (projectId, sceneId, breakdown) => {
    const saved = await api.setSceneBreakdown(projectId, sceneId, breakdown);
    const state = useBreakdownStore.getState();
    if (state.projectId !== projectId) return;
    const rows = new Map(state.rows ?? []);
    if (Object.values(saved).some((value) => value.trim())) rows.set(sceneId, saved);
    else rows.delete(sceneId);
    useBreakdownStore.setState({ rows });
  },
});

/** Dépouillement de toutes les scènes du projet (si `enabled`). */
export function useSceneBreakdowns(projectId: string, enabled = true) {
  const rows = useBreakdownStore((s) => (enabled && s.projectId === projectId ? s.rows : null));
  const damaged = useBreakdownStore((s) => s.damaged);
  const error = useBreakdownStore((s) => (enabled && s.projectId === projectId ? s.error : null));
  const fetch = useBreakdownStore((s) => s.fetch);
  const saveRow = useBreakdownStore((s) => s.save);
  useEffect(() => {
    if (enabled) void fetch(projectId);
  }, [enabled, projectId, fetch]);
  const save = useCallback((sceneId: string, changes: Partial<SceneBreakdown>) => saveRow(projectId, sceneId, changes), [saveRow, projectId]);
  const reload = useCallback(() => void fetch(projectId), [fetch, projectId]);
  return { breakdowns: rows, damaged, error, reload, save };
}

// Fin de session (déconnexion, autre compte) : plus rien de ce projet en mémoire.
onSessionEnd(() => useSeriesStore.setState(useSeriesStore.getInitialState(), true));
onSessionEnd(() => useBreakdownStore.setState(useBreakdownStore.getInitialState(), true));

// Corbeille : une scène restaurée ramène son scénario, un personnage ses répliques.
onTrashRestored((projectId, kind) => {
  if (kind === "structureNode" || kind === "character" || kind === "location") notifySeriesScriptChanged(projectId);
});
