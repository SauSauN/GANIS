import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import { announceDeletion, placeLinkLabel } from "@/lib/trash";
import type { CharacterLocation, CharacterLocationInput } from "@/types";
import { errorText } from "@/lib/errors";
import { createReader, replaceById } from "@/stores/helpers";
import { onTrashRestored } from "@/lib/trashEvents";

/*
 * Liens personnage ↔ lieu du projet ouvert. Comme les autres stores du
 * projet, il sait à quel projet appartiennent ses données et il est vidé
 * en quittant le projet (voir `projectStore`).
 */

interface PlaceLinkState {
  projectId: string | null;
  links: CharacterLocation[];
  loaded: boolean;
  loading: boolean;
  error: string | null;

  fetchLinks: (projectId: string) => Promise<void>;
  createLink: (projectId: string, input: CharacterLocationInput) => Promise<CharacterLocation>;
  updateLink: (projectId: string, id: string, input: CharacterLocationInput) => Promise<CharacterLocation>;
  deleteLink: (projectId: string, id: string) => Promise<void>;
  /** Le personnage ou le lieu a été supprimé : Rust a supprimé ses liens. */
  forget: (projectId: string, side: "character" | "location", id: string) => void;
  reset: () => void;
}

/** Lecture en cours : refaite si un enregistrement passe devant. */
const reader = createReader(() => {
  const { links } = usePlaceLinkStore.getState();
  return [links];
});

export const usePlaceLinkStore = create<PlaceLinkState>((set, get) => {
  function upsert(projectId: string, link: CharacterLocation) {
    if (get().projectId !== projectId) return;
    set({ links: replaceById(get().links, link) });
  }

  return {
    projectId: null,
    links: [],
    loaded: false,
    loading: false,
    error: null,

    fetchLinks: async (projectId) => {
      const sameProject = get().projectId === projectId;

      set({
        projectId,
        links: sameProject ? get().links : [],
        loaded: sameProject && get().loaded,
        loading: true,
        error: null,
      });

      await reader.read(
        () => api.listCharacterLocations(projectId),
        (links) => {
          set({ links, loaded: true, loading: false });
        },
        (error) => {
          set({
            loading: false,
            error: errorText(error, "errors:load.placeLinks"),
          });
        },
      );
    },

    createLink: async (projectId, input) => {
      const created = await api.createCharacterLocation(projectId, input);
      upsert(projectId, created);
      return created;
    },

    updateLink: async (projectId, id, input) => {
      const saved = await api.updateCharacterLocation(projectId, id, input);
      upsert(projectId, saved);
      return saved;
    },

    deleteLink: async (projectId, id) => {
      const before = get().links.find((item) => item.id === id);
      const trashId = await api.deleteCharacterLocation(projectId, id);
      announceDeletion(projectId, trashId, "placeLink", placeLinkLabel(projectId, before));
      if (get().projectId !== projectId) return;
      set({ links: get().links.filter((item) => item.id !== id) });
    },

    forget: (projectId, side, id) => {
      if (get().projectId !== projectId) return;
      set({
        links: get().links.filter((link) => (side === "character" ? link.characterId : link.locationId) !== id),
      });
    },

    reset: () => {
      reader.cancel();
      set({ projectId: null, links: [], loaded: false, loading: false, error: null });
    },
  };
});

const EMPTY: CharacterLocation[] = [];

/** Liens d'un projet ; chargés au premier besoin. */
export function useProjectPlaceLinks(projectId: string) {
  const mine = usePlaceLinkStore((state) => state.projectId === projectId);
  const links = usePlaceLinkStore((state) => (mine ? state.links : EMPTY));
  const loaded = usePlaceLinkStore((state) => mine && state.loaded);
  const loading = usePlaceLinkStore((state) => mine && state.loading);
  const error = usePlaceLinkStore((state) => (mine ? state.error : null));
  const fetchLinks = usePlaceLinkStore((state) => state.fetchLinks);

  const needsFetch = !mine || (!loaded && !loading && !error);

  useEffect(() => {
    if (needsFetch) void fetchLinks(projectId);
  }, [needsFetch, fetchLinks, projectId]);

  return { links, loaded, error, reload: () => fetchLinks(projectId) };
}

// Corbeille : relecture après restauration.
onTrashRestored((projectId, kind) => {
  const links = usePlaceLinkStore.getState();
  if (links.projectId === projectId && ["character", "location", "placeLink", "structureNode"].includes(kind)) return links.fetchLinks(projectId);
});
