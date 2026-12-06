import { call } from "./client";
import type { PackageDraft, PackageFile } from "@/lib/ganixpkg";

/** Paquets `.ganixpkg` (modèles et réglages réutilisables d'un projet). */
export const ganixpkgApi = {
  /**
   * Écrit un paquet avec les éléments choisis, dans un fichier choisi par
   * l'utilisateur (fenêtre ouverte par Rust). Retourne le chemin écrit, ou
   * `null` si l'utilisateur a annulé.
   */
  exportPackage: (draft: PackageDraft, dialogTitle: string) => call<string | null>("export_package", { draft, dialogTitle }),

  /** Fait choisir un `.ganixpkg` et le contrôle (rien n'est appliqué). `null` : annulé. */
  openPackage: (dialogTitle: string) => call<PackageFile | null>("open_package", { dialogTitle }),

  /** `.ganixpkg` ouvert depuis Windows (double-clic), contrôlé ; `null` s'il n'y en a pas. */
  takeOpenedPackage: () => call<PackageFile | null>("take_opened_package"),

  /** Un paquet ouvert depuis Windows attend-il un projet ? (Il n'est pas retiré.) */
  hasOpenedPackage: () => call<boolean>("has_opened_package"),
};
