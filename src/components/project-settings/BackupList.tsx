import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DatabaseBackup, History, RotateCcw } from "lucide-react";

import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatSize } from "@/lib/documents";
import { errorText } from "@/lib/errors";
import { notifyError, notifyInfo, notifySaved } from "@/lib/notify";
import { forgetProjectSaves } from "@/lib/saveQueue";
import { saveEntries, useUnsavedStore } from "@/lib/unsavedChanges";
import { askConfirm } from "@/stores/confirmStore";
import type { BackupInfo } from "@/types";

const NOTIFY_KEY = "project-backups";

/** Une copie faite juste avant une mise à jour de la base (`…-avant-migration-v12.db`). */
const isBeforeMigration = (backup: BackupInfo) => backup.fileName.includes("-avant-migration-");

interface BackupListProps {
  projectId: string;
  /**
   * Le projet est ouvert : une copie immédiate est proposée. Sinon (tableau
   * de bord), la liste sert à restaurer, même si le projet ne s'ouvre plus.
   */
  opened: boolean;
  /** Le projet vient d'être restauré. */
  onRestored: () => void;
}

/**
 * Copies de sécurité chiffrées d'un projet, et le retour à l'une d'elles
 * (après confirmation).
 */
export function BackupList({ projectId, opened, onRestored }: BackupListProps) {
  const { t, i18n } = useTranslation(["projectSettings", "common"]);

  const [backups, setBackups] = useState<BackupInfo[] | null>(null);

  const [busy, setBusy] = useState<"backup" | string | null>(null);

  const formatDate = useCallback((iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "long", timeStyle: "short" }), [i18n.language]);

  const load = useCallback(async () => {
    try {
      setBackups(await api.listProjectBackups(projectId));
    } catch (e) {
      setBackups([]);
      notifyError(errorText(e, "projectSettings:backups.loadFailed"), NOTIFY_KEY);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleBackup() {
    setBusy("backup");

    try {
      // Les brouillons en cours entrent dans la copie.
      await saveEntries(Object.keys(useUnsavedStore.getState().entries));
      await api.createProjectBackup(projectId);
      notifySaved(t("backups.backedUp"), NOTIFY_KEY);
      await load();
    } catch (e) {
      notifyError(errorText(e, "projectSettings:backups.backupFailed"), NOTIFY_KEY);
    } finally {
      setBusy(null);
    }
  }

  async function handleRestore(backup: BackupInfo) {
    const date = formatDate(backup.createdAt);

    const confirmed = await askConfirm({
      title: t("backups.confirm.title"),
      description: t("backups.confirm.description", { date }),
      confirmLabel: t("backups.confirm.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;

    setBusy(backup.fileName);
    let previous: BackupInfo | null;

    try {
      // Les brouillons sont enregistrés : ils font partie de l'état actuel,
      // copié avant la restauration.
      await saveEntries(Object.keys(useUnsavedStore.getState().entries));
      previous = await api.restoreProjectBackup(projectId, backup.fileName);
      // Ce qui n'avait pas pu être écrit n'écrase pas la copie restaurée.
      forgetProjectSaves(projectId);
    } catch (e) {
      notifyError(errorText(e, "projectSettings:backups.restoreFailed"), NOTIFY_KEY);
      setBusy(null);
      await load();
      return;
    }

    onRestored();

    // La notification part après : refermer le projet vide les notifications.
    window.setTimeout(() => {
      if (previous) notifySaved(t("backups.restored", { date }), NOTIFY_KEY);
      else notifyInfo(`${t("backups.restored", { date })}\n${t("backups.setAside")}`, NOTIFY_KEY);
    }, 300);
  }

  return (
    <div className="space-y-4">
      {opened && (
        <div className="flex justify-end">
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void handleBackup()}>
            <DatabaseBackup className="mr-2 h-4 w-4" />
            {busy === "backup" ? t("backups.backingUp") : t("backups.backupNow")}
          </Button>
        </div>
      )}

      {backups === null ? (
        <div className="flex justify-center py-6">
          <LoadingDots />
        </div>
      ) : backups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
          <History className="h-6 w-6" aria-hidden />
          <p>{t("backups.empty")}</p>
          <p className="text-xs">{opened ? t("backups.emptyHint") : t("backups.emptyClosedHint")}</p>
        </div>
      ) : (
        <ul className="divide-y rounded-md border" aria-label={t("backups.title")}>
          {backups.map((backup) => (
            <li key={backup.fileName} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{formatDate(backup.createdAt)}</p>
                <p className="text-xs text-muted-foreground">
                  {formatSize(backup.size, i18n.language)}
                  {isBeforeMigration(backup) && ` · ${t("backups.beforeMigration")}`}
                </p>
              </div>

              <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void handleRestore(backup)}>
                <RotateCcw className="mr-2 h-4 w-4" />
                {busy === backup.fileName ? t("backups.restoring") : t("backups.restore")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
