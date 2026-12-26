import { useTranslation } from "react-i18next";
import { settleBeforeClosing } from "@/components/layout/UnsavedChangesGuard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notifyError } from "@/lib/notify";
import { openReleasePage } from "@/lib/updates";
import { cn } from "@/lib/utils";
import { useUpdateStore } from "@/stores/updateStore";

/**
 * Installation d'une mise à jour : confirmation, avancement, échec. Pendant
 * l'installation, la fenêtre reste ouverte : rien ne peut être modifié après
 * la copie de sécurité.
 */
export function UpdateDialog() {
  const { t } = useTranslation(["help", "common"]);
  const { phase, version, url, percent, error, close, start, cancel } = useUpdateStore();

  if (phase === "idle") return null;

  const waiting = phase === "confirm" || phase === "failed";
  const step = phase === "download" && percent !== null ? t("about.updates.install.downloadPercent", { percent }) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && waiting && close()} role={phase === "failed" ? "alertdialog" : "dialog"}>
      <DialogHeader>
        <DialogTitle>{t(phase === "failed" ? "about.updates.install.failedTitle" : "about.updates.install.title", { version })}</DialogTitle>
        <DialogDescription>{t(phase === "failed" ? "about.updates.install.failedText" : "about.updates.install.text")}</DialogDescription>
      </DialogHeader>

      {phase === "failed" && (
        <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {!waiting && (
        <div className="mt-4 space-y-2">
          <p role="status" className="text-sm">
            {step ?? t(`about.updates.install.${phase}`)}
          </p>
          <div
            role="progressbar"
            aria-label={t("about.updates.install.progress")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn("h-full rounded-full bg-primary transition-[width]", percent === null && "w-1/3 animate-pulse motion-reduce:animate-none")}
              style={percent === null ? undefined : { width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      <DialogFooter className="mt-6 gap-2">
        {phase === "confirm" && (
          <>
            <Button variant="outline" onClick={close}>
              {t("about.updates.install.later")}
            </Button>
            <Button onClick={() => void start(settleBeforeClosing)}>{t("about.updates.install.confirm")}</Button>
          </>
        )}
        {phase === "download" && (
          <Button variant="outline" onClick={cancel}>
            {t("common:actions.cancel")}
          </Button>
        )}
        {phase === "failed" && (
          <>
            <Button variant="outline" onClick={() => void openReleasePage(url).catch(() => notifyError(t("about.updates.openFailed")))}>
              {t("about.updates.install.manual")}
            </Button>
            <Button onClick={close}>{t("common:actions.close")}</Button>
          </>
        )}
      </DialogFooter>
    </Dialog>
  );
}
