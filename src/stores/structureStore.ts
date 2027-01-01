import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import type { NodeCharacterRole, NodeEntryRole, NodeLocationRole, Structure, StructureLinks, StructureNode, WorldModule } from "@/types";
import { errorText } from "@/lib/errors";
import { ignoreError } from "@/lib/problemReport";
import { onTrashRestored } from "@/lib/trashEvents";
import { createReader } from "@/stores/helpers";

/*
 * Découpage du projet ouvert, partagé par le plan, l'arborescence du
 * panneau latéral, les fiches et les relations : une modification faite
 * dans le plan se voit partout.
 *
 * Le store sait à quel projet appartient son découpage (`projectId`) ; il
 * est vidé en quittant le projet et à la déconnexion (voir `projectStore`).
 */

interface StructureState {
  projectId: string | null;
  structure: Structure | null;
  error: string | null;
  /** Personnages et lieux liés aux éléments (`null` : pas encore chargés). */
  links: StructureLinks | null;
  /**
   * Élément à montrer dans le plan (clic dans l'arborescence) ; `nonce`
   * change à chaque demande, même pour le même élément.
   */
  focus: { nodeId: string; nonce: number } | null;

  /** Recharge le découpage (après chaque modification). */
  fetchStructure: (projectId: string) => Promise<Structure | null>;
  /** Recharge les personnages et lieux liés. */
  fetchLinks: (projectId: string) => Promise<StructureLinks | null>;
  linkCharacter: (projectId: string, nodeId: string, characterId: string, role: NodeCharacterRole) => Promise<void>;
  unlinkCharacter: (projectId: string, nodeId: string, characterId: string) => Promise<void>;
  /** État d'un personnage lié à un élément (continuité), mis à jour sur place. */
  setCharacterState: (projectId: string, nodeId: string, characterId: string, value: string) => Promise<void>;
  linkLocation: (projectId: string, nodeId: string, locationId: string, role: NodeLocationRole) => Promise<void>;
  unlinkLocation: (projectId: string, nodeId: string, locationId: string) => Promise<void>;
  linkEntry: (projectId: string, nodeId: string, kind: WorldModule, entryId: string, role: NodeEntryRole) => Promise<void>;
  unlinkEntry: (projectId: string, nodeId: string, kind: WorldModule, entryId: string) => Promise<void>;
  /**
   * Remplace un élément par sa version enregistrée (texte d'une scène,
   * réglages du romancier) sans tout recharger.
   */
  applyNode: (projectId: string, node: StructureNode) => void;
  /** Change les mêmes champs de plusieurs éléments, déjà enregistrés par Rust. */
  patchNodes: (projectId: string, nodeIds: ReadonlySet<string>, change: Partial<StructureNode>) => void;
  /** Objectif de mots du manuscrit (roman). */
  setManuscriptGoal: (projectId: string, goal: number | null) => Promise<void>;
  /** Demande au plan de montrer un élément. */
  focusNode: (nodeId: string) => void;
  /** Demande traitée par le plan. */
  clearFocus: () => void;
  reset: () => void;
}

const initial = {
  projectId: null,
  structure: null,
  error: null,
  links: null,
  focus: null,
};

/** Une seule lecture à la fois par projet. */
const inflight = new Map<string, Promise<Structure | null>>();

/**
 * Demandes arrivées pendant une lecture. Elles suivent souvent une
 * modification que la lecture en cours n'a pas vue : elle est refaite.
 */
let askedAgain = 0;
const reader = createReader(() => [useStructureStore.getState().structure, askedAgain]);
const linkReader = createReader(() => [useStructureStore.getState().links]);

