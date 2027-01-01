import { useEffect } from "react";
import { create } from "zustand";
import i18n from "@/i18n";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { createSaveQueue } from "@/lib/saveQueue";
import { announceDeletion, announceDeletions } from "@/lib/trash";
import { folderAndDescendants } from "@/lib/notes";
import type { Note, NoteFolder, NoteSummary, NoteUpdate, StickyColor, StickyNote, StickyUpdate } from "@/types";
import { createReader, messageOf, replaceById } from "@/stores/helpers";
import { ignoreError } from "@/lib/problemReport";
import { onTrashRestored } from "@/lib/trashEvents";

/*
 * Notes du projet ouvert : dossiers, notes (sans leur contenu) et post-it
 * du mur.
 *
 * Le contenu d'une note n'est chargé que par sa fiche (`api.getNote`) : la
 * liste reste légère même avec de longues notes. Comme les autres stores,
 * celui-ci sait à quel projet appartiennent ses données et il est vidé en
 * quittant le projet et à la déconnexion (voir `projectStore`).
 */

interface NoteState {
  projectId: string | null;
  folders: NoteFolder[];
  notes: NoteSummary[];
  loaded: boolean;
  loading: boolean;
  error: string | null;

  stickies: StickyNote[];
  stickiesLoaded: boolean;
  stickiesError: string | null;

  /** Dossier choisi pour la prochaine note créée (« Nouvelle note ici »). */
  createFolder: string | null;

  /** `language` : langue des notes système (par défaut, celle du logiciel). */
  fetchNotes: (projectId: string, language?: string) => Promise<void>;
  createFolderIn: (projectId: string, parentId: string | null, name: string) => Promise<NoteFolder>;
  renameFolder: (projectId: string, id: string, name: string) => Promise<void>;
  moveFolder: (projectId: string, id: string, parentId: string | null) => Promise<void>;
  deleteFolder: (projectId: string, id: string) => Promise<void>;

  createNote: (projectId: string, folderId: string | null, title: string) => Promise<Note>;
  updateNote: (projectId: string, id: string, input: NoteUpdate) => Promise<Note>;
  moveNote: (projectId: string, id: string, folderId: string | null) => Promise<void>;
  deleteNote: (projectId: string, id: string) => Promise<void>;
  /** Supprime plusieurs notes (un seul message, un seul « Annuler »). */
  deleteNotes: (projectId: string, ids: string[]) => Promise<void>;
  /** Déplace plusieurs notes dans un dossier (`null` : racine). */
  moveNotes: (projectId: string, ids: string[], folderId: string | null) => Promise<void>;

  fetchStickies: (projectId: string) => Promise<void>;
  createSticky: (projectId: string, color: StickyColor, x: number, y: number) => Promise<StickyNote>;
  /** Mise à jour immédiate à l'écran, puis enregistrement. */
  updateSticky: (projectId: string, id: string, input: StickyUpdate) => Promise<void>;
  /** Texte tapé dans un post-it : enregistré un instant après la dernière frappe. */
  typeSticky: (projectId: string, id: string, text: string) => void;
  /** Texte tapé pas encore enregistré, s'il y en a un. */
  typedText: (projectId: string, id: string) => string | undefined;
  /** Enregistre tout de suite les textes tapés ; `false` si une écriture a échoué. */
  flushStickies: () => Promise<boolean>;
  raiseSticky: (projectId: string, id: string) => Promise<void>;
  deleteSticky: (projectId: string, id: string) => Promise<void>;

  setCreateFolder: (folderId: string | null) => void;
  reset: () => void;
}

const noteReader = createReader(() => {
  const { folders, notes } = useNoteStore.getState();
  return [folders, notes];
});
const stickyReader = createReader(() => [useNoteStore.getState().stickies]);

const summaryOf = ({ content: _content, ...summary }: Note): NoteSummary => summary;

