import { call } from "./client";
import type { BackupInfo, BackupSettings } from "@/types";

/** Copies de sécurité chiffrées d'un projet (voir `backup_service.rs`). */
export const backupsApi = {
  /** Copies du projet, de la plus récente à la plus ancienne. */
  listProjectBackups: (projectId: string) => call<BackupInfo[]>("list_project_backups", { projectId }),

  /** Fait une copie tout de suite (vérifiée avant d'être gardée). */
  createProjectBackup: (projectId: string) => call<BackupInfo>("create_project_backup", { projectId }),

  /**
   * Remet le projet dans l'état d'une copie. L'état actuel est d'abord
   * copié : on peut y revenir depuis la même liste. `null` : il était
   * illisible, sa base a été mise de côté sans être effacée.
   */
  restoreProjectBackup: (projectId: string, fileName: string) => call<BackupInfo | null>("restore_project_backup", { projectId, fileName }),

  /** Fréquence des copies automatiques et nombre gardé (pour cet ordinateur). */
  getBackupSettings: () => call<BackupSettings>("get_backup_settings"),

  setBackupSettings: (settings: BackupSettings) => call<BackupSettings>("set_backup_settings", { settings }),
};
