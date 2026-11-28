import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import { EMPTY_SETTINGS, type CoherenceSettings } from "@/lib/coherence/engine";
import { normalizeCoherenceSettings } from "@/lib/coherence/settings";
import { errorText } from "@/lib/errors";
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
  load: (projectId: string) => Promise<void>;
  change: (projectId: string, fn: (settings: CoherenceSettings) => CoherenceSettings) => void;
}

let requestId = 0;

export const useCoherenceStore = create<CoherenceState>((set, get) => ({
  projectId: null,
  settings: EMPTY_SETTINGS,
  loaded: false,
  loading: false,

  load: async (projectId) => {
    const state = get();
    if (state.projectId === projectId && (state.loaded || state.loading)) return;
    const id = ++requestId;
    set({ projectId, settings: EMPTY_SETTINGS, loaded: false, loading: true });
    try {
      const row = await api.getCoherenceSettings(projectId);
      if (id !== requestId) return;
      set({ settings: normalizeCoherenceSettings(row.data), loaded: true, loading: false });
    } catch {
      if (id !== requestId) return;
      // Sans réglages lisibles : tout est signalé, rien n'est perdu.
      set({ loaded: true, loading: false });
    }
  },

  change: (projectId, fn) => {
    const state = get();
    if (state.projectId !== projectId) return;
    const previous = state.settings;
    const next = fn(previous);
    if (next === previous) return;
    set({ settings: next });
    api.saveCoherenceSettings(projectId, JSON.stringify(next)).catch((error) => {
      if (get().projectId === projectId && get().settings === next) set({ settings: previous });
      toast({ message: errorText(error, "coherence:saveFailed"), tone: "error" });
    });
  },
}));

onSessionEnd(() => {
  useCoherenceStore.setState(useCoherenceStore.getInitialState(), true);
});

/** Réglages du projet, chargés au premier besoin. */
export function useCoherenceSettings(projectId: string) {
  const settings = useCoherenceStore((s) => (s.projectId === projectId ? s.settings : EMPTY_SETTINGS));
  const loaded = useCoherenceStore((s) => s.projectId === projectId && s.loaded);
  const load = useCoherenceStore((s) => s.load);
  const change = useCoherenceStore((s) => s.change);

  useEffect(() => {
    void load(projectId);
  }, [load, projectId]);

  return { settings, loaded, change: (fn: (settings: CoherenceSettings) => CoherenceSettings) => change(projectId, fn) };
}
