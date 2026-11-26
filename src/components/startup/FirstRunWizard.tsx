import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Compass, Feather, Languages, PartyPopper, Sparkles, Trophy, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DEFAULT_LANGUAGE, isLanguage, LANGUAGE_NAMES, LANGUAGES, setLanguage } from "@/i18n";
import {
  EXPERIENCE_LEVELS,
  getExperienceLevel,
  markFirstRunDone,
  setExperienceLevel,
  type ExperienceLevel,
} from "@/lib/preferences";
import { cn } from "@/lib/utils";

const STEPS = ["language", "level", "ready"] as const;
type Step = (typeof STEPS)[number];

const STEP_ICONS: Record<Step, LucideIcon> = {
  language: Languages,
  level: Compass,
  ready: PartyPopper,
};

export const LEVEL_ICONS: Record<ExperienceLevel, LucideIcon> = {
  beginner: Feather,
  intermediate: Sparkles,
  expert: Trophy,
};

export const optionTileClass = (selected: boolean) =>
  cn(
    "flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-input hover:bg-accent/50",
  );

/**
 * Assistant du premier lancement (« first-run wizard ») : affiché une seule
 * fois sur cet appareil, juste après l'installation, avant toute autre page.
 * Il règle la langue de l'interface et le niveau de l'auteur (qui décide
 * quels tutoriels s'ouvrent seuls). Tout reste modifiable dans les paramètres.
 */
export function FirstRunWizard({
  onDone,
  inWindow = false,
}: {
  onDone: () => void;
  /** Vrai : l'assistant remplit sa propre petite fenêtre (sans carte ni marge autour). */
  inWindow?: boolean;
}) {
  const { t, i18n } = useTranslation("firstRun");
  const [index, setIndex] = useState(0);
  const [level, setLevel] = useState<ExperienceLevel>(getExperienceLevel);

  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const StepIcon = STEP_ICONS[step];

  function finish() {
    setExperienceLevel(level);
    markFirstRunDone();
    onDone();
  }

  return (
    <main
      className={cn(
        "startup-fade-in flex flex-1 bg-background",
        inWindow ? "flex-col" : "items-center justify-center px-4 py-6",
      )}
    >
      <Card className={inWindow ? "flex-1 rounded-none border-0 shadow-none ring-0" : "w-full max-w-lg"}>
        <CardHeader>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <StepIcon className="h-6 w-6" />
            </div>

            <p className="text-xs text-muted-foreground">
              {t("progress", { current: index + 1, total: STEPS.length })}
            </p>
          </div>

          <CardTitle>{t(`${step}.title`)}</CardTitle>
          <CardDescription>{t(`${step}.description`)}</CardDescription>
        </CardHeader>

        <CardContent className="mt-4">
          {step === "language" && (
            <div role="radiogroup" aria-label={t("language.label")} className="grid gap-3 sm:grid-cols-2">
              {LANGUAGES.map((lng) => {
                const selected = lng === language;
                return (
                  <button
                    key={lng}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    lang={lng}
                    onClick={() => void setLanguage(lng)}
                    className={cn(optionTileClass(selected), "items-center justify-between")}
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border bg-background text-xs font-semibold uppercase">
                        {lng}
                      </span>
                      <span className="text-sm font-medium">{LANGUAGE_NAMES[lng]}</span>
                    </span>
                    {selected && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          )}

          {step === "level" && (
            <div role="radiogroup" aria-label={t("level.title")} className="space-y-3">
              {EXPERIENCE_LEVELS.map((value) => {
                const selected = value === level;
                const Icon = LEVEL_ICONS[value];
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-describedby={`first-run-level-${value}`}
                    onClick={() => setLevel(value)}
                    className={optionTileClass(selected)}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-background">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-medium">{t(`level.options.${value}.label`)}</span>
                      <span id={`first-run-level-${value}`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                        {t(`level.options.${value}.description`)}
                      </span>
                    </span>
                    {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          )}

          {step === "ready" && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border bg-muted/40 p-4 text-sm">
              <dt className="text-muted-foreground">{t("ready.language")}</dt>
              <dd className="font-medium">{LANGUAGE_NAMES[language]}</dd>
              <dt className="text-muted-foreground">{t("ready.level")}</dt>
              <dd className="font-medium">{t(`level.options.${level}.label`)}</dd>
            </dl>
          )}
        </CardContent>

        <CardFooter className={cn("mt-6 flex items-center justify-between gap-3", inWindow && "mt-auto")}>
          {/* Points d'avancement */}
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span
                key={s}
                className={cn("h-1.5 rounded-full transition-all", i === index ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/30")}
              />
            ))}
          </div>

          <div className="flex gap-2">
            {index > 0 && (
              <Button variant="outline" onClick={() => setIndex(index - 1)}>
                {t("previous")}
              </Button>
            )}
            <Button autoFocus onClick={() => (last ? finish() : setIndex(index + 1))}>
              {last ? t("finish") : t("next")}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </main>
  );
}
