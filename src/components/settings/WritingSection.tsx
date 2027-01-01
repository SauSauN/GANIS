import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { BookA, Check, Plus, RotateCcw, X } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { NumberStepper } from "@/components/common/NumberStepper";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cardClass, cardHeaderActionClass, cardHeaderClass, rowTileClass } from "@/components/settings/styles";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_WRITING,
  setWritingSettings,
  useWritingSettings,
  WRITING_FONT_STACKS,
  WRITING_FONTS,
  WRITING_LEADING_FACTOR,
  WRITING_LEADINGS,
  WRITING_SIZE_MAX,
  WRITING_SIZE_MIN,
  WRITING_SIZE_STEP,
} from "@/lib/preferences";
import { addPersonalWord, isPersonalWord, removePersonalWord, usePersonalWords } from "@/lib/spellcheck";
import { cn } from "@/lib/utils";

/**
 * Section « Écriture » : l'aspect du texte qu'on écrit (notes, textes des
 * scènes, synopsis), l'orthographe et le dictionnaire personnel.
 *
 * Réglage propre à l'appareil, comme l'apparence : ni les exports ni le
 * scénario, qui ont leur propre mise en page, n'en dépendent.
 */
export function WritingSection() {
  return (
    <div className="space-y-8">
      <WritingTextCard />
      <SpellingCard />
      <PersonalWordsCard />
    </div>
  );
}

function WritingTextCard() {
  const { t } = useTranslation(["settings", "common"]);
  const { font, size, leading } = useWritingSettings();
  const changed = font !== DEFAULT_WRITING.font || size !== DEFAULT_WRITING.size || leading !== DEFAULT_WRITING.leading;

  const sample = (shownSize: number, factor: number): CSSProperties => ({
    fontFamily: WRITING_FONT_STACKS[font] ?? undefined,
    fontSize: `${shownSize / 100}rem`,
    lineHeight: 1.7 * factor,
  });

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("writing.text.description")}>{t("writing.text.title")}</TitleWithInfo>
        {changed && (
          // Une seule rangée : l'en-tête garde sa hauteur quand le bouton apparaît.
          <CardAction className={cn(cardHeaderActionClass, "row-span-1")}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setWritingSettings({ font: DEFAULT_WRITING.font, size: DEFAULT_WRITING.size, leading: DEFAULT_WRITING.leading })}
            >
              <RotateCcw />
              {t("writing.text.reset")}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="space-y-6 px-6 py-6">
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium">{t("writing.font.title")}</p>
            <InfoTip>{t("writing.font.description")}</InfoTip>
          </div>
          <div role="radiogroup" aria-label={t("writing.font.title")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {WRITING_FONTS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={font === value}
                onClick={() => setWritingSettings({ font: value })}
                className={rowTileClass(font === value)}
              >
                <span style={{ fontFamily: WRITING_FONT_STACKS[value] ?? undefined }}>{t(`writing.font.options.${value}`)}</span>
                {font === value && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t pt-6">
          <p className="text-sm font-medium">{t("writing.size.title")}</p>
          <NumberStepper
            value={size}
            min={WRITING_SIZE_MIN}
            max={WRITING_SIZE_MAX}
            step={WRITING_SIZE_STEP}
            format={(value) => t("writing.size.value", { value })}
            aria-label={t("writing.size.title")}
            onChange={(value) => value !== null && setWritingSettings({ size: value })}
            valueClassName="w-24"
          />
        </div>

        <div className="space-y-3 border-t pt-6">
          <p className="text-sm font-medium">{t("writing.leading.title")}</p>
          <div role="radiogroup" aria-label={t("writing.leading.title")} className="grid grid-cols-3 gap-3">
            {WRITING_LEADINGS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={leading === value}
                onClick={() => setWritingSettings({ leading: value })}
                className={rowTileClass(leading === value)}
              >
                {t(`writing.leading.options.${value}`)}
                {leading === value && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("appearance.preview.title")}</p>
          <div className="grid">
            <p className="col-start-1 row-start-1" style={sample(size, WRITING_LEADING_FACTOR[leading])}>
              {t("writing.text.sample")}
            </p>
            {/* Garde la place du plus grand réglage : la carte ne change pas de taille. */}
            <p aria-hidden="true" className="invisible col-start-1 row-start-1" style={sample(WRITING_SIZE_MAX, WRITING_LEADING_FACTOR.airy)}>
              {t("writing.text.sample")}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function SpellingCard() {
  const { t } = useTranslation("settings");
  const { spelling } = useWritingSettings();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("writing.spelling.description")}>{t("writing.spelling.title")}</TitleWithInfo>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4 px-6 py-6">
        <p id="writing-spelling-label" className="text-sm font-medium">
          {t("writing.spelling.toggle")}
        </p>
        <Switch checked={spelling} labelledBy="writing-spelling-label" onClick={() => setWritingSettings({ spelling: !spelling })} />
      </CardContent>
    </Card>
  );
}

/** Mots que le correcteur accepte : ajoutés ici ou par un clic droit dans le texte. */
function PersonalWordsCard() {
  const { t, i18n } = useTranslation(["settings", "common"]);
  const words = usePersonalWords();
  const [draft, setDraft] = useState("");
  const word = draft.trim();
  // Le correcteur lit mot par mot : une expression ne serait jamais reconnue.
  const valid = word !== "" && !/\s/.test(word) && !isPersonalWord(word);
  const sorted = [...words].sort((a, b) => a.localeCompare(b, i18n.language));

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("writing.words.description")}>{t("writing.words.title")}</TitleWithInfo>
      </CardHeader>
      <CardContent className="space-y-4 px-6 py-6">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid) return;
            addPersonalWord(word);
            setDraft("");
          }}
        >
          <Input
            value={draft}
            maxLength={60}
            spellCheck={false}
            placeholder={t("writing.words.placeholder")}
            aria-label={t("writing.words.placeholder")}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" disabled={!valid}>
            <Plus />
            {t("writing.words.add")}
          </Button>
        </form>

        {sorted.length === 0 ? (
          <SheetTabEmpty icon={BookA} text={t("writing.words.empty")} />
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
            {sorted.map((item) => (
              <li key={item} className="flex min-h-12.25 items-center gap-3 px-3 py-1.5 text-sm hover:bg-muted/40">
                <span className="min-w-0 flex-1 truncate">{item}</span>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => removePersonalWord(item)}
                  aria-label={t("writing.words.remove", { word: item })}
                  title={t("writing.words.remove", { word: item })}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
