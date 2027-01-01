import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SheetDisplayCard } from "@/components/project-settings/SheetDisplayCard";
import { Plus, RotateCcw, WandSparkles, X } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LevelPicker } from "@/components/characters/LevelPicker";
import { useListLabel } from "@/components/characters/fields/SpecialFields";
import { cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import { LIST_KEYS, listValues } from "@/lib/characters";
import { useCharacterStore, useProjectCharacters } from "@/stores/characterStore";
import type { CharacterDetailLevel, CharacterListKey } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { Switch } from "@/components/ui/switch";
import { fieldClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * Paramètres du projet › Personnages, dans l'ordre commun à tous les
 * modules de fiches : niveau de détail, affichage des fiches, listes
 * personnalisables (rôles, statuts, genres, corpulences) ; puis ce qui est
 * propre aux personnages (carte « Pouvoirs »).
 * Chaque changement est enregistré tout de suite.
 */
export function CharacterSettingsSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation("projectSettings");
  const { detailLevel, loaded } = useProjectCharacters(projectId);
  const setDetailLevel = useCharacterStore((state) => state.setDetailLevel);

  const [busy, setBusy] = useState(false);
  /** Choix en cours d'enregistrement (affiché tout de suite). */
  const [pending, setPending] = useState<CharacterDetailLevel | null>(null);

  async function choose(level: CharacterDetailLevel) {
    setBusy(true);
    setPending(level);

    try {
      await setDetailLevel(projectId, level);
      notifySaved(t("characters.saved"), "settings:characters");
    } catch {
      notifyError(t("characters.failed"), "settings:characters");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("characters.description")}>{t("characters.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className={`${cardContentClass} space-y-4`}>
          <LevelPicker value={pending ?? detailLevel} onChange={(level) => void choose(level)} disabled={!loaded || busy} />
        </CardContent>
      </Card>

      <SheetDisplayCard projectId={projectId} module="character" />

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("characters.lists.description")}>{t("characters.lists.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className={cardContentClass}>
          <ListsEditor projectId={projectId} disabled={!loaded} />
        </CardContent>
      </Card>

      {/* Propre aux personnages : en bas, après les réglages communs. */}
      <PowersCard projectId={projectId} />
    </div>
  );
}

/**
 * Listes personnalisables : une seule barre d'ajout en haut (liste visée,
 * valeur, « Ajouter »), qui ne bouge jamais ; en dessous, une ligne par
 * liste avec ses valeurs (retirables). La ligne qui vient de recevoir une
 * valeur s'allume un instant pour montrer où elle est allée.
 */
function ListsEditor({ projectId, disabled }: { projectId: string; disabled: boolean }) {
  const { t } = useTranslation(["projectSettings", "characters"]);
  const label = useListLabel();
  const lists = useCharacterStore((state) => state.lists);
  const damaged = useCharacterStore((state) => state.listsDamaged);
  const setList = useCharacterStore((state) => state.setList);

  const [target, setTarget] = useState<CharacterListKey>(LIST_KEYS[0]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  /** Ligne mise en évidence après un ajout. */
  const [flash, setFlash] = useState<CharacterListKey | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  async function save(list: CharacterListKey, next: string[] | null) {
    setBusy(true);
    try {
      await setList(projectId, list, next);
      return true;
    } catch (e) {
      // Erreurs en notification : la page ne bouge pas.
      notifyError(errorText(e), "settings:characters");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function highlight(list: CharacterListKey) {
    window.clearTimeout(flashTimer.current);
    setFlash(list);
    flashTimer.current = window.setTimeout(() => setFlash(null), 1200);
  }

  async function add() {
    const value = draft.trim();
    if (!value) return;
    const values = listValues(lists, target);

    if (values.some((item) => label(target, item).toLowerCase() === value.toLowerCase())) {
      setDraft("");
      highlight(target);
      return;
    }

    if (await save(target, [...values, value])) {
      setDraft("");
      highlight(target);
    }
  }

  const locked = disabled || busy;

  if (damaged) return <UnreadableNotice />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <select
          aria-label={t("characters.lists.target")}
          value={target}
          disabled={locked}
          onChange={(e) => setTarget(e.target.value as CharacterListKey)}
          className={fieldClass("md", "w-full sm:w-44 sm:shrink-0")}
        >
          {LIST_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`characters:lists.names.${key}`)}
            </option>
          ))}
        </select>
        <Input
          value={draft}
          maxLength={60}
          aria-label={t("characters.lists.valueLabel", { list: t(`characters:lists.names.${target}`) })}
          placeholder={t("characters.lists.placeholder")}
          disabled={locked}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
          className="min-w-0 flex-1"
        />
        <Button type="button" disabled={locked || !draft.trim()} onClick={() => void add()}>
          <Plus />
          {t("characters.lists.add")}
        </Button>
      </div>

      <ul className="divide-y rounded-lg border">
        {LIST_KEYS.map((list) => {
          const values = listValues(lists, list);
          const name = t(`characters:lists.names.${list}`);
          return (
            <li
              key={list}
              className={cn(
                "grid gap-2 px-3 py-2.5 transition-colors duration-500 sm:grid-cols-[9rem_1fr_auto] sm:items-start sm:gap-3",
                flash === list && "bg-primary/10",
              )}
            >
              <p className="text-sm font-medium sm:pt-1">{name}</p>
              <div className="flex flex-wrap gap-1.5">
                {values.map((value) => (
                  <span key={value} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs font-medium">
                    {label(list, value)}
                    <button
                      type="button"
                      disabled={locked || values.length <= 1}
                      onClick={() =>
                        void save(
                          list,
                          values.filter((item) => item !== value),
                        )
                      }
                      aria-label={t("characters.lists.remove", { value: label(list, value) })}
                      className="rounded hover:text-destructive disabled:opacity-40"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
              {lists[list] !== undefined ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={locked}
                  onClick={() => void save(list, null)}
                  aria-label={t("characters.lists.resetList", { list: name })}
                  title={t("characters.lists.reset")}
                >
                  <RotateCcw />
                </Button>
              ) : (
                <span className="hidden size-6 sm:block" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Carte « Pouvoirs » des fiches : à activer pour les histoires où les personnages en ont. */
function PowersCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation("projectSettings");
  const labelId = useId();
  const { powersEnabled, loaded } = useProjectCharacters(projectId);
  const setPowersEnabled = useCharacterStore((state) => state.setPowersEnabled);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      await setPowersEnabled(projectId, !powersEnabled);
      notifySaved(t("characters.saved"), "settings:characters");
    } catch (e) {
      notifyError(errorText(e, "projectSettings:characters.failed"), "settings:characters");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("characters.powers.description")}>{t("characters.powers.title")}</TitleWithInfo>
      </CardHeader>
      <CardContent className={cardContentClass}>
        <div className="flex items-start gap-4 rounded-lg border p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <WandSparkles className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p id={labelId} className="text-sm font-medium">
              {t("characters.powers.enable")}
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              {powersEnabled ? t("characters.powers.enabledHint") : t("characters.powers.disabledHint")}
            </p>
          </div>
          {busy && <LoadingDots className="mt-1 size-4 text-muted-foreground" aria-hidden="true" />}
          <Switch checked={powersEnabled} labelledBy={labelId} disabled={!loaded || busy} onClick={() => void toggle()} />
        </div>
      </CardContent>
    </Card>
  );
}
