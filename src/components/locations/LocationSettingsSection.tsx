import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SheetDisplayCard } from "@/components/project-settings/SheetDisplayCard";
import { Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LevelPicker } from "@/components/characters/LevelPicker";
import { CATEGORY_ICONS, categoryTint } from "@/components/locations/locationStyle";
import { useLocationLabels } from "@/components/locations/useLocationLabels";
import { cardClass, cardContentClass, cardHeaderClass, fieldClass } from "@/components/workspace/views/PageShell";
import { LOCATION_CATEGORIES, statusValues, type LocationCategory } from "@/lib/locations";
import { cn } from "@/lib/utils";
import { useLocationStore, useProjectLocations } from "@/stores/locationStore";
import type { CharacterDetailLevel } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";

/**
 * Paramètres du projet › Lieux : types ajoutés par l'auteur (chacun dans
 * une catégorie) et liste des statuts. Chaque changement est enregistré
 * tout de suite.
 */
export function LocationSettingsSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation("locations");
  const { settings, loaded } = useProjectLocations(projectId);
  const labels = useLocationLabels(settings.customTypes);
  const setCustomTypes = useLocationStore((state) => state.setCustomTypes);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<LocationCategory>("built");
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "settings:locations");
  };

  const types = settings.customTypes;
  const setDetailLevel = useLocationStore((state) => state.setDetailLevel);
  const [levelPending, setLevelPending] = useState<CharacterDetailLevel | null>(null);

  async function chooseLevel(level: CharacterDetailLevel) {
    setLevelPending(level);
    try {
      await setDetailLevel(projectId, level);
      notifySaved(t("settings.level.saved"), "settings:locations");
    } catch {
      notifyError(t("settings.level.failed"), "settings:locations");
    } finally {
      setLevelPending(null);
    }
  }

  async function save(next: typeof types | Array<{ name: string; category: string; id?: string }>) {
    setBusy(true);
    setError(null);

    try {
      await setCustomTypes(projectId, next);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const value = name.trim();
    if (!value) return;

    if (await save([...types, { name: value, category }])) setName("");
  }

  const typesDamaged = settings.damaged?.includes("customTypes") ?? false;
  const locked = !loaded || busy || typesDamaged;

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("settings.level.description")}>{t("settings.level.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className={`${cardContentClass} space-y-4`}>
          <LevelPicker
            namespace="locations"
            value={levelPending ?? settings.detailLevel}
            onChange={(level) => void chooseLevel(level)}
            disabled={!loaded || levelPending !== null}
          />
        </CardContent>
      </Card>

      <SheetDisplayCard projectId={projectId} module="location" />

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("settings.types.description")}>{t("settings.types.title")}</TitleWithInfo>
        </CardHeader>

        {/* Barre d'ajout en haut : elle ne bouge pas quand la liste grandit. */}
        <CardContent className={`${cardContentClass} space-y-5`}>
          {typesDamaged && <UnreadableNotice />}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_auto]">
            <Input
              value={name}
              maxLength={60}
              placeholder={t("settings.types.namePlaceholder")}
              aria-label={t("settings.types.name")}
              disabled={locked}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void add();
                }
              }}
            />
            <select
              value={category}
              aria-label={t("settings.types.category")}
              disabled={locked}
              onChange={(e) => setCategory(e.target.value as LocationCategory)}
              className={cn(fieldClass, "h-9")}
            >
              {LOCATION_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {labels.category(item)}
                </option>
              ))}
            </select>
            <Button type="button" disabled={locked || !name.trim()} onClick={() => void add()}>
              <Plus />
              {t("settings.types.add")}
            </Button>
          </div>

          {typesDamaged ? null : types.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("settings.types.empty")}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {types.map((item) => {
                const itemCategory = item.category as LocationCategory;
                const Icon = CATEGORY_ICONS[itemCategory];

                return (
                  <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md" style={categoryTint(itemCategory)}>
                      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{labels.category(itemCategory)}</span>
                    </span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={locked}
                      onClick={() => void save(types.filter((other) => other.id !== item.id))}
                      aria-label={t("settings.types.remove", { name: item.name })}
                      title={t("settings.types.remove", { name: item.name })}
                    >
                      <X />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <StatusListCard projectId={projectId} />
    </div>
  );
}

/** Liste des statuts : valeurs retirables, champ pour en ajouter. */
function StatusListCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation("locations");
  const { settings, loaded } = useProjectLocations(projectId);
  const labels = useLocationLabels(settings.customTypes);
  const setStatusList = useLocationStore((state) => state.setStatusList);

  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "settings:locations");
  };

  const values = statusValues(settings.lists);
  const customized = settings.lists.status !== undefined;

  async function save(next: string[] | null) {
    setBusy(true);
    setError(null);

    try {
      await setStatusList(projectId, next);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const value = draft.trim();
    if (!value) return;

    if (values.some((item) => labels.status(item).toLowerCase() === value.toLowerCase())) {
      setDraft("");
      return;
    }

    if (await save([...values, value])) setDraft("");
  }

  const damaged = settings.damaged?.includes("lists") ?? false;
  const locked = !loaded || busy || damaged;

  return (
    <Card className={cardClass}>
      <CardHeader className={`${cardHeaderClass} flex flex-row items-start justify-between gap-4`}>
        <span className="min-w-0">
          <TitleWithInfo info={t("settings.statuses.description")}>{t("settings.statuses.title")}</TitleWithInfo>
        </span>
        {customized && (
          <Button type="button" size="xs" variant="ghost" disabled={locked} onClick={() => void save(null)}>
            <RotateCcw />
            {t("settings.statuses.reset")}
          </Button>
        )}
      </CardHeader>

      {/* Barre d'ajout en haut : elle ne bouge pas quand la liste grandit. */}
      <CardContent className={`${cardContentClass} space-y-4`}>
        {damaged && <UnreadableNotice />}
        <div className="flex gap-2">
          <Input
            value={draft}
            maxLength={60}
            placeholder={t("settings.statuses.placeholder")}
            aria-label={t("settings.statuses.title")}
            disabled={locked}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void add();
              }
            }}
          />
          <Button type="button" disabled={locked || !draft.trim()} onClick={() => void add()}>
            <Plus />
            {t("settings.statuses.add")}
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {values.map((value) => (
            <span key={value} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs font-medium">
              {labels.status(value)}
              <button
                type="button"
                disabled={locked || values.length <= 1}
                onClick={() => void save(values.filter((item) => item !== value))}
                aria-label={t("settings.statuses.remove", { value: labels.status(value) })}
                className="rounded hover:text-destructive disabled:opacity-40"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
