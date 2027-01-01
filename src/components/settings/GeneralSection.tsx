import { useTranslation } from "react-i18next";
import { Check, RotateCcw } from "lucide-react";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cardClass, cardHeaderClass, rowTileClass } from "@/components/settings/styles";
import { LEVEL_ICONS, optionTileClass } from "@/components/startup/FirstRunWizard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DEFAULT_LANGUAGE, isLanguage, LANGUAGE_NAMES, LANGUAGES, setLanguage } from "@/i18n";
import { notifyDone } from "@/lib/notify";
import { EXPERIENCE_LEVELS, setExperienceLevel, useExperienceLevel } from "@/lib/preferences";
import { resetSeenMessages } from "@/lib/seenMessages";

/**
 * Section « Général » : la langue et le niveau choisis au premier lancement,
 * et le retour des guides et messages déjà vus.
 *
 * Réglage propre à l'appareil, comme l'apparence.
 */
export function GeneralSection() {
  const { t, i18n } = useTranslation(["settings", "firstRun"]);
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const level = useExperienceLevel();

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("general.language.description")}>{t("general.language.title")}</TitleWithInfo>
        </CardHeader>
        <CardContent className="px-6 py-6">
          <div role="radiogroup" aria-label={t("general.language.title")} className="grid gap-3 sm:grid-cols-2">
            {LANGUAGES.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={language === value}
                lang={value}
                onClick={() => void setLanguage(value)}
                className={rowTileClass(language === value)}
              >
                <span className="flex items-center gap-3">
                  <span className="w-6 text-xs font-semibold text-muted-foreground uppercase">{value}</span>
                  {LANGUAGE_NAMES[value]}
                </span>
                {language === value && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("firstRun:level.description")}>{t("general.level.title")}</TitleWithInfo>
        </CardHeader>
        <CardContent className="px-6 py-6">
          <div role="radiogroup" aria-label={t("general.level.title")} className="grid gap-3 lg:grid-cols-3">
            {EXPERIENCE_LEVELS.map((value) => {
              const Icon = LEVEL_ICONS[value];
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={level === value}
                  aria-describedby={`settings-level-${value}`}
                  onClick={() => setExperienceLevel(value)}
                  className={optionTileClass(level === value)}
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">
                    <span className="block text-sm font-medium">{t(`firstRun:level.options.${value}.label`)}</span>
                    <span id={`settings-level-${value}`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {t(`firstRun:level.options.${value}.description`)}
                    </span>
                  </span>
                  {/* Place gardée : le texte ne change pas de largeur quand on choisit. */}
                  <Check className={level === value ? "size-4 shrink-0 text-primary" : "invisible size-4 shrink-0"} />
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("general.seen.description")}>{t("general.seen.title")}</TitleWithInfo>
        </CardHeader>
        <CardContent className="px-6 py-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resetSeenMessages();
              notifyDone(t("general.seen.done"), "seen-messages");
            }}
          >
            <RotateCcw />
            {t("general.seen.reset")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
