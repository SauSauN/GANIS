import { call } from "./client";

/** Réglages du moteur de cohérence (voir `commands/coherence.rs` et `lib/coherence/settings.ts`). */
export const coherenceApi = {
  /** Document JSON des réglages (vide : aucun réglage encore). */
  getCoherenceSettings: (projectId: string) => call<{ data: string; updatedAt: string }>("get_coherence_settings", { projectId }),

  /** Enregistre les réglages entiers ; renvoie l'heure d'enregistrement. */
  saveCoherenceSettings: (projectId: string, data: string) => call<string>("save_coherence_settings", { projectId, data }),
};
