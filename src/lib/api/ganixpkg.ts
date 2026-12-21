import { call } from "./client";
import type { PackageDraft } from "@/lib/ganixpkg";
import type { DataExportReport, DataImportReport, DataPackageDraft, OpenedFile, SheetCatalog, SheetRef } from "@/lib/ganixpkgData";

/** Paquets `.ganixpkg` : modèles et réglages d'un projet, ou fiches choisies. */
export const ganixpkgApi = {
  /**
   * Écrit un paquet avec les éléments choisis, dans un fichier choisi par
   * l'utilisateur (fenêtre ouverte par Rust). Retourne le chemin écrit, ou
   * `null` si l'utilisateur a annulé.
   */
  exportPackage: (draft: PackageDraft, dialogTitle: string) => call<string | null>("export_package", { draft, dialogTitle }),

  /** Fiches du projet à mettre dans un paquet de données, et leurs liens. */
  listPackageSheets: (projectId: string) => call<SheetCatalog>("list_package_sheets", { projectId }),

  /** Écrit un paquet avec les fiches choisies. `null` : annulé. */
  exportSheets: (projectId: string, draft: DataPackageDraft, dialogTitle: string) =>
    call<{ path: string; report: DataExportReport } | null>("export_sheets", { projectId, draft, dialogTitle }),

  /** Ajoute au projet les fiches choisies du paquet ouvert (tout, ou rien). */
  importSheets: (projectId: string, token: string, sheets: SheetRef[]) => call<DataImportReport>("import_sheets", { projectId, token, sheets }),

  /** Fait choisir un `.ganixpkg` et le contrôle (rien n'est appliqué). `null` : annulé. */
  openPackage: (dialogTitle: string) => call<OpenedFile | null>("open_package", { dialogTitle }),

  /** `.ganixpkg` ouvert depuis Windows (double-clic), contrôlé ; `null` s'il n'y en a pas. */
  takeOpenedPackage: () => call<OpenedFile | null>("take_opened_package"),

  /** Un paquet ouvert depuis Windows attend-il un projet ? (Il n'est pas retiré.) */
  hasOpenedPackage: () => call<boolean>("has_opened_package"),
};