export const useStructureStore = create<StructureState>()((set, get) => ({
  ...initial,

  fetchStructure: (projectId) => {
    const running = inflight.get(projectId);
    if (running) {
      askedAgain++;
      return running;
    }

    // Projet déjà quitté : rien à relire.
    const opened = get().projectId;
    if (opened !== null && opened !== projectId) return Promise.resolve(null);

    let result: Structure | null = null;

    const request: Promise<Structure | null> = reader
      .read(
        () => api.getStructure(projectId),
        (structure) => {
          inflight.delete(projectId);
          result = structure;
          const sameProject = get().projectId === projectId;

          // Autre projet : ses liens ne sont pas encore chargés.
          set((state) => ({ projectId, structure, error: null, links: sameProject ? state.links : null }));

          // Un élément supprimé emporte ses liens : on les relit.
          if (sameProject && get().links) void get().fetchLinks(projectId).catch(ignoreError);
        },
        (e) => {
          inflight.delete(projectId);
          set({ projectId, error: errorText(e, "errors:load.structure") });
        },
      )
      .then(() => result)
      .finally(() => {
        if (inflight.get(projectId) === request) inflight.delete(projectId);
      });

    inflight.set(projectId, request);
    return request;
  },

  fetchLinks: async (projectId) => {
    if (get().projectId !== projectId) return null;

    let result: StructureLinks | null = null;
    await linkReader.read(
      () => api.listStructureLinks(projectId),
      (links) => {
        result = links;
        set({ links });
      },
      (error) => {
        throw error;
      },
    );
    return result;
  },

  linkCharacter: async (projectId, nodeId, characterId, role) => {
    await api.linkStructureCharacter(projectId, nodeId, characterId, role);
    await get().fetchLinks(projectId);
  },

  setCharacterState: async (projectId, nodeId, characterId, value) => {
    await api.setStructureCharacterState(projectId, nodeId, characterId, value);
    const { links } = get();
    if (get().projectId !== projectId || !links) return;
    const state = value.trim();
    set({
      links: {
        ...links,
        characters: links.characters.map((l) => (l.nodeId === nodeId && l.characterId === characterId ? { ...l, state } : l)),
      },
    });
  },

  unlinkCharacter: async (projectId, nodeId, characterId) => {
    await api.unlinkStructureCharacter(projectId, nodeId, characterId);
    await get().fetchLinks(projectId);
  },

  linkLocation: async (projectId, nodeId, locationId, role) => {
    await api.linkStructureLocation(projectId, nodeId, locationId, role);
    await get().fetchLinks(projectId);
  },

  unlinkLocation: async (projectId, nodeId, locationId) => {
    await api.unlinkStructureLocation(projectId, nodeId, locationId);
    await get().fetchLinks(projectId);
  },

  linkEntry: async (projectId, nodeId, kind, entryId, role) => {
    await api.linkStructureEntry(projectId, nodeId, kind, entryId, role);
    await get().fetchLinks(projectId);
  },

  unlinkEntry: async (projectId, nodeId, kind, entryId) => {
    await api.unlinkStructureEntry(projectId, nodeId, kind, entryId);
    await get().fetchLinks(projectId);
  },

  applyNode: (projectId, node) => {
    const { structure } = get();
    if (get().projectId !== projectId || !structure) return;
    set({ structure: { ...structure, nodes: structure.nodes.map((n) => (n.id === node.id ? node : n)) } });
  },

  patchNodes: (projectId, nodeIds, change) => {
    const { structure } = get();
    if (get().projectId !== projectId || !structure) return;

    set({ structure: { ...structure, nodes: structure.nodes.map((n) => (nodeIds.has(n.id) ? { ...n, ...change } : n)) } });
  },

  setManuscriptGoal: async (projectId, goal) => {
    const saved = await api.setManuscriptGoal(projectId, goal);
    const { structure } = get();
    if (get().projectId === projectId && structure) set({ structure: { ...structure, manuscriptGoal: saved } });
  },

  focusNode: (nodeId) => set({ focus: { nodeId, nonce: Date.now() } }),

  clearFocus: () => set({ focus: null }),

  reset: () => {
    inflight.clear();
    reader.cancel();
    linkReader.cancel();
    set(initial);
  },
}));

/**
 * Découpage d'un projet : chargé au premier besoin, puis partagé. Ne
 * renvoie jamais le découpage d'un autre projet.
 */
export function useProjectStructureData(projectId: string) {
  const sameProject = useStructureStore((state) => state.projectId === projectId);
  const structure = useStructureStore((state) => (state.projectId === projectId ? state.structure : null));
  const error = useStructureStore((state) => (state.projectId === projectId ? state.error : null));
  const fetchStructure = useStructureStore((state) => state.fetchStructure);

  useEffect(() => {
    // Plusieurs panneaux s'ouvrent ensemble : une seule lecture suffit.
    if ((!sameProject || (!structure && !error)) && !inflight.has(projectId)) {
      void fetchStructure(projectId);
    }
    // Chargé une fois par projet ; les modifications rechargent elles-mêmes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, sameProject]);

  return { structure, error, reload: () => fetchStructure(projectId) };
}

/**
 * Personnages et lieux liés aux éléments du découpage d'un projet,
 * chargés au premier besoin (avec le découpage).
 */
export function useProjectStructureLinks(projectId: string) {
  const { structure } = useProjectStructureData(projectId);
  const links = useStructureStore((state) => (state.projectId === projectId ? state.links : null));
  const fetchLinks = useStructureStore((state) => state.fetchLinks);

  useEffect(() => {
    if (structure && !links) {
      void fetchLinks(projectId).catch(ignoreError);
    }
  }, [projectId, structure, links, fetchLinks]);

  return links;
}

// Corbeille : relecture après restauration.
onTrashRestored((projectId, kind) => {
  const structure = useStructureStore.getState();
  if (structure.projectId === projectId && ["character", "location", "structureNode"].includes(kind)) {
    return Promise.allSettled([structure.fetchStructure(projectId), structure.fetchLinks(projectId)]);
  }
});
