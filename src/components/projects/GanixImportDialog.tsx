import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { CopyPlus, FileArchive, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InfoTip } from "@/components/common/InfoTip";
import { cn } from "@/lib/utils";
import type { GanixCounts, GanixImportMode, GanixPreview } from "@/types";
import { errorText } from "@/lib/errors";
import { FormErrorLine } from "@/components/common/ErrorLine";

const DATE_LOCALES = { fr, en: enUS } as const;

const MAIN_COUNTS: (keyof GanixCounts)[] = ["characters", "locations", "structureNodes"];
const OTHER_COUNTS: (keyof GanixCounts)[] = ["relations", "placeLinks"];

/** Taille lisible (Ko, Mo, Go). */
export function formatBytes(bytes: number, language: string): string {
  const units = language === "en" ? ["B", "KB", "MB", "GB"] : ["o", "Ko", "Mo", "Go"];
  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString(language, { maximumFractionDigits: digits })} ${units[unit]}`;
}

interface GanixImportDialogProps {
  /** Aperçu du fichier vérifié ; `null` ferme la fenêtre. */
  preview: GanixPreview | null;
  /** Confirme l'import (l'erreur éventuelle est affichée dans la fenêtre). */
  onConfirm: (mode: GanixImportMode) => Promise<void>;
  /** Abandon : la zone d'attente est supprimée. */
  onCancel: () => void;
}

/**
 * Aperçu d'un `.ganix` avant import (étape 5 du cahier des charges) :
 * nom, type, date d'export et contenu principal ; le reste derrière le « i ». Si l'utilisateur a déjà ce projet,
 * il choisit entre une copie (par défaut) et un remplacement, qu'il doit
 * confirmer explicitement.
 */
export function GanixImportDialog({ preview, onConfirm, onCancel }: GanixImportDialogProps) {
  const { t, i18n } = useTranslation(["projects", "common"]);
  const language = i18n.resolvedLanguage === "en" ? "en" : "fr";

  const [mode, setMode] = useState<GanixImportMode>("copy");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nouveau fichier : choix par défaut.
  useEffect(() => {
    setMode("copy");
    setReplaceConfirmed(false);
    setBusy(false);
    setError(null);
  }, [preview?.stagingId]);

  const replacing = preview?.alreadyOwned === true && mode === "replace";

  async function handleConfirm() {
    setBusy(true);
    setError(null);

    try {
      await onConfirm(preview?.alreadyOwned ? mode : "copy");
    } catch (e) {
      setError(errorText(e, "projects:ganix.import.failed"));
      setBusy(false);
    }
  }

  /** Date d'export, telle quelle si elle est illisible. */
  const exported = (pattern: string) => {
    if (!preview) return "";
    const date = new Date(preview.exportedAt);
    return Number.isNaN(date.getTime()) ? preview.exportedAt : format(date, pattern, { locale: DATE_LOCALES[language] });
  };
  const exportedOn = exported("d MMM yyyy");

  /** Détails du fichier, derrière le « i ». */
  const details: [string, string][] = preview
    ? [
        ...OTHER_COUNTS.map((key): [string, string] => [t(`ganix.import.counts.${key}`), preview.counts[key].toLocaleString(language)]),
        [t("ganix.import.details.exportedAt"), exported("d MMM yyyy, HH:mm")],
        [t("ganix.import.details.createdWith"), preview.createdWith],
        [t("ganix.import.details.size"), formatBytes(preview.sizeBytes, language)],
      ]
    : [];

  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{t("ganix.import.title")}</DialogTitle>
            {preview && (
              <InfoTip>
                <dl className="grid grid-cols-[1fr_auto] gap-x-6">
                  {details.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-right font-medium tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 border-t pt-2">{replacing ? t("ganix.import.encryptionNoteReplace") : t("ganix.import.encryptionNote")}</p>
              </InfoTip>
            )}
          </div>
        </DialogHeader>

        {preview && (
          <div className="mt-5 space-y-5">
            {/* Identité du projet */}
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileArchive className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold" title={preview.name}>
                  {preview.name}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t(`types.${preview.type}`)} · {t("ganix.import.exportedAt", { date: exportedOn })}
                </p>
              </div>
            </div>

            {/* L'essentiel du contenu ; le reste est derrière le « i » du titre */}
            <dl className="grid grid-cols-3 divide-x rounded-lg border py-3">
              {MAIN_COUNTS.map((key) => (
                <div key={key} className="flex min-w-0 flex-col-reverse items-center px-2 text-center">
                  <dt className="max-w-full truncate text-xs text-muted-foreground">{t(`ganix.import.counts.${key}`)}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{preview.counts[key].toLocaleString(language)}</dd>
                </div>
              ))}
            </dl>

            {/* Conflit : le projet est déjà dans le compte */}
            {preview.alreadyOwned && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t("ganix.import.conflictTitle")}</legend>
                <div role="radiogroup" className="grid gap-2">
                  {(
                    [
                      { id: "copy", icon: CopyPlus },
                      { id: "replace", icon: RefreshCcw },
                    ] as const
                  ).map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={mode === id}
                      disabled={busy}
                      onClick={() => {
                        setMode(id);
                        setReplaceConfirmed(false);
                      }}
                      className={cn(
                        "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        mode === id && "border-primary bg-primary/5 ring-1 ring-primary",
                        id === "replace" && mode === id && "border-destructive bg-destructive/5 ring-destructive",
                      )}
                    >
                      <Icon
                        className={cn("mt-0.5 size-4 shrink-0", id === "replace" && mode === id ? "text-destructive" : "text-primary")}
                        aria-hidden="true"
                      />
                      <span>
                        <span className="block text-sm font-medium">{t(`ganix.import.modes.${id}.label`)}</span>
                        <span className="block text-xs text-muted-foreground">{t(`ganix.import.modes.${id}.description`)}</span>
                      </span>
                    </button>
                  ))}
                </div>

                {replacing && (
                  <label className="flex items-start gap-2 pt-1 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-destructive"
                      checked={replaceConfirmed}
                      disabled={busy}
                      onChange={(e) => setReplaceConfirmed(e.target.checked)}
                    />
                    {t("ganix.import.replaceConfirm")}
                  </label>
                )}
              </fieldset>
            )}

            <FormErrorLine message={error} className="-mt-2 -mb-4" />
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            type="button"
            // Le clavier part d'ici, et non du « i » du titre.
            autoFocus
            variant={replacing ? "destructive" : "default"}
            disabled={busy || (replacing && !replaceConfirmed)}
            onClick={() => void handleConfirm()}
          >
            {busy ? t("ganix.import.importing") : replacing ? t("ganix.import.confirmReplace") : t("ganix.import.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
