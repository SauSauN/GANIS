import { create } from "zustand";
import { getNotificationSettings, type NotificationLayout } from "@/lib/preferences";

/*
 * Messages temporaires en bas de l'écran (« Personnage supprimé — Annuler »).
 *
 * Un message reste affiché quelques secondes (plus longtemps s'il propose
 * une action ou signale une erreur), et pas de disparition tant que la
 * souris est dessus ou que le clavier est sur l'un de ses boutons (voir
 * `Toaster`).
 *
 * Tous les retours d'enregistrement (« Note enregistrée », « Échec de
 * l'enregistrement »…) passent par ici plutôt que par un texte dans
 * l'écran : l'interface ne bouge plus à chaque message. `key` regroupe
 * les messages d'une même source : un nouvel enregistrement remplace le
 * message précédent au lieu de s'empiler. Une erreur qui dit la même chose
 * qu'une erreur déjà affichée la remplace aussi, d'où qu'elle vienne.
 */

export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface Toast {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
  action?: ToastAction;
  /** Seconde action, plus discrète (ex. « Ouvrir le manuscrit »). */
  secondary?: ToastAction;
  /**
   * Chemin d'un fichier exporté : un petit bouton dossier ouvre
   * l'explorateur de fichiers sur son dossier.
   */
  reveal?: string;
  /** Durée d'affichage (ms). */
  duration: number;
  /** Source du message : un nouveau message de même clé remplace l'ancien. */
  key?: string;
  /** Actions des erreurs réunies en un seul message, par source. */
  merged?: Record<string, ToastAction>;
}

interface ToastState {
  toasts: Toast[];
  show: (toast: Omit<Toast, "id" | "duration" | "tone"> & Partial<Pick<Toast, "duration" | "tone">>) => number;
  dismiss: (id: number) => void;
  clear: () => void;
}

let nextId = 0;

/** Messages à la fois : au-delà, le plus ancien laisse sa place. Une pile prend moins de place. */
const MAX_TOASTS: Record<NotificationLayout, number> = { list: 3, stack: 6 };

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  show: (toast) => {
    const id = ++nextId;
    const full: Toast = {
      tone: "info",
      duration: toast.action || toast.tone === "error" ? 8000 : 4000,
      ...toast,
      id,
    };
    const current = get().toasts;
    const sameSource = full.key ? current.findIndex((item) => item.key === full.key) : -1;
    const sameError = full.tone === "error" ? current.findIndex((item) => item.tone === "error" && item.message === full.message) : -1;

    if (sameError >= 0) {
      // Même échec : un seul message, à la place du premier.
      const next = [...current];
      next[sameError] = mergeErrors(current[sameError], full);
      set({ toasts: next.filter((_, index) => index === sameError || index !== sameSource) });
    } else if (sameSource >= 0) {
      // Même source : remplacé sur place (pas de pile, pas de saut).
      const next = [...current];
      next[sameSource] = full;
      set({ toasts: next });
    } else {
      set({ toasts: [...current, full].slice(-MAX_TOASTS[getNotificationSettings().layout]) });
    }
    return id;
  },

  dismiss: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),

  clear: () => set({ toasts: [] }),
}));

/**
 * Réunit deux erreurs au même texte : le bouton (« Réessayer ») relance
 * alors toutes les actions, une seule fois par source.
 */
function mergeErrors(previous: Toast, next: Toast): Toast {
  const own = ({ merged, action, key, id }: Toast) => merged ?? (action ? { [key ?? String(id)]: action } : {});
  const merged = { ...own(previous), ...own(next) };
  const actions = Object.values(merged);
  if (actions.length < 2) return { ...next, action: actions[0] };
  return {
    ...next,
    merged,
    action: {
      label: (next.action ?? actions[0]).label,
      run: async () => void (await Promise.all(actions.map((action) => action.run()))),
    },
  };
}

/** Raccourci pour afficher un message. */
export const toast = (input: Parameters<ToastState["show"]>[0]) => useToastStore.getState().show(input);
