import i18n from "@/i18n";
import { create } from "zustand";
import { api, ApiError } from "@/lib/api";
import { forgetProjectSaves } from "@/lib/saveQueue";
import { forgetSessionCaches } from "@/lib/sessionCache";
import { useCharacterStore } from "@/stores/characterStore";
import { useLocationStore } from "@/stores/locationStore";
import { usePlaceLinkStore } from "@/stores/placeLinkStore";
import { useWorldLinkStore } from "@/stores/worldLinkStore";
import { useWorldStore } from "@/stores/worldStore";
import { useRelationStore } from "@/stores/relationStore";
import { useGlossaryStore } from "@/stores/glossaryStore";
import { useSheetDisplayStore } from "@/stores/sheetDisplayStore";
import { usePlotStore } from "@/stores/plotStore";
import { useNoteStore } from "@/stores/noteStore";
import { useToastStore } from "@/stores/toastStore";
import { useTrashStore } from "@/stores/trashStore";
import { useStructureStore } from "@/stores/structureStore";
import { useSynopsisStore } from "@/stores/synopsisStore";
import { useProjectLogoStore } from "@/stores/projectLogoStore";
import type { GanixImportMode, GanixImportOutcome, Project, ProjectStatus, ProjectType, ProjectVisibility, VisibilityChange } from "@/types";
import { createReader, messageOf } from "@/stores/helpers";
import { ignoreError } from "@/lib/problemReport";

export interface OpenFailure {
  projectId: string;
  message: string;
  /** Sa base est abîmée ou a disparu : une copie est proposée. */
  damaged: boolean;
}

interface CreateProjectInput {
  name: string;
  description: string;
  projectType: ProjectType;
}

interface UpdateProjectInput {
  id: string;
  name?: string;
  description?: string;
  projectType?: ProjectType;
  status?: ProjectStatus;
  isFavorite?: boolean;
  isArchived?: boolean;
}

interface ProjectState {
  projects: Project[];
  currentProjectId: string | null;
  /**
   * Dernier projet ouvert pendant la session. Contrairement à
   * `currentProjectId`, il est gardé en quittant l'espace de travail : le
   * bouton « Revenir au projet » de la barre du haut y ramène.
   */
  lastProjectId: string | null;
  query: string;
  loading: boolean;
  error: string | null;
  /** Dernier projet qui ne s'est pas ouvert, jusqu'à une ouverture réussie. */
  openFailure: OpenFailure | null;

  setQuery: (query: string) => void;
  clearError: () => void;
  clearOpenFailure: () => void;

  fetchProjects: () => Promise<void>;

  createProject: (input: CreateProjectInput) => Promise<Project>;

  updateProject: (input: UpdateProjectInput) => Promise<Project>;

  duplicateProject: (id: string) => Promise<Project>;

  /**
   * Rend un projet privé ou public (connexion nécessaire). Public → privé :
   * `confirmName` reprend le nom du projet, retapé par l'utilisateur.
   */
  setVisibility: (id: string, visibility: ProjectVisibility, confirmName?: string) => Promise<VisibilityChange>;

  /** Place un projet dans la corbeille (30 jours). */
  /** `confirmName` : nom retapé, exigé pour un projet public. */
  deleteProject: (id: string, confirmName?: string) => Promise<void>;

  /** Projets dans la corbeille (chargés à la demande). */
  trash: Project[];
  trashLoading: boolean;
  fetchTrash: () => Promise<void>;
  /** Sort des projets de la corbeille ; retourne ceux restaurés. */
  restoreProjects: (ids: string[]) => Promise<Project[]>;
  /**
   * Supprime définitivement des projets de la corbeille. `confirmPublic` :
   * la suppression de projets publics a été confirmée par une saisie.
   */
  purgeProjects: (ids: string[], confirmPublic?: boolean) => Promise<void>;
  /** Confirme l'import d'un `.ganix` vérifié et l'ajoute à la liste. */
  importGanix: (stagingId: string, mode: GanixImportMode) => Promise<GanixImportOutcome>;

  /**
   * Ouvre un projet : enregistre l'ouverture côté Rust, met à jour
   * le projet dans le store et le définit comme projet courant.
   */
  openProject: (id: string) => Promise<Project>;

  closeProject: () => void;
  reset: () => void;
}

const initial: Pick<
  ProjectState,
  "projects" | "currentProjectId" | "lastProjectId" | "query" | "loading" | "error" | "openFailure" | "trash" | "trashLoading"
