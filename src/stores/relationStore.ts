import i18n from "@/i18n";
import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import { announceDeletion, relationLabel } from "@/lib/trash";
import type { GraphPosition, Relation, RelationInput } from "@/types";
import { createReader, messageOf } from "@/stores/helpers";
import { onTrashRestored } from "@/lib/trashEvents";

/*
 * Relations entre les personnages du projet ouvert, et positions de la
 * disposition libre du graphe.
 *
 * Comme les autres stores de projet, il sait à quel projet appartiennent
 * ses données et il est vidé en quittant le projet (voir `projectStore`).
 */

interface RelationState {
  projectId: string | null;
  relations: Relation[];
  positions: Record<string, { x: number; y: number }>;
  loaded: boolean;
  loading: boolean;
  error: string | null;

  fetchRelations: (projectId: string) => Promise<void>;
  createRelation: (projectId: string, input: RelationInput) => Promise<Relation>;
  updateRelation: (projectId: string, id: string, input: RelationInput) => Promise<Relation>;
  deleteRelation: (projectId: string, id: string) => Promise<void>;
  /** Enregistre des positions de la disposition libre. */
  savePositions: (projectId: string, positions: GraphPosition[]) => Promise<void>;
  /** Efface la disposition libre. */
  clearPositions: (projectId: string) => Promise<void>;
  /** Retire les relations d'un personnage supprimé (sans appel à Rust). */
  forgetCharacter: (projectId: string, characterId: string) => void;
  reset: () => void;
}

/** Lecture en cours : refaite si un enregistrement passe devant. */
const reader = createReader(() => {
  const { relations, positions } = useRelationStore.getState();
  return [relations, positions];
});

export const useRelationStore = create<RelationState>((set, get) => {
  const mine = (projectId: string) => get().projectId === projectId;

  return {
    projectId: null,
    relations: [],
    positions: {},
    loaded: false,
    loading: false,
    error: null,

    fetchRelations: async (projectId) => {
      const same = mine(projectId);

      set({
        projectId,
        relations: same ? get().relations : [],
        positions: same ? get().positions : {},
        loaded: same && get().loaded,
        loading: true,
        error: null,
      });

      await reader.read(
        () => Promise.all([api.listRelations(projectId), api.getGraphPositions(projectId)]),
        ([relations, positions]) => {
          set({
            relations,
            positions: Object.fromEntries(positions.map((p) => [p.characterId, { x: p.x, y: p.y }])),
            loaded: true,
            loading: false,
          });
        },
        (error) => {
          set({ loading: false, error: messageOf(error, i18n.t("errors:load.relations")) });
        },
      );
    },

    createRelation: async (projectId, input) => {
      const created = await api.createRelation(projectId, input);
      if (mine(projectId)) set({ relations: [...get().relations, created] });
      return created;
    },

    updateRelation: async (projectId, id, input) => {
      const saved = await api.updateRelation(projectId, id, input);
      if (mine(projectId)) {
        set({ relations: get().relations.map((r) => (r.id === id ? saved : r)) });
      }
      return saved;
    },

    deleteRelation: async (projectId, id) => {
      const trashId = await api.deleteRelation(projectId, id);
      announceDeletion(
        projectId,
        trashId,
        "relation",
        relationLabel(
          projectId,
          get().relations.find((r) => r.id === id),
        ),
      );
      if (mine(projectId)) set({ relations: get().relations.filter((r) => r.id !== id) });
    },

    savePositions: async (projectId, positions) => {
      if (mine(projectId)) {
        const next = { ...get().positions };
        for (const p of positions) next[p.characterId] = { x: p.x, y: p.y };
        set({ positions: next });
      }
      await api.saveGraphPositions(projectId, positions);
    },

    clearPositions: async (projectId) => {
      await api.clearGraphPositions(projectId);
      if (mine(projectId)) set({ positions: {} });
    },

    forgetCharacter: (projectId, characterId) => {
      if (!mine(projectId)) return;

      const positions = { ...get().positions };
      delete positions[characterId];

      set({
        relations: get().relations.filter((r) => r.sourceId !== characterId && r.targetId !== characterId),
        positions,
      });
    },

    reset: () => {
      reader.cancel();
      set({ projectId: null, relations: [], positions: {}, loaded: false, loading: false, error: null });
    },
  };
});

const EMPTY: Relation[] = [];
const NO_POSITIONS: Record<string, { x: number; y: number }> = {};

/** Relations d'un projet ; chargées au premier besoin. */
export function useProjectRelations(projectId: string) {
  const mine = useRelationStore((state) => state.projectId === projectId);
  const relations = useRelationStore((state) => (mine ? state.relations : EMPTY));
  const positions = useRelationStore((state) => (mine ? state.positions : NO_POSITIONS));
  const loaded = useRelationStore((state) => mine && state.loaded);
  const loading = useRelationStore((state) => mine && state.loading);
  const error = useRelationStore((state) => (mine ? state.error : null));
  const fetchRelations = useRelationStore((state) => state.fetchRelations);

  const needsFetch = !mine || (!loaded && !loading && !error);

  useEffect(() => {
    if (needsFetch) void fetchRelations(projectId);
  }, [needsFetch, fetchRelations, projectId]);

  return { relations, positions, loaded, error, reload: () => fetchRelations(projectId) };
}

// Corbeille : relecture après restauration.
onTrashRestored((projectId, kind) => {
  const relations = useRelationStore.getState();
  if (relations.projectId === projectId && ["character", "relation", "structureNode"].includes(kind)) return relations.fetchRelations(projectId);
});
