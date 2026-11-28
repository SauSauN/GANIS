import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, CircleAlert, CircleDot, HardDrive, Info, Save, WifiOff, X } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { resolveSaveState, useSaveStatusStore } from "@/lib/saveStatus";
import { saveEntries, useUnsavedStore } from "@/lib/unsavedChanges";
import { cn } from "@/lib/utils";
import { WritingTodayStatus } from "@/components/novel/WritingToday";
import { StatusZoom } from "@/components/layout/StatusZoom";
import type { AppInfo } from "@/types";

/** Heure courte (« 14:32 ») dans la langue de l'interface. */
function timeOf(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/**
 * Barre d'état : mode hors ligne, projet local, et état réel des
 * enregistrements :
 * - « Enregistrement… » pendant une écriture ;
 * - « Échec de l'enregistrement » (message complet au survol) ;
 * - « Dernier enregistrement en échec », une fois l'erreur masquée, tant
 *   qu'aucune écriture n'a réussi depuis (jamais « Enregistré » à tort) ;
 * - « N modification(s) non enregistrée(s) », avec « Tout enregistrer » ;
 * - « Enregistré à 14:32 » ;
 * - « Prêt » tant que rien n'a été modifié.
 */
export function StatusBar() {
  const { t, i18n } = useTranslation("statusbar");
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  /** Fenêtre du détail de l'échec d'enregistrement. */
  const [detailsOpen, setDetailsOpen] = useState(false);

  const pending = useSaveStatusStore((state) => state.pending);
  const lastSavedAt = useSaveStatusStore((state) => state.lastSavedAt);
  const lastError = useSaveStatusStore((state) => state.lastError);
  const errorDismissed = useSaveStatusStore((state) => state.errorDismissed);
  const dismissError = useSaveStatusStore((state) => state.dismissError);
  const unsaved = useUnsavedStore((state) => Object.keys(state.entries).length);

  useEffect(() => {
    // Teste le pont Rust. En simple navigateur (sans Tauri), l'appel échoue : on l'ignore.
    api.appInfo().then(setInfo).catch(() => setInfo(null));
  }, []);

  const state = resolveSaveState(pending, lastError, unsaved, lastSavedAt, errorDismissed);

  async function saveAll() {
    setSavingAll(true);
    try {
      await saveEntries(Object.keys(useUnsavedStore.getState().entries));
    } finally {
      setSavingAll(false);
    }
  }

  return (
    <footer className="flex h-6 shrink-0 items-center overflow-hidden justify-between border-t border-border bg-card px-3 text-xs text-muted-foreground">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1">
          <WifiOff className="h-3 w-3" /> {t("offline")}
        </span>
        <span className="flex items-center gap-1">
          <HardDrive className="h-3 w-3" /> {t("localProject")}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <WritingTodayStatus />
        {/* Zoom de l'onglet affiché (plateau des trames, relations), s'il en a un : à gauche de « Prêt ». */}
        <StatusZoom />
        <span
          role="status"
          aria-live="polite"
          title={state === "error" || state === "failed" ? (lastError ?? undefined) : undefined}
          className={cn(
            "flex items-center gap-1",
            state === "error" && "font-medium text-destructive",
            state === "failed" && "text-destructive",
            state === "unsaved" && "text-foreground",
          )}
        >
          {state === "saving" && <LoadingDots className="h-3 w-3" />}
          {(state === "error" || state === "failed") && <CircleAlert className="h-3 w-3" />}
          {state === "unsaved" && <CircleDot className="h-3 w-3 text-warning" />}
          {(state === "saved" || state === "idle") && <Check className="h-3 w-3 text-success" />}
          {state === "saved" && lastSavedAt
            ? t("save.savedAt", { time: timeOf(lastSavedAt, i18n.language) })
            : state === "unsaved"
              ? t("save.unsaved", { count: unsaved })
              : t(
                  state === "saving"
                    ? "save.saving"
                    : state === "error"
                      ? "save.error"
                      : state === "failed"
                        ? "save.failed"
                        : "save.idle",
                )}
        </span>

        {/* Détail de l'échec : au clic (et au clavier), pas seulement au survol. */}
        {(state === "error" || state === "failed") && lastError && (
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className="flex h-5 items-center gap-1 rounded px-2 font-medium text-foreground hover:bg-secondary"
          >
            <Info className="h-3 w-3" />
            {t("save.details")}
          </button>
        )}

        {state === "error" && (
          <button
            type="button"
            onClick={dismissError}
            title={t("save.dismiss")}
            aria-label={t("save.dismiss")}
            className="flex size-5 items-center justify-center rounded hover:bg-secondary hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        )}

        {unsaved > 0 && state !== "saving" && (
          <button
            type="button"
            disabled={savingAll}
            onClick={() => void saveAll()}
            title={t("save.saveAllHint")}
            className="flex h-5 items-center gap-1 rounded px-2 font-medium text-foreground hover:bg-secondary disabled:opacity-50"
          >
            <Save className="h-3 w-3" />
            {t("save.saveAll")}
          </button>
        )}

        {info && <span>v{info.version}</span>}
      </div>

      <Dialog open={detailsOpen && lastError !== null} onOpenChange={setDetailsOpen}>
        <DialogHeader>
          <DialogTitle>{t("save.detailsTitle")}</DialogTitle>
          <DialogDescription>{t("save.detailsDescription")}</DialogDescription>
        </DialogHeader>
        <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm whitespace-pre-line text-destructive">
          {lastError}
        </p>
        <DialogFooter className="mt-6 gap-2">
          {!errorDismissed && (
            <Button
              variant="ghost"
              onClick={() => {
                dismissError();
                setDetailsOpen(false);
              }}
            >
              {t("save.dismiss")}
            </Button>
          )}
          <Button onClick={() => setDetailsOpen(false)}>{t("save.close")}</Button>
        </DialogFooter>
      </Dialog>
    </footer>
  );
}
