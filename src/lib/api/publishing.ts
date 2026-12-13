import { call } from "./client";

/** Réglages de publication du projet (voir `commands/publishing.rs` et `lib/publishing.ts`). */
export const publishingApi = {
  /** Document JSON des réglages (vide : réglages par défaut). */
  getPublishingSettings: (projectId: string) => call<{ data: string; updatedAt: string }>("get_publishing_settings", { projectId }),

  /** Enregistre les réglages entiers ; renvoie l'heure d'enregistrement. */
  savePublishingSettings: (projectId: string, data: string) => call<string>("save_publishing_settings", { projectId, data }),
};