/** Comme Rust : épinglées d'abord, puis les plus récentes. */
function sortNotes(list: NoteSummary[]): NoteSummary[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

/** Délai avant l'enregistrement du texte d'un post-it (ms). */
const STICKY_TEXT_DELAY = 600;

export const useNoteStore = create<NoteState>((set, get) => {
  const mine = (projectId: string) => get().projectId === projectId;

  function upsertNote(projectId: string, note: Note) {
    if (!mine(projectId)) return;
    const others = get().notes.filter((item) => item.id !== note.id);
    set({ notes: sortNotes([...others, summaryOf(note)]) });
  }

  function upsertFolder(projectId: string, folder: NoteFolder) {
    if (!mine(projectId)) return;
    set({ folders: replaceById(get().folders, folder) });
  }

  /**
   * Reprend la réponse du moteur, seulement pour les champs envoyés : deux
   * réponses peuvent arriver dans le désordre, et la plus ancienne ne doit
   * pas ramener un texte ou une position dépassés.
   */
  function applySticky(projectId: string, saved: StickyNote, sent: Array<keyof StickyUpdate>) {
    if (!mine(projectId)) return;
    const fields = Object.fromEntries(sent.map((field) => [field, saved[field]]));
    set({ stickies: get().stickies.map((item) => (item.id === saved.id ? { ...item, ...fields, updatedAt: saved.updatedAt } : item)) });
  }

  /** Textes de post-it tapés, pas encore écrits (voir `lib/saveQueue.ts`). */
  const typed = createSaveQueue<string>({
    prefix: "sticky",
    delay: STICKY_TEXT_DELAY,
    write: async (projectId, id, text) => applySticky(projectId, await api.updateStickyNote(projectId, id, { text }), ["text"]),
    failed: (error) => errorText(error),
  });

  return {
    projectId: null,
    folders: [],
    notes: [],
    loaded: false,
    loading: false,
    error: null,
    stickies: [],
    stickiesLoaded: false,
    stickiesError: null,
    createFolder: null,

    fetchNotes: async (projectId, language) => {
      const same = mine(projectId);

      set({
        projectId,
        folders: same ? get().folders : [],
        notes: same ? get().notes : [],
        loaded: same && get().loaded,
        stickies: same ? get().stickies : [],
        stickiesLoaded: same && get().stickiesLoaded,
        stickiesError: same ? get().stickiesError : null,
        createFolder: same ? get().createFolder : null,
        loading: true,
        error: null,
      });

      await noteReader.read(
        async () => {
          // Notes système : titres dans la langue du logiciel, contenu à jour des fiches.
          await api.syncSystemNotes(projectId, language ?? i18n.language).catch(ignoreError);
          return Promise.all([api.listNoteFolders(projectId), api.listNotes(projectId)]);
        },
        ([folders, notes]) => {
          set({ folders, notes, loaded: true, loading: false });
        },
        (error) => {
          set({ loading: false, error: messageOf(error, i18n.t("errors:load.notes")) });
        },
      );
    },

    createFolderIn: async (projectId, parentId, name) => {
      const folder = await api.createNoteFolder(projectId, parentId, name);
      upsertFolder(projectId, folder);
      return folder;
    },

    renameFolder: async (projectId, id, name) => {
      upsertFolder(projectId, await api.renameNoteFolder(projectId, id, name));
    },

    moveFolder: async (projectId, id, parentId) => {
      upsertFolder(projectId, await api.moveNoteFolder(projectId, id, parentId));
    },

    deleteFolder: async (projectId, id) => {
      const before = get().folders.find((item) => item.id === id);
      const trashId = await api.deleteNoteFolder(projectId, id);
      announceDeletion(projectId, trashId, "noteFolder", before?.name ?? "");
      if (!mine(projectId)) return;

      // Comme Rust : sous-dossiers supprimés, leurs notes remontent à la racine.
      const removed = folderAndDescendants(get().folders, id);
      set({
        folders: get().folders.filter((folder) => !removed.has(folder.id)),
        notes: get().notes.map((note) => (note.folderId && removed.has(note.folderId) ? { ...note, folderId: null } : note)),
        createFolder: get().createFolder && removed.has(get().createFolder!) ? null : get().createFolder,
      });
    },

    createNote: async (projectId, folderId, title) => {
      const note = await api.createNote(projectId, folderId, title);
      upsertNote(projectId, note);
      return note;
    },

    updateNote: async (projectId, id, input) => {
      const note = await api.updateNote(projectId, id, input);
      upsertNote(projectId, note);
      return note;
    },

    moveNote: async (projectId, id, folderId) => {
      upsertNote(projectId, await api.moveNote(projectId, id, folderId));
    },

    deleteNote: async (projectId, id) => {
      const before = get().notes.find((item) => item.id === id);
      const trashId = await api.deleteNote(projectId, id);
      announceDeletion(projectId, trashId, "note", before?.title ?? "");
      if (mine(projectId)) set({ notes: get().notes.filter((note) => note.id !== id) });
    },

    deleteNotes: async (projectId, ids) => {
      const trashIds: string[] = [];
      const removed = new Set<string>();

      try {
        for (const id of ids) {
          trashIds.push(await api.deleteNote(projectId, id));
          removed.add(id);
        }
      } finally {
        announceDeletions(projectId, trashIds);
        if (mine(projectId)) set({ notes: get().notes.filter((note) => !removed.has(note.id)) });
      }
    },

    moveNotes: async (projectId, ids, folderId) => {
      for (const id of ids) {
        upsertNote(projectId, await api.moveNote(projectId, id, folderId));
      }
    },

    fetchStickies: async (projectId) => {
      if (!mine(projectId)) {
        // Le mur peut s'ouvrir avant la liste : le store change de projet.
        noteReader.cancel();
        set({
          projectId,
          folders: [],
          notes: [],
          loaded: false,
          loading: false,
          error: null,
          stickies: [],
          stickiesLoaded: false,
          createFolder: null,
        });
      }

      set({ stickiesError: null });

      await stickyReader.read(
        () => api.listStickyNotes(projectId),
        (stickies) => {
          if (!mine(projectId)) return;
          set({ stickies, stickiesLoaded: true });
        },
        (error) => {
          if (!mine(projectId)) return;
          set({ stickiesError: messageOf(error, i18n.t("errors:load.stickies")) });
        },
      );
    },

    createSticky: async (projectId, color, x, y) => {
      const sticky = await api.createStickyNote(projectId, color, x, y);
      if (mine(projectId)) set({ stickies: [...get().stickies, sticky] });
      return sticky;
    },

    updateSticky: async (projectId, id, input) => {
      if (mine(projectId)) {
        set({ stickies: get().stickies.map((item) => (item.id === id ? { ...item, ...input } : item)) });
      }

      try {
        applySticky(projectId, await api.updateStickyNote(projectId, id, input), Object.keys(input) as Array<keyof StickyUpdate>);
      } catch (error) {
        // Refusé : le mur est relu pour ne pas afficher un état faux.
        void get().fetchStickies(projectId);
        throw error;
      }
    },

    typeSticky: (projectId, id, text) => typed.push(projectId, id, text, i18n.t("unsaved:items.sticky")),

    typedText: (projectId, id) => typed.waiting(projectId, id),

    flushStickies: () => typed.flush(),

    raiseSticky: async (projectId, id) => {
      const top = Math.max(0, ...get().stickies.map((item) => item.z));
      const current = get().stickies.find((item) => item.id === id);
      if (!current || (current.z === top && get().stickies.filter((s) => s.z === top).length === 1)) return;

      if (mine(projectId)) {
        set({ stickies: get().stickies.map((item) => (item.id === id ? { ...item, z: top + 1 } : item)) });
      }
      applySticky(projectId, await api.raiseStickyNote(projectId, id), ["z"]);
    },

    deleteSticky: async (projectId, id) => {
      // Le texte en cours part avec le post-it dans la corbeille.
      await typed.flush();
      const before = get().stickies.find((item) => item.id === id);
      const trashId = await api.deleteStickyNote(projectId, id);
      typed.forget(projectId, id);
      announceDeletion(projectId, trashId, "sticky", (before?.text ?? "").replace(/\s+/g, " ").slice(0, 40));
      if (mine(projectId)) set({ stickies: get().stickies.filter((item) => item.id !== id) });
    },

    setCreateFolder: (folderId) => set({ createFolder: folderId }),

    reset: () => {
      noteReader.cancel();
      stickyReader.cancel();
      set({
        projectId: null,
        folders: [],
        notes: [],
        loaded: false,
        loading: false,
        error: null,
        stickies: [],
        stickiesLoaded: false,
        stickiesError: null,
        createFolder: null,
      });
    },
  };
});

// Notes système : leurs titres (dossiers, noms des éléments, intertitres)
// suivent la langue du logiciel ; on les recalcule quand elle change.
i18n.on("languageChanged", (language: string) => {
  const { projectId, loaded, fetchNotes } = useNoteStore.getState();
  if (projectId && loaded) void fetchNotes(projectId, language);
});

const NO_FOLDERS: NoteFolder[] = [];
const NO_NOTES: NoteSummary[] = [];
const NO_STICKIES: StickyNote[] = [];

/** Dossiers et notes d'un projet ; chargés au premier besoin. */
export function useProjectNotes(projectId: string) {
  const isMine = useNoteStore((state) => state.projectId === projectId);
  const folders = useNoteStore((state) => (isMine ? state.folders : NO_FOLDERS));
  const notes = useNoteStore((state) => (isMine ? state.notes : NO_NOTES));
  const loaded = useNoteStore((state) => isMine && state.loaded);
  const loading = useNoteStore((state) => isMine && state.loading);
  const error = useNoteStore((state) => (isMine ? state.error : null));
  const fetchNotes = useNoteStore((state) => state.fetchNotes);

  const needsFetch = !isMine || (!loaded && !loading && !error);

  useEffect(() => {
    if (needsFetch) void fetchNotes(projectId);
  }, [needsFetch, fetchNotes, projectId]);

  return { folders, notes, loaded, loading, error, reload: () => fetchNotes(projectId) };
}

/** Post-it du mur d'un projet ; chargés au premier besoin. */
export function useProjectStickies(projectId: string) {
  const isMine = useNoteStore((state) => state.projectId === projectId);
  const stickies = useNoteStore((state) => (isMine ? state.stickies : NO_STICKIES));
  const loaded = useNoteStore((state) => isMine && state.stickiesLoaded);
  const error = useNoteStore((state) => (isMine ? state.stickiesError : null));
  const fetchStickies = useNoteStore((state) => state.fetchStickies);

  const needsFetch = !isMine || (!loaded && !error);

  useEffect(() => {
    if (needsFetch) void fetchStickies(projectId);
  }, [needsFetch, fetchStickies, projectId]);

  return { stickies, loaded, error, reload: () => fetchStickies(projectId) };
}

// Corbeille : relecture après restauration.
onTrashRestored((projectId, kind) => {
  const notes = useNoteStore.getState();
  if (notes.projectId !== projectId) return;
  if (kind === "note" || kind === "noteFolder") return notes.fetchNotes(projectId);
  if (kind === "sticky") return notes.fetchStickies(projectId);
});
