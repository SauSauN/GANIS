import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DatabaseZap, History, RotateCcw } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { askConfirm } from "@/stores/confirmStore";
import type { BackupInfo, DataLossKind } from "@/types";

/**
 * Base de l'application (`app.db`) disparue ou abîmée au démarrage.
 *
 * Elle contient les comptes et les clés de tous les projets. GANIS ne crée
 * rien à sa place : il propose ses copies de sécurité, puis redémarre.
 */
export function DataLost({ kind }: { kind: DataLossKind }) {
  const { t, i18n } = useTranslation("recovery");
  const [copies, setCopies] = useState<BackupInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAppBackups()
      .then(setCopies)
      .catch((cause) => {
        setCopies([]);
        setError(errorText(cause));
      });
  }, []);

  /** En cas de succès, l'application redémarre d'elle-même. */
  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorText(cause, "recovery:dataLost.failed"));
      setBusy(null);
    }
  }

  async function startOver() {
    const confirmed = await askConfirm({
      title: t("dataLost.confirm.title"),
      description: t("dataLost.confirm.description"),
      confirmLabel: t("dataLost.confirm.confirm"),
      tone: "danger",
    });
    if (confirmed) await run("start-over", api.startOverWithoutAppDb);
  }

  const formatDate = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "long", timeStyle: "short" });

  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-6 py-10">
      <div className="flex w-full max-w-lg flex-col gap-5 rounded-xl border bg-card p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <DatabaseZap className="size-6 shrink-0 text-destructive" aria-hidden />
          <h1 className="text-lg font-semibold">{t("dataLost.title")}</h1>
        </div>

        <p className="text-sm">{t(`dataLost.reason.${kind}`)}</p>
        <p className="text-sm text-muted-foreground">{t("dataLost.explanation")}</p>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {copies === null ? (
          <div className="flex justify-center py-6">
            <LoadingDots />
          </div>
        ) : copies.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
            <History className="h-6 w-6" aria-hidden />
            <p>{t("dataLost.empty")}</p>
            <p className="text-xs">{t("dataLost.emptyHint")}</p>
          </div>
        ) : (
          <>
            <p className="text-sm">{t("dataLost.choose")}</p>
            <ul className="max-h-64 divide-y overflow-y-auto rounded-md border" aria-label={t("dataLost.list")}>
              {copies.map((copy) => (
                <li key={copy.fileName} className="flex items-center gap-3 px-4 py-2">
                  <p className="min-w-0 flex-1 text-sm font-medium">{formatDate(copy.createdAt)}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void run(copy.fileName, () => api.restoreAppBackup(copy.fileName))}
                  >
                    <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
                    {busy === copy.fileName ? t("dataLost.restoring") : t("dataLost.restore")}
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t("dataLost.note")}</p>
          </>
        )}

        <Button type="button" variant="ghost" className="self-start text-muted-foreground" disabled={busy !== null} onClick={() => void startOver()}>
          {t("dataLost.startOver")}
        </Button>
      </div>
    </main>
  );
}
