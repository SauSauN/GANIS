import { useEffect } from "react";
import { create } from "zustand";
import i18n from "@/i18n";
import { api } from "@/lib/api";
import type { StoredBoard } from "@/lib/api/arcsBoards";
import { normalizeBoard, type BoardData } from "@/lib/boards";
import { errorText } from "@/lib/errors";
import { readStoredDocument } from "@/lib/storedDocument";
import { onSessionEnd } from "@/lib/sessionCache";
import { announceDeletion } from "@/lib/trash";
import { onTrashRestored } from "@/lib/trashEvents";
import { useUnsavedStore } from "@/lib/unsavedChanges";
import { toast } from "@/stores/toastStore";
import { createReader } from "@/stores/helpers";

/*
 * Planches d'inspiration du projet ouvert (voir `lib/boards.ts`). Les
 * éléments d'une planche sont enregistrés 600 ms après le dernier geste ;
 * `flush` envoie tout de suite ce qui attend.
 *
 * Une modification reste « en attente » jusqu'à ce que son écriture
 * réussisse : un échec la garde (nouvel essai automatique, bouton
 * « Réessayer »), un changement de projet ne la perd pas, et la fermeture
 * de GANIS la signale comme non enregistrée tant qu'elle n'est pas écrite.
 */

const SAVE_DELAY = 600;
/** Nouvel essai automatique après un échec d'écriture. */
const RETRY_DELAY = 5000;

export interface BoardEntry {
  id: string;
  name: string;
  data: BoardData;
  /** Contenu enregistré illisible : signalé (`data` est vide), jamais réécrit. */
  unreadable?: boolean;
  /** Dernière modification (RFC 3339). */
  updatedAt: string;
}

interface BoardState {
  projectId: string | null;
  boards: BoardEntry[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  load: (projectId: string) => Promise<void>;
  /** Relit les planches du projet ouvert (une planche restaurée est revenue). */
  reload: (projectId: string) => Promise<void>;
  create: (projectId: string, name: string) => Promise<BoardEntry>;
  rename: (projectId: string, id: string, name: string) => Promise<void>;
  /** Copie d'une planche (mêmes éléments), placée à la fin de la liste. */
  duplicate: (projectId: string, id: string, name: string) => Promise<BoardEntry>;
  remove: (projectId: string, id: string) => Promise<void>;
  update: (projectId: string, id: string, fn: (data: BoardData) => void) => void;
  /** Écrit tout ce qui attend (tous projets) ; `false` si une écriture a échoué. */
  flush: () => Promise<boolean>;
}

/** Modification d'une planche pas encore écrite. */
interface Unsent {
  projectId: string;
  id: string;
  data: BoardData;
  /** Augmente à chaque geste : une réponse ne vaut que pour ce qu'elle a envoyé. */
  revision: number;
}

/** Clé d'une planche en attente : projet et planche. */
const keyOf = (projectId: string, id: string) => `${projectId}\u0000${id}`;

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const unsent = new Map<string, Unsent>();
const writing = new Map<string, Promise<boolean>>();
let revision = 0;
/** Écritures finies : une lecture commencée avant l'une d'elles est refaite. */
let written = 0;
const reader = createReader(() => [useBoardStore.getState().boards, written]);

const unsavedId = (key: string) => `board:${key}`;

function schedule(key: string, delay: number) {
  const pending = timers.get(key);
  if (pending) clearTimeout(pending);
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void write(key);
    }, delay),
  );
}

/**
 * Écrit la dernière révision en attente d'une planche. Une seule écriture à
 * la fois par planche ; la file n'est vidée que si la révision envoyée est
 * toujours la dernière. Renvoie `false` si l'écriture a échoué.
 */
function write(key: string): Promise<boolean> {
  const previous = writing.get(key);
  const next = (async () => {
    if (previous) await previous;
    const entry = unsent.get(key);
    if (!entry) return true;

    const sent = entry.revision;
    try {
      await api.saveBoardItems(entry.projectId, entry.id, JSON.stringify(entry.data));
      written++;
    } catch (error) {
      if (unsent.get(key)?.revision === sent) {
        toast({
          message: errorText(error, "workspaceHome:boards.saveFailed"),
          tone: "error",
          key: `board-save:${key}`,
          action: { label: i18n.t("common:actions.retry"), run: () => void write(key) },
        });
        schedule(key, RETRY_DELAY);
      }
      return false;
    }

    if (unsent.get(key)?.revision === sent) {
      unsent.delete(key);
      useUnsavedStore.getState().unregister(unsavedId(key));
    }
    return true;
  })();
  writing.set(key, next);
  void next.finally(() => {
    if (writing.get(key) === next) writing.delete(key);
  });
  return next;
}

/** Retire une planche de la file (supprimée, fin de session). */
function forget(key: string) {
  const timer = timers.get(key);
  if (timer) clearTimeout(timer);
  timers.delete(key);
  unsent.delete(key);
  useUnsavedStore.getState().unregister(unsavedId(key));
}

/** Modifications en attente d'un projet (tests et rechargement). */
export function unsentBoards(projectId: string): string[] {
  return [...unsent.values()].filter((entry) => entry.projectId === projectId).map((entry) => entry.id);
}

function parse(data: string): Pick<BoardEntry, "data" | "unreadable"> {
  const raw = readStoredDocument(data);
  return raw ? { data: normalizeBoard(raw) } : { data: normalizeBoard({}), unreadable: true };
}

