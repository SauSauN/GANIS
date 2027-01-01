import i18n from "@/i18n";
import { ApiError } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { onSessionEnd } from "@/lib/sessionCache";
import { useUnsavedStore } from "@/lib/unsavedChanges";
import { toast } from "@/stores/toastStore";

/*
 * File d'écriture de ce qui s'enregistre tout seul, un instant après le
 * geste : trame, arcs, texte des post-it, champs d'une fiche.
 *
 * Une modification reste « en attente » jusqu'à ce que son écriture
 * réussisse :
 * - elle est déclarée dans `unsavedChanges` dès le geste : la barre d'état
 *   la signale, et fermer GANIS l'écrit d'abord ;
 * - une seule écriture à la fois par élément, toujours la dernière version :
 *   deux écritures ne peuvent pas se croiser ;
 * - un échec la garde, avec un nouvel essai automatique et « Réessayer ».
 *
 * Même principe que les planches d'inspiration (`stores/boardStore.ts`).
 */

/** Nouvel essai automatique après un échec d'écriture. */
const RETRY_DELAY = 5000;

interface SaveQueueOptions<T> {
  /** Début des identifiants dans `unsavedChanges` (ex. « plot »). */
  prefix: string;
  /** Attente après le dernier geste (ms). */
  delay: number;
  write: (projectId: string, itemId: string, value: T) => Promise<unknown>;
  /** Message affiché quand l'écriture échoue. */
  failed: (error: unknown) => string;
  /**
   * Valeur refusée par le moteur (hors limites…) : l'abandonner après le
   * message. Sinon elle reste en attente, sans nouvel essai automatique,
   * jusqu'à ce qu'elle soit corrigée.
   */
  dropInvalid?: boolean;
}

export interface SaveQueue<T> {
  /** Met en attente la nouvelle valeur d'un élément. */
  push: (projectId: string, itemId: string, value: T, label: string) => void;
  /** Valeur pas encore écrite, s'il y en a une. */
  waiting: (projectId: string, itemId: string) => T | undefined;
  /** Toutes les valeurs d'un projet pas encore écrites : `[élément, valeur]`. */
  waitingIn: (projectId: string) => Array<[itemId: string, value: T]>;
  /** Écrit tout de suite ce qui attend ; `false` si une écriture a échoué. */
  flush: () => Promise<boolean>;
  /** Abandonne ce qui attend pour un élément. */
  forget: (projectId: string, itemId: string) => void;
}

interface Waiting<T> {
  projectId: string;
  itemId: string;
  value: T;
  /** Augmente à chaque geste : une réponse ne vaut que pour ce qu'elle a envoyé. */
  revision: number;
}

/** Oublie ce qui attend : pour un projet, ou pour tous (`null`). */
const forgetters = new Set<(projectId: string | null) => void>();

/**
 * Oublie ce qui attend pour un projet dont les données viennent d'être
 * remplacées (copie restaurée, import) : l'écrire effacerait le résultat.
 */
export function forgetProjectSaves(projectId: string): void {
  forgetters.forEach((forget) => forget(projectId));
}

// Fin de session : rien ne reste en mémoire. Ce qui attendait a été écrit
// avant (la déconnexion passe par `requestLeave`).
onSessionEnd(() => forgetters.forEach((forget) => forget(null)));

