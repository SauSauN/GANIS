import { useContext, useEffect, useRef } from "react";
import { create } from "zustand";
import { UnsavedTabContext } from "@/lib/unsavedChanges";

/*
 * Zoom des onglets, affiché dans la barre d'état (en bas, à côté de « Prêt »).
 *
 * Un écran qui se zoome (plateau des trames, relations, arbre généalogique)
 * déclare son zoom avec `useStatusZoom` ; la barre d'état
 * montre celui de l'onglet actif. Tous les onglets restent montés : chacun
 * est rangé sous l'identifiant de son onglet, et seul celui de l'onglet
 * affiché apparaît en bas.
 */

export interface ZoomControl {
  /** Facteur de zoom actuel (1 = 100 %). */
  value: number;
  min: number;
  max: number;
  /** Texte affiché (« 120 % »…). */
  label: string;
  /** Aller à un facteur précis (glissière). */
  set: (value: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  /** Retour à la vue d'ensemble (clic sur le texte). */
  reset: () => void;
  /** Bulle d'aide du retour à la vue d'ensemble (« Tout voir (0) »). */
  resetTitle: string;
}

interface ZoomState {
  /** Onglet affiché (tenu à jour par l'espace de travail). */
  activeTab: string | null;
  controls: Record<string, { owner: symbol; control: ZoomControl }>;
  setActiveTab: (tabId: string | null) => void;
}

export const useZoomStore = create<ZoomState>((set) => ({
  activeTab: null,
  controls: {},
  setActiveTab: (activeTab) => set({ activeTab }),
}));

/** Zoom de l'onglet affiché, ou `null` s'il ne se zoome pas. */
export function useActiveZoom(): ZoomControl | null {
  return useZoomStore((s) => (s.activeTab ? (s.controls[s.activeTab]?.control ?? null) : null));
}

/**
 * Déclare le zoom de l'écran pour la barre d'état (`null` : pas de zoom pour
 * l'instant). Les fonctions sont relues à chaque rendu : pas besoin de les
 * mémoriser. Le zoom disparaît de la barre quand l'écran se ferme.
 */
export function useStatusZoom(control: ZoomControl | null) {
  const tab = useContext(UnsavedTabContext);
  const tabId = tab?.id ?? null;
  const owner = useRef(Symbol("zoom")).current;
  const latest = useRef(control);
  latest.current = control;

  const present = control !== null;
  const value = control?.value ?? 0;
  const min = control?.min ?? 0;
  const max = control?.max ?? 0;
  const label = control?.label ?? "";
  const resetTitle = control?.resetTitle ?? "";

  useEffect(() => {
    if (!tabId) return;
    if (!present) {
      useZoomStore.setState((s) => {
        if (s.controls[tabId]?.owner !== owner) return s;
        const controls = { ...s.controls };
        delete controls[tabId];
        return { controls };
      });
      return;
    }
    // Les actions passent par `latest` : toujours celles du dernier rendu.
    const stable: ZoomControl = {
      value,
      min,
      max,
      label,
      resetTitle,
      set: (v) => latest.current?.set(v),
      zoomIn: () => latest.current?.zoomIn(),
      zoomOut: () => latest.current?.zoomOut(),
      reset: () => latest.current?.reset(),
    };
    useZoomStore.setState((s) => ({ controls: { ...s.controls, [tabId]: { owner, control: stable } } }));
  }, [tabId, owner, present, value, min, max, label, resetTitle]);

  // L'écran se ferme : son zoom quitte la barre (sauf si un autre écran du même onglet l'a repris).
  useEffect(
    () => () => {
      if (!tabId) return;
      useZoomStore.setState((s) => {
        if (s.controls[tabId]?.owner !== owner) return s;
        const controls = { ...s.controls };
        delete controls[tabId];
        return { controls };
      });
    },
    [tabId, owner],
  );
}
