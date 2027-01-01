import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import {
  EXPORT_FONT_SIZES,
  EXPORT_FONTS,
  EXPORT_LINE_SPACINGS,
  EXPORT_PRESETS,
  SCENE_BREAK_STYLES,
  parsePublishingSettings,
  presetOf,
  type ExportLayout,
  type ExportPreset,
  type PublishingSettings,
} from "@/lib/publishing";
import { cn } from "@/lib/utils";

/** Clé de traduction de chaque interligne (« 1,5 » ne peut pas servir de clé). */
const SPACING_KEY = { 1: "1", 1.5: "1_5", 2: "2" } as const;

/**
 * Paramètres du projet › Mise en page des exports : un seul réglage pour le
 * manuscrit, la lecture complète et le dossier éditorial (Word, PDF, EPUB,
 * texte). Chaque changement est enregistré aussitôt.
 */
export function PublishingSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation("projectSettings");
  const [settings, setSettings] = useState<PublishingSettings | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Le dernier changement l'emporte : un enregistrement plus ancien qui
  // répond après lui ne remet pas l'ancienne valeur.
  const version = useRef(0);

  useEffect(() => {
    let alive = true;
    api
      .getPublishingSettings(projectId)
      .then((saved) => alive && setSettings(parsePublishingSettings(saved.data)))
      .catch((error) => {
        if (!alive) return;
        // Pas de réglages par défaut à la place : le premier choix effacerait les vrais.
        setFailed(errorText(error));
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  async function save(layout: ExportLayout) {
    const next = { ...(settings ?? parsePublishingSettings("")), export: layout };
    setSettings(next);
    const mine = ++version.current;
    setSaving(true);
    try {
      await api.savePublishingSettings(projectId, JSON.stringify(next));
    } catch (error) {
      notifyError(errorText(error), "settings:publishing");
    } finally {
      if (mine === version.current) setSaving(false);
    }
  }

  if (failed) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {failed}
      </p>
    );
  }

  if (!settings) {
    return (
      <div className="flex justify-center py-10 text-muted-foreground">
        <LoadingDots className="size-5" />
      </div>
    );
  }

  const layout = settings.export;
  const preset = presetOf(layout);
  const set = <K extends keyof ExportLayout>(key: K, value: ExportLayout[K]) => void save({ ...layout, [key]: value });

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <div className="flex items-center justify-between gap-3">
            <TitleWithInfo info={t("publishing.presetHint")}>{t("publishing.presetTitle")}</TitleWithInfo>
            {saving && <LoadingDots className="size-4 text-muted-foreground" aria-hidden="true" />}
          </div>
        </CardHeader>
        <CardContent className={cardContentClass}>
          <Choice
            label={t("publishing.preset")}
            hint={preset ? t(`publishing.presets.${preset}Hint`) : t("publishing.presets.customHint")}
            options={Object.keys(EXPORT_PRESETS) as ExportPreset[]}
            value={preset}
            text={(id) => t(`publishing.presets.${id}`)}
            onChange={(id) => void save(EXPORT_PRESETS[id])}
          />
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("publishing.textHint")}>{t("publishing.textTitle")}</TitleWithInfo>
        </CardHeader>
        <CardContent className={cn(cardContentClass, "space-y-5")}>
          <Choice
            label={t("publishing.font")}
            options={EXPORT_FONTS}
            value={layout.font}
            text={(id) => t(`publishing.fonts.${id}`)}
            onChange={(id) => set("font", id)}
          />
          <Choice
            label={t("publishing.fontSize")}
            options={EXPORT_FONT_SIZES}
            value={layout.fontSize}
            text={(size) => t("publishing.points", { size })}
            onChange={(size) => set("fontSize", size)}
          />
          <Choice
            label={t("publishing.lineSpacing")}
            options={EXPORT_LINE_SPACINGS}
            value={layout.lineSpacing}
            text={(spacing) => t(`publishing.spacings.${SPACING_KEY[spacing]}`)}
            onChange={(spacing) => set("lineSpacing", spacing)}
          />
          <Toggle label={t("publishing.justify")} hint={t("publishing.justifyHint")} checked={layout.justify} onChange={(v) => set("justify", v)} />
          <Toggle label={t("publishing.indent")} hint={t("publishing.indentHint")} checked={layout.indent} onChange={(v) => set("indent", v)} />
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("publishing.pagesHint")}>{t("publishing.pagesTitle")}</TitleWithInfo>
        </CardHeader>
        <CardContent className={cn(cardContentClass, "space-y-5")}>
          <Toggle label={t("publishing.titlePage")} hint={t("publishing.titlePageHint")} checked={layout.titlePage} onChange={(v) => set("titlePage", v)} />
          <Toggle
            label={t("publishing.chapterNewPage")}
            hint={t("publishing.chapterNewPageHint")}
            checked={layout.chapterNewPage}
            onChange={(v) => set("chapterNewPage", v)}
          />
          <Toggle
            label={t("publishing.runningHeader")}
            hint={t("publishing.runningHeaderHint")}
            checked={layout.runningHeader}
            onChange={(v) => set("runningHeader", v)}
          />
          <Choice
            label={t("publishing.sceneBreak")}
            options={SCENE_BREAK_STYLES}
            value={layout.sceneBreak}
            text={(id) => t(`publishing.sceneBreaks.${id}`)}
            onChange={(id) => set("sceneBreak", id)}
          />

          {/* Les fichiers exportés sortent du chiffrement du projet. */}
          <p className="flex items-start gap-2.5 border-t pt-4 text-xs leading-5 text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t("publishing.unencrypted")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Choice<T extends string | number>({
  label,
  hint,
  options,
  value,
  text,
  onChange,
}: {
  label: string;
  hint?: string;
  options: readonly T[];
  value: T | null;
  text: (option: T) => string;
  onChange: (option: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p id={id} className="text-sm font-medium">
          {label}
        </p>
        {hint && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{hint}</p>}
      </div>
      <div role="radiogroup" aria-labelledby={id} className={SEGMENTED_GROUP}>
        {options.map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => value !== option && onChange(option)}
            className={cn(SEGMENTED_ITEM, value === option && SEGMENTED_ON)}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p id={id} className="text-sm font-medium">
          {label}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{hint}</p>
      </div>
      <Switch checked={checked} labelledBy={id} onClick={() => onChange(!checked)} />
    </div>
  );
}
