import { create } from "zustand";
import { api } from "@/lib/api";
import type { TrashItem } from "@/types";
import { errorText } from "@/lib/errors";
import { createReader } from "@/stores/helpers";

/*
 * Contenu de la corbeille du projet ouvert. Relu à l'ouverture de la vue
 * « Corbeille » et après chaque suppression (`invalidate`).
 */

interface TrashState {
  projectId: string | null;
  items: TrashItem[];
  loaded: boolean;
  loading: boolean;
  error: string | null;

  fetchTrash: (projectId: string) => Promise<void>;
  /** Une suppression a ajouté une entrée : la liste sera relue. */
  invalidate: (projectId: string) => void;
  remove: (projectId: string, id: string) => void;
  purge: (projectId: string, id: string) => Promise<void>;
  empty: (projectId: string) => Promise<void>;
  reset: () => void;
}

/** Lecture en cours : refaite si un enregistrement passe devant. */
const reader = createReader(() => {
  const { items } = useTrashStore.getState();
  return [items];
});

export const useTrashStore = create<TrashState>((set, get) => ({
  projectId: null,
  items: [],
  loaded: false,
  loading: false,
  error: null,

  fetchTrash: async (projectId) => {
    const same = get().projectId === projectId;
    set({ projectId, items: same ? get().items : [], loading: true, error: null, loaded: same && get().loaded });
    await reader.read(
      () => api.listTrash(projectId),
      (items) => {
        set({ items, loaded: true, loading: false });
      },
      (error) => {
        set({ loading: false, error: errorText(error, "errors:load.trash") });
      },
    );
  },

  invalidate: (projectId) => {
    if (get().projectId === projectId && (get().loaded || get().loading)) void get().fetchTrash(projectId);
  },

  remove: (projectId, id) => {
    if (get().projectId === projectId) set({ items: get().items.filter((item) => item.id !== id) });
  },

  purge: async (projectId, id) => {
    await api.purgeTrash(projectId, id);
    get().remove(projectId, id);
  },

  empty: async (projectId) => {
    await api.emptyTrash(projectId);
    if (get().projectId === projectId) set({ items: [] });
  },

  reset: () => {
    reader.cancel();
    set({ projectId: null, items: [], loaded: false, loading: false, error: null });
  },
}));