/** Planches lues ; ce qui n'a pas encore pu être écrit l'emporte. */
function fromRows(projectId: string, rows: StoredBoard[]): BoardEntry[] {
  return rows.map((row) => {
    const waiting = unsent.get(keyOf(projectId, row.id));
    return { id: row.id, name: row.name, ...(waiting ? { data: structuredClone(waiting.data) } : parse(row.data)), updatedAt: row.updatedAt };
  });
}

export const useBoardStore = create<BoardState>((set, get) => ({
  projectId: null,
  boards: [],

  loaded: false,
  loading: false,
  error: null,

  load: async (projectId) => {
    const state = get();
    if (state.projectId === projectId && (state.loaded || state.loading)) return;
    await get().flush();
    set({ projectId, boards: [], loaded: false, loading: true, error: null });
    await reader.read(
      () => api.listBoards(projectId),
      (rows) => {
        set({ boards: fromRows(projectId, rows), loaded: true, loading: false });
      },
      (error) => {
        set({ loading: false, error: errorText(error, "workspaceHome:boards.loadFailed") });
      },
    );
  },

  reload: async (projectId) => {
    if (get().projectId !== projectId) return;
    await get().flush();
    await reader.read(
      () => api.listBoards(projectId),
      (rows) => set({ boards: fromRows(projectId, rows), loaded: true, loading: false, error: null }),
      (error) => {
        throw error;
      },
    );
  },

  create: async (projectId, name) => {
    const row = await api.createBoard(projectId, name);
    const entry = { id: row.id, name: row.name, ...parse(row.data), updatedAt: row.updatedAt };
    if (get().projectId === projectId) set({ boards: [...get().boards, entry] });
    return entry;
  },

  duplicate: async (projectId, id, name) => {
    const source = get().boards.find((b) => b.id === id);
    if (source?.unreadable) throw new Error("Planche illisible : rien à dupliquer");
    const row = await api.createBoard(projectId, name);
    const data = source ? structuredClone(source.data) : normalizeBoard({});
    const updatedAt = source ? await api.saveBoardItems(projectId, row.id, JSON.stringify(data)) : row.updatedAt;
    const entry = { id: row.id, name: row.name, data, updatedAt };
    if (get().projectId === projectId) set({ boards: [...get().boards, entry] });
    return entry;
  },

  rename: async (projectId, id, name) => {
    const row = await api.renameBoard(projectId, id, name);
    if (get().projectId === projectId) set({ boards: get().boards.map((b) => (b.id === id ? { ...b, name: row.name, updatedAt: row.updatedAt } : b)) });
  },

  remove: async (projectId, id) => {
    const key = keyOf(projectId, id);
    // Le dernier geste part d'abord : la corbeille garde la planche complète.
    if (unsent.has(key) || writing.has(key)) await write(key);
    const name = get().boards.find((b) => b.id === id)?.name ?? "";
    const trashId = await api.deleteBoard(projectId, id);
    forget(key);
    announceDeletion(projectId, trashId, "board", name);
    if (get().projectId === projectId) set({ boards: get().boards.filter((b) => b.id !== id) });
  },

  update: (projectId, id, fn) => {
    const state = get();
    if (state.projectId !== projectId) return;
    const board = state.boards.find((b) => b.id === id);
    if (!board || board.unreadable) return;
    const draft = structuredClone(board.data);
    fn(draft);
    set({ boards: state.boards.map((b) => (b.id === id ? { ...b, data: draft, updatedAt: new Date().toISOString() } : b)) });

    const key = keyOf(projectId, id);
    unsent.set(key, { projectId, id, data: draft, revision: ++revision });
    // Fermer GANIS avant l'écriture : la planche est signalée et enregistrée.
    const unsaved = useUnsavedStore.getState();
    if (!unsaved.entries[unsavedId(key)]) unsaved.register(unsavedId(key), { label: board.name, save: () => write(key) });
    schedule(key, SAVE_DELAY);
  },

  flush: async () => {
    const keys = [...unsent.keys()];
    for (const key of keys) {
      clearTimeout(timers.get(key));
      timers.delete(key);
    }
    const results = await Promise.all(keys.map((key) => write(key)));
    return results.every(Boolean);
  },
}));

// Fin de session : plus rien de ce projet en mémoire.
onSessionEnd(() => {
  for (const key of [...unsent.keys()]) forget(key);
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  reader.cancel();
  useBoardStore.setState(useBoardStore.getInitialState(), true);
});

// Corbeille : une planche restaurée revient dans la liste.
onTrashRestored((projectId, kind) => {
  if (kind === "board") return useBoardStore.getState().reload(projectId);
});

/** Planches du projet, chargées au premier besoin. */
export function useProjectBoards(projectId: string) {
  const boards = useBoardStore((s) => (s.projectId === projectId ? s.boards : null));
  const loaded = useBoardStore((s) => s.projectId === projectId && s.loaded);
  const error = useBoardStore((s) => (s.projectId === projectId ? s.error : null));
  const load = useBoardStore((s) => s.load);

  useEffect(() => {
    void load(projectId);
  }, [load, projectId]);

  useEffect(() => () => void useBoardStore.getState().flush(), []);

  return { boards: boards ?? EMPTY, loaded, error };
}

const EMPTY: BoardEntry[] = [];
