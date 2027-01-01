import { create } from "zustand";
import { api, isTauri } from "@/lib/api";
import { errorText } from "@/lib/errors";
import type { DataLossKind, DeviceLockIssue } from "@/types";

/*
 * État de la configuration initiale (§37.9).
 *
 * Au démarrage, l'application demande à Rust s'il existe au moins un
 * compte. S'il n'en existe aucun, l'assistant de configuration (page
 * /setup) est imposé pour créer le premier compte.
 *
 * Ce store ne sert qu'à l'affichage : la création du premier
 * compte est de toute façon protégée côté Rust.
 */

interface SetupState {
  /**
   * `true` : aucun compte, l'assistant doit être affiché.
   * `false` : configuration faite.
   * `null` : vérification pas encore effectuée.
   */
  needsSetup: boolean | null;
  error: string | null;

  /**
   * Données verrouillées : la clé d'appareil qui chiffre la base de
   * l'application est absente ou illisible (`missing`, `unreadable`,
   * `wrongKey`). Seule la clé de secours permet de continuer.
   */
  deviceLock: DeviceLockIssue | null;

  /**
   * Base des comptes et des clés disparue ou abîmée : une copie de sécurité
   * est proposée avant toute autre page.
   */
  dataLoss: DataLossKind | null;

  /** Interroge Rust pour savoir si un compte existe. */
  check: () => Promise<void>;

  /** À appeler une fois le premier compte créé. */
  markDone: () => void;
}

export const useSetupStore = create<SetupState>((set) => ({
  needsSetup: null,
  error: null,
  deviceLock: null,
  dataLoss: null,

  check: async () => {
    // Hors de Tauri (simple navigateur, mode démo), il n'y a pas de
    // base de données : l'assistant n'a pas de sens.
    if (!isTauri()) {
      set({ needsSetup: false, error: null });
      return;
    }

    try {
      const device = await api.deviceStatus();
      if (device.locked) {
        set({ deviceLock: device.issue ?? "missing", needsSetup: null, error: null });
        return;
      }

      if (device.loss) {
        set({ dataLoss: device.loss, needsSetup: null, error: null });
        return;
      }

      const anyUser = await api.hasAnyUser();

      set({ needsSetup: !anyUser, error: null });
    } catch (e) {
      set({
        needsSetup: null,
        error: errorText(e, "errors:load.setup"),
      });
    }
  },

  markDone: () => {
    set({ needsSetup: false, error: null });
  },
}));
