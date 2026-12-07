import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cardClass, cardHeaderClass } from "@/components/settings/styles";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api, isTauri } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import type { BackupSettings } from "@/types";

/** Écarts proposés entre deux copies automatiques (minutes ; 0 : jamais). */
const INTERVALS = [15, 30, 60, 120, 240, 0] as const;

/** Nombres de copies gardées proposés, par projet. */
const KEEPS = [3, 5, 10, 20, 50] as const;

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50";

/** Ajoute la valeur enregistrée si elle n'est pas dans la liste proposée. */
const withCurrent = (values: readonly number[], current: number) => (values.includes(current) ? values : [...values, current].sort((a, b) => a - b));

/**
 * Copies de sécurité des projets : fréquence des copies automatiques et
 * nombre de copies gardées. Réglage propre à cet ordinateur, gardé par le
 * moteur (voir `backup_service.rs`).
 */
export function BackupSettingsCard() {
  const { t } = useTranslation("settings");

  const [settings, setSettings] = useState<BackupSettings | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    api.getBackupSettings().then(
      (value) => !cancelled && setSettings(value),
      (e: unknown) => notifyError(errorText(e), "backup-settings"),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function change(next: BackupSettings) {
    const previous = settings;
    setSettings(next);

    try {
      setSettings(await api.setBackupSettings(next));
      notifySaved(t("saving.backups.saved"), "backup-settings");
    } catch (e) {
      setSettings(previous);
      notifyError(errorText(e), "backup-settings");
    }
  }

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("saving.backups.description")}>{t("saving.backups.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="grid gap-6 px-6 py-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="backup-interval">{t("saving.backups.intervalLabel")}</Label>
          <select
            id="backup-interval"
            value={settings?.intervalMinutes ?? ""}
            disabled={!settings}
            onChange={(e) => settings && void change({ ...settings, intervalMinutes: Number(e.target.value) })}
            className={selectClass}
          >
            {settings &&
              withCurrent(INTERVALS, settings.intervalMinutes).map((value) => (
                <option key={value} value={value}>
                  {value === 0 ? t("saving.backups.never") : t("saving.backups.every", { count: value })}
                </option>
              ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="backup-keep">{t("saving.backups.keepLabel")}</Label>
          <select
            id="backup-keep"
            value={settings?.keep ?? ""}
            disabled={!settings}
            onChange={(e) => settings && void change({ ...settings, keep: Number(e.target.value) })}
            className={selectClass}
          >
            {settings &&
              withCurrent(KEEPS, settings.keep).map((value) => (
                <option key={value} value={value}>
                  {t("saving.backups.keep", { count: value })}
                </option>
              ))}
          </select>
        </div>
      </CardContent>
    </Card>
  );
}
