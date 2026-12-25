import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { FilePasswordFields, useFilePassword } from "@/components/common/FilePasswordFields";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cardClass, cardHeaderClass } from "@/components/settings/styles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, isTauri } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError, notifyInfo } from "@/lib/notify";
import { useAuthStore } from "@/stores/authStore";
import type { ExternalBackupStatus } from "@/types";

const KEY = "external-backup";

/**
 * Copies des projets dans un dossier externe, protégées par un mot de passe
 * (voir `external_backup_service.rs`). Réglage propre au compte connecté.
 */
export function ExternalBackupCard() {
  const { t, i18n } = useTranslation("settings");
  const userId = useAuthStore((state) => state.user?.id);

  const [status, setStatus] = useState<ExternalBackupStatus | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [copying, setCopying] = useState(false);
  /** Dossier tout juste choisi : il reste à donner un mot de passe. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.getExternalBackup());
      setLoaded(true);
    } catch (e) {
      notifyError(errorText(e), KEY);
    }
  }, []);

  useEffect(() => {
    if (isTauri() && userId) void refresh();
  }, [refresh, userId]);

  async function pick() {
    try {
      const folder = await api.pickExternalBackupFolder(t("saving.external.dialogTitle"));
      if (folder) setChosen(folder);
    } catch (e) {
      notifyError(errorText(e), KEY);
    }
  }

  async function copyNow() {
    setCopying(true);
    try {
      const { copied, unchanged, failed } = await api.runExternalBackup();
      if (failed.length > 0) notifyError(t("saving.external.someFailed", { names: failed.join(", ") }), KEY);
      else if (copied > 0) notifyInfo(t("saving.external.copied", { count: copied }), KEY);
      else notifyInfo(t(unchanged > 0 ? "saving.external.upToDate" : "saving.external.nothing"), KEY);
    } catch (e) {
      notifyError(errorText(e), KEY);
    } finally {
      setCopying(false);
      await refresh();
    }
  }

  async function enable(password: string) {
    await api.enableExternalBackup(password);
    setChosen(null);
    await refresh();
    void copyNow();
  }

  const lastCopy = status?.lastCopyAt
    ? t("saving.external.lastCopy", {
        date: format(new Date(status.lastCopyAt), "d MMM yyyy, HH:mm", { locale: i18n.resolvedLanguage === "en" ? enUS : fr }),
      })
    : t("saving.external.noCopy");

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("saving.external.description")}>{t("saving.external.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="space-y-4 px-6 py-6">
        {!userId ? (
          <p className="text-sm text-muted-foreground">{t("saving.external.signIn")}</p>
        ) : status ? (
          <>
            <div className="space-y-1 text-sm">
              <p className="font-medium break-all">{status.folder}</p>
              <p className="text-muted-foreground">
                {lastCopy} {t("saving.external.keep", { count: status.keep })}
              </p>
              {!status.available && (
                <p role="status" className="text-warning">
                  {t("saving.external.unavailable")}
                </p>
              )}
              {status.available && status.pending && !copying && (
                <p role="status" className="text-warning">
                  {t("saving.external.pending")}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={copying || !status.available} onClick={() => void copyNow()}>
                {copying ? t("saving.external.copying") : t("saving.external.copyNow")}
              </Button>
              <Button variant="outline" disabled={copying} onClick={() => void pick()}>
                {t("saving.external.change")}
              </Button>
              <Button variant="ghost" disabled={copying} onClick={() => setStopping(true)}>
                {t("saving.external.stop")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("saving.external.off")}</p>
            <Button variant="outline" disabled={!loaded} onClick={() => void pick()}>
              {t("saving.external.choose")}
            </Button>
          </>
        )}
      </CardContent>

      {chosen !== null && <PasswordDialog folder={chosen} onCancel={() => setChosen(null)} onEnable={enable} />}

      <ConfirmDialog
        open={stopping}
        title={t("saving.external.stopTitle")}
        description={t("saving.external.stopDescription")}
        confirmLabel={t("saving.external.stop")}
        onCancel={() => setStopping(false)}
        onConfirm={async () => {
          await api.disableExternalBackup();
          setStopping(false);
          await refresh();
        }}
      />
    </Card>
  );
}

interface PasswordDialogProps {
  folder: string;
  onCancel: () => void;
  onEnable: (password: string) => Promise<void>;
}

function PasswordDialog({ folder, onCancel, onEnable }: PasswordDialogProps) {
  const { t } = useTranslation(["settings", "common"]);
  const password = useFilePassword();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = password.submit();
    if (chosen === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onEnable(chosen);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <form onSubmit={(event) => void submit(event)}>
        <DialogHeader>
          <DialogTitle>{t("saving.external.passwordTitle")}</DialogTitle>
          <DialogDescription className="break-words">{t("saving.external.passwordDescription", { folder })}</DialogDescription>
        </DialogHeader>

        <div className="mt-4">
          <FilePasswordFields value={password} disabled={busy} />
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("saving.external.enabling") : t("saving.external.enable")}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
