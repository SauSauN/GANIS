import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { UnsavedChangesDialog } from "@/components/layout/UnsavedChangesDialog";
import { useUnsavedQueue } from "@/components/layout/useUnsavedQueue";
import { isTauri } from "@/lib/api";
import { useSaveStatusStore } from "@/lib/saveStatus";
import { saveAutomatic, useUnsavedStore } from "@/lib/unsavedChanges";
import { ignoreError } from "@/lib/problemReport";

/** Ferme réellement la fenêtre, sans repasser par la question. */
function closeWindow() {
  if (isTauri()) {
    void getCurrentWindow().destroy();
  } else {
    window.close();
  }
}

/** Attente maximale des écritures en cours avant de fermer la fenêtre (ms). */
const WRITES_LIMIT = 3000;

/** Attend la fin des écritures déjà envoyées au moteur. */
function writesDone(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(done, WRITES_LIMIT);
    const unsubscribe = useSaveStatusStore.subscribe((state) => {
      if (state.pending === 0) done();
    });
    if (useSaveStatusStore.getState().pending === 0) done();
  });
}

/**
 * Avant de fermer GANIS (ou d'installer une mise à jour) : écrit sans rien demander tout ce qui
 * s'enregistre seul, saisie en cours comprise.
 */
export async function settleBeforeClosing() {
  // Certains champs s'enregistrent quand on les quitte ; Alt+F4 ne les quitte pas.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  // Laisse partir les écritures que ce geste vient de lancer.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await saveAutomatic();
  await writesDone();
}

/**
 * Garde globale : avant de quitter une page ou de fermer GANIS avec des
 * modifications non enregistrées, demande quoi en faire, pour chaque
 * élément l'un après l'autre (voir `useUnsavedQueue`). Une fois tous les
 * éléments réglés, on quitte ; « Annuler » arrête tout et on reste.
 *
 * Ce qui s'enregistre tout seul (trame, arcs, post-it, fiches) est d'abord
 * écrit sans question : elle n'est posée que si l'écriture échoue.
 *
 * - Fermeture de la fenêtre (bouton ×, Alt+F4, barre des tâches) : la
 *   demande de fermeture de Tauri est interceptée.
 * - Navigation et déconnexion : passent par `requestLeave` (voir
 *   `useGuardedNavigate`).
 * - Hors de Tauri (navigateur), l'avertissement standard du navigateur.
 *
 * Montée une seule fois, dans `App`.
 */
export function UnsavedChangesGuard() {
  const pending = useUnsavedStore((s) => s.pending);
  const requestLeave = useUnsavedStore((s) => s.requestLeave);
  const clearPending = useUnsavedStore((s) => s.clearPending);

  const queue = useUnsavedQueue();
  // Dernière version de `queue.start` : l'effet ci-dessous ne dépend que de la demande de sortie.
  const startQueue = useRef(queue.start);
  startQueue.current = queue.start;

  // --- Fermeture de la fenêtre --------------------------------------------
  useEffect(() => {
    if (!isTauri()) {
      return;
    }

    let unlisten: (() => void) | undefined;
    let cancelled = false;

    getCurrentWindow()
      .onCloseRequested(async (event) => {
        // Tauri attend la fin de cette fonction avant de fermer.
        await settleBeforeClosing();

        if (Object.keys(useUnsavedStore.getState().entries).length > 0) {
          event.preventDefault();
          requestLeave("quit", closeWindow);
        }
        // Sinon, rien à faire : la fenêtre se ferme normalement.
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(ignoreError);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [requestLeave]);

  // --- Navigateur (développement hors Tauri) ------------------------------
  useEffect(() => {
    if (isTauri()) {
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (Object.keys(useUnsavedStore.getState().entries).length > 0) {
        event.preventDefault();
      }
    };

    window.addEventListener("beforeunload", onBeforeUnload);

    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Demande de sortie : la question est posée pour chaque élément non
  // enregistré, l'un après l'autre. S'il n'y en a plus (enregistrement
  // automatique entre-temps), on quitte sans rien demander.
  useEffect(() => {
    if (!pending) {
      return;
    }

    const { proceed } = pending;
    let cancelled = false;

    void saveAutomatic().then(() => {
      if (cancelled) return;

      startQueue.current(Object.keys(useUnsavedStore.getState().entries), {
        onFinished: () => {
          clearPending();
          proceed();
        },
        onCancelled: clearPending,
      });
    });

    return () => {
      cancelled = true;
    };
    // Une seule file par demande de sortie.
  }, [pending, clearPending]);

  if (!pending) {
    return null;
  }

  return (
    <UnsavedChangesDialog
      reason={pending.kind}
      question={queue.question}
      busy={queue.busy}
      failed={queue.failed}
      onSave={queue.save}
      onDiscard={queue.discard}
      onCancel={queue.cancel}
    />
  );
}

/**
 * `navigate` qui demande d'abord quoi faire des modifications non
 * enregistrées. À utiliser pour les sorties de page (barre du haut,
 * menu du compte, boutons « Retour »).
 */
export function useGuardedNavigate() {
  const navigate = useNavigate();
  const requestLeave = useUnsavedStore((s) => s.requestLeave);

  return (to: string, options?: { replace?: boolean }) => requestLeave("leave", () => navigate(to, options));
}