> = {
  projects: [],
  currentProjectId: null,
  lastProjectId: null,
  query: "",
  loading: false,
  error: null,
  openFailure: null,
  trash: [],
  trashLoading: false,
};

/** Vrai si la base du projet est abîmée ou a disparu. */
function isDamaged(error: unknown): boolean {
  return error instanceof ApiError && (error.key === "project.dataMissing" || error.key === "project.dataUnreadable");
}

/** Remplace un projet existant ou l'ajoute en tête de liste. */
function upsert(projects: Project[], project: Project): Project[] {
  const exists = projects.some((item) => item.id === project.id);

  return exists ? projects.map((item) => (item.id === project.id ? project : item)) : [project, ...projects];
}

const projectReader = createReader(() => [useProjectStore.getState().projects]);
const trashReader = createReader(() => [useProjectStore.getState().trash]);

export const useProjectStore = create<ProjectState>((set, get) => {
  /**
   * Action refusée : l'erreur est relancée, et l'écran qui l'a demandée
   * l'affiche. `error` ne garde que la lecture de la liste, sinon le même
   * échec s'afficherait deux fois sur le tableau de bord.
   */
  function fail(error: unknown, fallback: string): never {
    set({ loading: false });

    throw error instanceof Error ? error : new Error(messageOf(error, fallback));
  }

  return {
    ...initial,

    setQuery: (query) => {
      set({ query });
    },

    clearError: () => {
      set({ error: null });
    },

    clearOpenFailure: () => {
      set({ openFailure: null });
    },

    fetchProjects: async () => {
      set({
        loading: true,
        error: null,
      });

      await projectReader.read(
        () => api.listProjects(),
        (projects) => {
          set({ projects, loading: false, error: null });
        },
        (error) => {
          set({ loading: false, error: messageOf(error, i18n.t("errors:load.projects")) });
        },
      );
    },

    createProject: async (input) => {
      set({
        loading: true,
        error: null,
      });

      try {
        const project = await api.createProject({
          name: input.name,
          description: input.description,
          projectType: input.projectType,
        });

        set((state) => ({
          projects: upsert(state.projects, project),
          loading: false,
          error: null,
        }));

        return project;
      } catch (error) {
        return fail(error, i18n.t("errors:load.createProject"));
      }
    },

    updateProject: async (input) => {
      set({
        loading: true,
        error: null,
      });

      try {
        const { id, name, description, projectType, status, isFavorite, isArchived } = input;

        const project = await api.updateProject(id, {
          name,
          description,
          projectType,
          status,
          isFavorite,
          isArchived,
        });

        set((state) => ({
          projects: upsert(state.projects, project),
          loading: false,
          error: null,
        }));

        return project;
      } catch (error) {
        return fail(error, i18n.t("errors:load.updateProject"));
      }
    },

    duplicateProject: async (id) => {
      set({
        loading: true,
        error: null,
      });

      try {
        const project = await api.duplicateProject(id);

        set((state) => ({
          projects: upsert(state.projects, project),
          loading: false,
          error: null,
        }));

        return project;
      } catch (error) {
        return fail(error, i18n.t("errors:load.duplicateProject"));
      }
    },

    setVisibility: async (id, visibility, confirmName) => {
      set({
        loading: true,
        error: null,
      });

      try {
        const change = await api.setProjectVisibility(id, visibility, confirmName);

        set((state) => ({
          projects: upsert(state.projects, change.project),
          loading: false,
          error: null,
        }));

        return change;
      } catch (error) {
        return fail(error, i18n.t("errors:load.visibility"));
      }
    },

    importGanix: async (stagingId, mode) => {
      const outcome = await api.confirmGanixImport(stagingId, mode);

      // Remplacement : les données gardées en mémoire pour ce projet sont
      // périmées et seront relues à la prochaine ouverture.
      if (outcome.backup) {
        forgetProjectSaves(outcome.project.id);
        useSynopsisStore.getState().reset();
        useProjectLogoStore.getState().reset();
        useCharacterStore.getState().reset();
        useRelationStore.getState().reset();
        useLocationStore.getState().reset();
        usePlaceLinkStore.getState().reset();
        useWorldStore.getState().reset();
        useWorldLinkStore.getState().reset();
        useStructureStore.getState().reset();
        useNoteStore.getState().reset();
        usePlotStore.getState().reset();
        useGlossaryStore.getState().reset();
        useSheetDisplayStore.getState().reset();
        useTrashStore.getState().reset();
        useToastStore.getState().clear();
        forgetSessionCaches();
      }

      set((state) => ({
        projects: upsert(state.projects, outcome.project),
        error: null,
      }));

      // La sauvegarde de l'ancienne version est dans la corbeille des projets.
      if (outcome.backup) void get().fetchTrash();

      return outcome;
    },

    deleteProject: async (id, confirmName) => {
      set({
        loading: true,
        error: null,
      });

      try {
        await api.deleteProject(id, confirmName);

        set((state) => ({
          projects: state.projects.filter((project) => project.id !== id),
          currentProjectId: state.currentProjectId === id ? null : state.currentProjectId,
          lastProjectId: state.lastProjectId === id ? null : state.lastProjectId,
          loading: false,
          error: null,
        }));
        // Le projet est maintenant dans la corbeille : son compteur suit.
        void get().fetchTrash().catch(ignoreError);
      } catch (error) {
        fail(error, i18n.t("errors:load.deleteProject"));
      }
    },

    fetchTrash: async () => {
      set({ trashLoading: true });

      await trashReader.read(
        () => api.listProjectTrash(),
        (trash) => {
          set({ trash, trashLoading: false });
        },
        (error) => {
          set({ trashLoading: false });
          throw error;
        },
      );
    },

    restoreProjects: async (ids) => {
      const restored: Project[] = [];

      try {
        for (const id of ids) {
          restored.push(await api.restoreProject(id));
        }
      } finally {
        const back = new Set(restored.map((project) => project.id));

        set((state) => ({
          projects: restored.reduce(upsert, state.projects),
          trash: state.trash.filter((project) => !back.has(project.id)),
        }));
      }

      return restored;
    },

    purgeProjects: async (ids, confirmPublic = false) => {
      const purged = new Set<string>();

      try {
        for (const id of ids) {
          await api.purgeProject(id, confirmPublic);
          purged.add(id);
        }
      } finally {
        set((state) => ({
          trash: state.trash.filter((project) => !purged.has(project.id)),
        }));
      }
    },

    openProject: async (id) => {
      try {
        const project = await api.openProject(id);

        set((state) => ({
          projects: upsert(state.projects, project),
          currentProjectId: id,
          lastProjectId: id,
          error: null,
          openFailure: null,
        }));

        return project;
      } catch (error) {
        // Gardé à part de `error`, effacé à chaque lecture de la liste : le
        // tableau de bord explique ainsi l'échec même en y revenant.
        set({
          openFailure: { projectId: id, message: messageOf(error, i18n.t("errors:load.openProject")), damaged: isDamaged(error) },
        });
        throw error;
      }
    },

    closeProject: () => {
      // Le synopsis, les personnages et les lieux appartiennent au projet qu'on quitte.
      useSynopsisStore.getState().reset();
      useProjectLogoStore.getState().reset();
      useCharacterStore.getState().reset();
      useRelationStore.getState().reset();
      useLocationStore.getState().reset();
      usePlaceLinkStore.getState().reset();
      useWorldStore.getState().reset();
      useWorldLinkStore.getState().reset();
      useStructureStore.getState().reset();
      useNoteStore.getState().reset();
      usePlotStore.getState().reset();
      useGlossaryStore.getState().reset();
      useSheetDisplayStore.getState().reset();
      useTrashStore.getState().reset();
      useToastStore.getState().clear();

      set({
        currentProjectId: null,
      });
    },

    reset: () => {
      // Appelé à la connexion, à la déconnexion et en quittant le mode
      // invité : aucune donnée de la session précédente ne doit rester
      // en mémoire.
      useSynopsisStore.getState().reset();
      useProjectLogoStore.getState().reset();
      useCharacterStore.getState().reset();
      useRelationStore.getState().reset();
      useLocationStore.getState().reset();
      usePlaceLinkStore.getState().reset();
      useWorldStore.getState().reset();
      useWorldLinkStore.getState().reset();
      useStructureStore.getState().reset();
      useNoteStore.getState().reset();
      usePlotStore.getState().reset();
      useGlossaryStore.getState().reset();
      useSheetDisplayStore.getState().reset();
      useTrashStore.getState().reset();
      useToastStore.getState().clear();
      // Caches d'images déchiffrées et autres stores inscrits (manga, série…).
      forgetSessionCaches();

      projectReader.cancel();
      trashReader.cancel();
      set(initial);
    },
  };
});
