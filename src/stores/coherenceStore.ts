import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import { EMPTY_SETTINGS, type CoherenceSettings } from "@/lib/coherence/engine";
import { normalizeCoherenceSettings } from "@/lib/coherence/settings";
import { errorText } from "@/lib/errors";
import i18n from "@/i18n";
import { readStoredDocument } from "@/lib/storedDocument";
import { onSessionEnd } from "@/lib/sessionCache";
import { toast } from "@/stores/toastStore";

/*
 * Réglages du moteur de cohérence pour le projet ouvert : signalements
 * ignorés, règles désactivées (voir `lib/coherence/settings.ts`). Chaque
 * changement est enregistré tout de suite : ce sont des clics, pas des
 * frappes.
 */

interface CoherenceState {
  projectId: string | null;
  settings: CoherenceSettings;
  loaded: boolean;
  loading: boolean;
  /** Réglages pas lus ou abîmés : rien ne s'enregistre par-dessus. */
  error: string | null;
  load: (projectId: string) => Promise<void>;
  change: (projectId: string, fn: (settings: CoherenceSettings) => CoherenceSettings) => void;
}

let requestId = 0;

/** Une écriture à la fois : la dernière demandée est la dernière écrite. */
let writing: Promise<unknown> = Promise.resolve();
/** Derniers réglages vraiment sur le disque : on y revient si l'écriture échoue. */
let stored: CoherenceSettings = EMPTY_SETTINGS;

export const useCoherenceStore = create<CoherenceState>((set, get) => ({
  projectId: null,
  settings: EMPTY_SETTINGS,
  loaded: false,
  loading: false,
  error: null,

  load: async (projectId) => {
    const state = get();
    if (state.projectId === projectId && ((state.loaded && !state.error) || state.loading)) return;
    const id = ++requestId;
    set({ projectId, settings: EMPTY_SETTINGS, loaded: false, loading: true, error: null });
    try {
      await writing;
      const row = await api.getCoherenceSettings(projectId);
      if (id !== requestId) return;
      const data = readStoredDocument(row.data);
      if (data) {
        stored = normalizeCoherenceSettings(data);
        set({ settings: stored, loaded: true, loading: false });
      } else set({ loaded: true, loading: false, error: `${i18n.t("errors:stored.unreadable")} ${i18n.t("errors:hints.stored.unreadable")}` });
    } catch (error) {
      if (id !== requestId) return;
      // L'analyse marche sans eux (tout est signalé), mais les enregistrer
      // effacerait les repères et les règles déjà saisis. Rouvrir l'écran relit.
      set({ loaded: true, loading: false, error: errorText(error, "errors:load.coherence") });
    }
  },

  change: (projectId, fn) => {
    const state = get();
    if (state.projectId !== projectId) return;
    const previous = state.settings;
    const next = fn(previous);
    if (next === previous) return;
    if (!state.loaded || state.error) {
      toast({ message: state.error ?? i18n.t("coherence:saveFailed"), tone: "error", key: "coherence:unread" });
      return;
    }
    set({ settings: next });
    writing = writing.then(async () => {
      try {
        await api.saveCoherenceSettings(projectId, JSON.stringify(next));
        if (get().projectId === projectId) stored = next;
      } catch (error) {
        if (get().projectId === projectId && get().settings === next) set({ settings: stored });
        toast({ message: errorText(error, "coherence:saveFailed"), tone: "error" });
      }
    });
  },
}));

onSessionEnd(() => {
  requestId++;
  useCoherenceStore.setState(useCoherenceStore.getInitialState(), true);
});

/** Réglages du projet, chargés au premier besoin. */
export function useCoherenceSettings(projectId: string) {
  const settings = useCoherenceStore((s) => (s.projectId === projectId ? s.settings : EMPTY_SETTINGS));
  const loaded = useCoherenceStore((s) => s.projectId === projectId && s.loaded);
  const error = useCoherenceStore((s) => (s.projectId === projectId ? s.error : null));
  const load = useCoherenceStore((s) => s.load);
  const change = useCoherenceStore((s) => s.change);

  useEffect(() => {
    void load(projectId);
  }, [load, projectId]);

  return { settings, loaded, error, change: (fn: (settings: CoherenceSettings) => CoherenceSettings) => change(projectId, fn) };
}