export function createSaveQueue<T>({ prefix, delay, write, failed, dropInvalid = false }: SaveQueueOptions<T>): SaveQueue<T> {
  const entries = new Map<string, Waiting<T>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const writing = new Map<string, Promise<boolean>>();
  let revision = 0;

  const keyOf = (projectId: string, itemId: string) => (itemId ? `${projectId}\u0000${itemId}` : projectId);
  const unsavedId = (key: string) => `${prefix}:${key}`;

  function stopTimer(key: string) {
    clearTimeout(timers.get(key));
    timers.delete(key);
  }

  function schedule(key: string, wait: number) {
    stopTimer(key);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        void send(key);
      }, wait),
    );
  }

  function drop(key: string) {
    stopTimer(key);
    entries.delete(key);
    useUnsavedStore.getState().unregister(unsavedId(key));
  }

  /** L'écriture a échoué : garder la valeur, sauf si elle ne pourra jamais passer. */
  function keep(key: string, error: unknown) {
    const code = error instanceof ApiError ? error.code : null;
    // L'élément n'existe plus (supprimé entre-temps) : rien à réessayer.
    const lost = code === "NOT_FOUND" || (code === "VALIDATION" && dropInvalid);

    toast({
      message: failed(error),
      tone: "error",
      key: `save:${unsavedId(key)}`,
      action: lost ? undefined : { label: i18n.t("common:actions.retry"), run: () => void send(key) },
    });

    if (lost) drop(key);
    else if (code !== "VALIDATION") schedule(key, RETRY_DELAY);
  }

  /**
   * Écrit la dernière valeur en attente d'un élément, après l'écriture en
   * cours s'il y en a une. La valeur n'est retirée que si aucun geste n'a eu
   * lieu pendant l'écriture. Renvoie `false` si l'écriture a échoué.
   */
  function send(key: string): Promise<boolean> {
    const previous = writing.get(key);

    const next = (async () => {
      if (previous) await previous;
      const entry = entries.get(key);
      if (!entry) return true;

      const sent = entry.revision;
      const unchanged = () => entries.get(key)?.revision === sent;

      try {
        await write(entry.projectId, entry.itemId, entry.value);
      } catch (error) {
        if (unchanged()) keep(key, error);
        return false;
      }

      if (unchanged()) drop(key);
      return true;
    })();

    writing.set(key, next);
    void next.finally(() => {
      if (writing.get(key) === next) writing.delete(key);
    });
    return next;
  }

  forgetters.add((projectId) => {
    for (const [key, entry] of [...entries]) {
      if (projectId === null || entry.projectId === projectId) drop(key);
    }
  });

  return {
    push: (projectId, itemId, value, label) => {
      const key = keyOf(projectId, itemId);
      entries.set(key, { projectId, itemId, value, revision: ++revision });

      const unsaved = useUnsavedStore.getState();
      if (!unsaved.entries[unsavedId(key)]) {
        unsaved.register(unsavedId(key), { label, automatic: true, save: () => send(key), discard: () => drop(key) });
      }

      if (delay > 0) schedule(key, delay);
      else void send(key);
    },

    waiting: (projectId, itemId) => entries.get(keyOf(projectId, itemId))?.value,

    waitingIn: (projectId) => [...entries.values()].filter((entry) => entry.projectId === projectId).map((entry) => [entry.itemId, entry.value]),

    flush: async () => {
      const keys = [...entries.keys()];
      keys.forEach(stopTimer);
      const results = await Promise.all(keys.map(send));
      return results.every(Boolean);
    },

    forget: (projectId, itemId) => drop(keyOf(projectId, itemId)),
  };
}

interface FieldQueueOptions<F> {
  prefix: string;
  /** Dernière fiche connue ; `undefined` si le projet a été quitté. */
  current: (projectId: string, itemId: string) => F | undefined;
  write: (projectId: string, itemId: string, fields: F) => Promise<unknown>;
}

/**
 * File d'une fiche enregistrée champ par champ (objectif, statut, logline…).
 *
 * Le moteur reçoit toujours la fiche entière : elle est complétée au moment
 * de l'écriture, à partir de la dernière version connue, et non de celle que
 * l'écran montrait au moment du geste. Deux changements enchaînés sont ainsi
 * gardés tous les deux, même faits depuis deux écrans.
 *
 * `known` est la fiche au moment du geste : elle sert si le projet est
 * quitté avant l'écriture.
 */
export function createFieldQueue<F>({ prefix, current, write }: FieldQueueOptions<F>) {
  const queue = createSaveQueue<{ known: F; changes: Partial<F> }>({
    prefix,
    delay: 0,
    // Gardée, une valeur hors limites ferait aussi refuser les autres champs.
    dropInvalid: true,
    write: (projectId, itemId, { known, changes }) => write(projectId, itemId, { ...(current(projectId, itemId) ?? known), ...changes }),
    failed: (error) => errorText(error),
  });

  return (projectId: string, itemId: string, known: F, changes: Partial<F>, label: string) =>
    queue.push(projectId, itemId, { known, changes: { ...queue.waiting(projectId, itemId)?.changes, ...changes } }, label);
}
