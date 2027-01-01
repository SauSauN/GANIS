import { useTranslation } from "react-i18next";
import { Check, Circle, Info } from "lucide-react";
import { cardClass, cardHeaderClass, rowTileClass } from "@/components/settings/styles";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { AUTO_SAVE_DELAYS, setAutoSave, useAutoSave } from "@/lib/preferences";
import { InfoTip } from "@/components/common/InfoTip";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { BackupSettingsCard } from "@/components/settings/BackupSettingsCard";
import { ExternalBackupCard } from "@/components/settings/ExternalBackupCard";

/**
 * Section « Enregistrement » : enregistrement automatique ou manuel.
 *
 * - Désactivé (par défaut) : l'utilisateur enregistre lui-même ; un point ●
 *   sur l'onglet signale ce qui ne l'est pas encore, et GANIS demande quoi
 *   faire avant de fermer un onglet, de quitter la page ou de se fermer.
 * - Activé : les modifications sont enregistrées seules, après le délai
 *   choisi sans nouvelle frappe.
 *
 * Réglage propre à l'appareil, comme l'apparence.
 */
export function SavingSection() {
  const { t } = useTranslation("settings");
  const { enabled, delay } = useAutoSave();

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("saving.autoSave.description")}>{t("saving.autoSave.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className="space-y-6 px-6 py-6">
          {/* Interrupteur */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-1.5">
              <p id="auto-save-label" className="text-sm font-medium">
                {t("saving.autoSave.toggle")}
              </p>
              <InfoTip>{enabled ? t("saving.autoSave.on", { count: delay }) : t("saving.autoSave.off")}</InfoTip>
            </div>

            <Switch checked={enabled} labelledBy="auto-save-label" onClick={() => setAutoSave({ enabled: !enabled })} />
          </div>

          {/* Délai */}
          <div className="space-y-3 border-t pt-6">
            <div>
              <p className="text-sm font-medium">{t("saving.delay.title")}</p>
              <p className="text-sm text-muted-foreground">{t("saving.delay.description")}</p>
            </div>

            <div role="radiogroup" aria-label={t("saving.delay.title")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {AUTO_SAVE_DELAYS.map((value) => {
                const selected = delay === value;

                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!enabled}
                    onClick={() => setAutoSave({ delay: value })}
                    className={rowTileClass(selected && enabled)}
                  >
                    {t("saving.delay.option", { count: value })}
                    {selected && enabled && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <BackupSettingsCard />

      <ExternalBackupCard />

      {/* Comment repérer ce qui n'est pas enregistré */}
      <section className="rounded-xl border bg-muted/30 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-background">
            <Info className="h-4 w-4 text-muted-foreground" />
          </div>

          <div className="space-y-2 text-sm leading-6">
            <h2 className="text-base font-medium">{t("saving.note.title")}</h2>
            <p className="flex items-center gap-2 text-muted-foreground">
              <span className="inline-flex h-5 items-center gap-1.5 rounded border bg-background px-1.5 text-xs text-foreground">
                {t("saving.note.tabExample")}
                <Circle className="h-2 w-2 fill-current" aria-hidden />
              </span>
              {t("saving.note.dot")}
            </p>
            <p className="text-muted-foreground">{t("saving.note.ask")}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
