import { create } from "zustand";
import type { Project } from "@/types";

/*
 * Question posée avant chaque export `.ganix` : protéger ou non le fichier
 * par un mot de passe. La fenêtre est affichée par `GanixExportDialog`
 * (montée une fois dans `App`), comme celle de `confirmStore`.
 */

type ExportedProject = Pick<Project, "name" | "visibility">;

export interface GanixExportChoice {
  /** `null` : fichier non protégé, lisible par toute personne qui l'obtient. */
  password: string | null;
}

interface GanixExportState {
  pending: { project: ExportedProject; resolve: (choice: GanixExportChoice | null) => void } | null;
  answer: (choice: GanixExportChoice | null) => void;
}

export const useGanixExportStore = create<GanixExportState>((set, get) => ({
  pending: null,
  answer: (choice) => {
    const { pending } = get();
    set({ pending: null });
    pending?.resolve(choice);
  },
}));

/** Choix de l'utilisateur, ou `null` s'il annule l'export. */
export function askGanixExport(project: ExportedProject): Promise<GanixExportChoice | null> {
  return new Promise((resolve) => {
    useGanixExportStore.getState().pending?.resolve(null);
    useGanixExportStore.setState({ pending: { project, resolve } });
  });
}
