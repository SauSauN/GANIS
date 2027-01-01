import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api } from "@/lib/api";
import { useUnsavedStore } from "@/lib/unsavedChanges";

/**
 * Mise à jour intégrée (voir `update_service.rs`) : l'utilisateur confirme,
 * GANIS copie les projets, télécharge, contrôle puis installe. Tant que
 * rien n'est installé, un échec laisse GANIS et les projets inchangés.
 */

const PROGRESS_EVENT = "ganis://update-progress";

export type UpdatePhase = "idle" | "confirm" | "saving" | "backup" | "download" | "install" | "failed";

/** Avancement envoyé par le moteur. */
type Progress = { step: "backup" } | { step: "download"; percent: number | null } | { step: "install" };

interface UpdateState {
  phase: UpdatePhase;
  /** Version proposée et sa page, pour la télécharger à la main au besoin. */
  version: string;
  url: string;
  percent: number | null;
  error: string | null;

  /** Ouvre la fenêtre qui explique ce qui va se passer. */
  propose: (version: string, url: string) => void;
  close: () => void;
  /** `settle` écrit ce qui est en cours de saisie, comme avant de fermer GANIS. */
  start: (settle: () => Promise<void>) => Promise<void>;
  cancel: () => void;
}

export const useUpdateStore = create<UpdateState>((set, get) => {
  async function run() {
    set({ phase: "backup", percent: null, error: null });
    let stop: (() => void) | undefined;
    try {
      stop = await listen<Progress>(PROGRESS_EVENT, ({ payload }) =>
        set({ phase: payload.step, percent: payload.step === "download" ? payload.percent : null }),
      );
      // Réussite : GANIS se ferme, il n'y a pas de réponse. `false` : annulé.
      await api.installUpdate();
      set({ phase: "idle" });
    } catch (e) {
      set({ phase: "failed", error: e instanceof Error ? e.message : String(e) });
    } finally {
      stop?.();
    }
  }

  return {
    phase: "idle",
    version: "",
    url: "",
    percent: null,
    error: null,

    propose: (version, url) => set({ phase: "confirm", version, url, percent: null, error: null }),
    close: () => set({ phase: "idle" }),

    start: async (settle) => {
      if (get().phase !== "confirm") return;
      set({ phase: "saving" });
      await settle();
      // Fenêtre masquée : ce qui n'a pas pu s'enregistrer fait l'objet
      // d'une question ; « Annuler » laisse GANIS comme il est.
      set({ phase: "idle" });
      useUnsavedStore.getState().requestLeave("quit", () => void run());
    },

    cancel: () => void api.cancelUpdate().catch(() => {}),
  };
});
