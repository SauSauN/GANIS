import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SheetDisplayCard } from "@/components/project-settings/SheetDisplayCard";
import { Plus, RotateCcw, X } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LevelPicker } from "@/components/characters/LevelPicker";
import { cardClass, cardContentClass, cardHeaderClass, fieldClass } from "@/components/workspace/views/PageShell";
import { useWorldLabels } from "@/components/world/useWorldLabels";
import { categoryIcon, categoryTint, MODULE_ICONS } from "@/components/world/worldStyle";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { tutorialText, useTutorialStore } from "@/lib/tutorials";
import { catalogOf, statusValues, WORKSPACE_MODULE } from "@/lib/world";
import { useWorldEntries, useWorldStore } from "@/stores/worldStore";
import type { CharacterDetailLevel, WorldModule } from "@/types";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";

/**
 * Paramètres du projet › Objets (ou Faune et flore).
 *
 * Le module est désactivé par défaut : l'activer l'ajoute à la barre de
 * gauche. Viennent ensuite, dans l'ordre commun à tous les modules de
 * fiches : niveau de détail, affichage des fiches, types personnalisés et
 * statuts ; puis ce qui est propre à ces modules, les catégories utilisées
 * (armes, véhicules, magie… ; faune, flore). Désactiver le module ne
 * supprime rien.
 */
export function WorldSettingsSection({ projectId, module }: { projectId: string; module: WorldModule }) {
  const { t } = useTranslation("world");
  const showTutorial = useTutorialStore((state) => state.show);
  const switchLabel = useId();
  const { entries, settings, loaded } = useWorldEntries(projectId, module);
  const labels = useWorldLabels(module, settings.customTypes);
  const setEnabled = useWorldStore((state) => state.setEnabled);
  const setCategories = useWorldStore((state) => state.setCategories);
  const setDetailLevel = useWorldStore((state) => state.setDetailLevel);

  const [busy, setBusy] = useState<"enabled" | "categories" | "level" | null>(null);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "settings:world");
  };
  const ModuleIcon = MODULE_ICONS[module];

  async function run(kind: "enabled" | "categories" | "level", action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  function toggleCategory(category: string) {
    const next = settings.categories.includes(category) ? settings.categories.filter((item) => item !== category) : [...settings.categories, category];
    if (next.length === 0) return;
    void run("categories", () => setCategories(projectId, module, next));
  }

  const locked = !loaded || busy !== null;

  return (
    <div className="space-y-8">
      {/* Activation */}
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={labels.text("settings.description")}>{labels.text("settings.title")}</TitleWithInfo>
        </CardHeader>
        <CardContent className={`${cardContentClass} space-y-3`}>
          <div className="flex items-start gap-4 rounded-lg border p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ModuleIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p id={switchLabel} className="text-sm font-medium">
                {labels.text("settings.enable")}
              </p>
              <p className="text-xs leading-5 text-muted-foreground">
                {settings.enabled ? labels.text("settings.enabledHint") : labels.text("settings.disabledHint")}
              </p>
              {!settings.enabled && entries.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">{labels.text("settings.kept", { count: entries.length })}</p>
              )}
              <Button variant="link" size="sm" className="mt-1 h-auto p-0" onClick={() => showTutorial(WORKSPACE_MODULE[module])}>
                {tutorialText("button")}
              </Button>
            </div>
            {busy === "enabled" && <LoadingDots className="mt-1 size-4 text-muted-foreground" aria-hidden="true" />}
            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              aria-labelledby={switchLabel}
              disabled={locked}
              onClick={() => void run("enabled", () => setEnabled(projectId, module, !settings.enabled))}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50",
                settings.enabled ? "bg-primary" : "bg-input",
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 rounded-full bg-background shadow transition-transform",
                  settings.enabled ? "translate-x-5" : "translate-x-0",
                )}
              />
            </button>
          </div>
        </CardContent>
      </Card>

      {settings.enabled && (
        <>
          {/* Ordre commun à tous les modules de fiches. */}
          {/* Niveau de détail */}
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <TitleWithInfo info={t("settings.level.description")}>{t("settings.level.title")}</TitleWithInfo>
            </CardHeader>
            <CardContent className={cardContentClass}>
              <LevelPicker
                namespace="world"
                prefix={`${module}.`}
                value={settings.detailLevel}
                onChange={(level: CharacterDetailLevel) => void run("level", () => setDetailLevel(projectId, module, level))}
                disabled={locked}
              />
            </CardContent>
          </Card>

          <SheetDisplayCard projectId={projectId} module={module} />
          <CustomTypesCard projectId={projectId} module={module} />
          <StatusListCard projectId={projectId} module={module} />

          {/* Propre aux modules du monde : en bas, après les réglages communs. */}
          {/* Catégories */}
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <TitleWithInfo info={labels.text("settings.categories")}>{t("settings.categories.title")}</TitleWithInfo>
            </CardHeader>
            <CardContent className={cardContentClass}>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalogOf(module).categories.map((category) => {
                  const Icon = categoryIcon(module, category);
                  const checked = settings.categories.includes(category);
                  const last = checked && settings.categories.length === 1;

                  return (
                    <label
                      key={category}
                      title={last ? t("settings.categories.lastOne") : undefined}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                        checked ? "border-primary/50 bg-primary/5" : "hover:bg-muted/50",
                        (locked || last) && "cursor-not-allowed",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-primary"
                        checked={checked}
                        disabled={locked || last}
                        onChange={() => toggleCategory(category)}
                      />
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md" style={categoryTint(module, category)}>
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{labels.category(category)}</span>
                        <span className="block text-xs leading-5 text-muted-foreground">{labels.categoryDescription(category)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

/** Types ajoutés par l'auteur, chacun dans une catégorie. */
function CustomTypesCard({ projectId, module }: { projectId: string; module: WorldModule }) {
  const { t } = useTranslation("world");
  const { settings, loaded } = useWorldEntries(projectId, module);
  const labels = useWorldLabels(module, settings.customTypes);
  const setCustomTypes = useWorldStore((state) => state.setCustomTypes);
  const categories = catalogOf(module).categories;

  const [name, setName] = useState("");
  const [category, setCategory] = useState(settings.categories[0] ?? categories[0]);
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "settings:world");
  };
  const types = settings.customTypes;

  async function save(next: Array<{ name: string; category: string; id?: string }>) {
    setBusy(true);
    setError(null);
    try {
      await setCustomTypes(projectId, module, next);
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
    if (value && (await save([...types, { name: value, category }]))) setName("");
  }

  const damaged = settings.damaged?.includes("customTypes") ?? false;
  const locked = !loaded || busy || damaged;

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={labels.text("settings.types")}>{t("settings.types.title")}</TitleWithInfo>
      </CardHeader>
      {/* Barre d'ajout en haut : elle ne bouge pas quand la liste grandit. */}
      <CardContent className={`${cardContentClass} space-y-5`}>
        {damaged && <UnreadableNotice />}
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_auto]">
          <Input
            value={name}
            maxLength={60}
            placeholder={labels.text("settings.typePlaceholder")}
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
            onChange={(e) => setCategory(e.target.value)}
            className={cn(fieldClass, "h-9")}
          >
            {categories.map((item) => (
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

        {damaged ? null : types.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("settings.types.empty")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {types.map((item) => {
              const Icon = categoryIcon(module, item.category);
              return (
                <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md" style={categoryTint(module, item.category)}>
                    <Icon className="size-3.5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{labels.category(item.category)}</span>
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
  );
}

/** Liste des statuts : valeurs retirables, champ pour en ajouter. */
function StatusListCard({ projectId, module }: { projectId: string; module: WorldModule }) {
  const { t } = useTranslation("world");
  const { settings, loaded } = useWorldEntries(projectId, module);
  const labels = useWorldLabels(module, settings.customTypes);
  const setStatusList = useWorldStore((state) => state.setStatusList);

  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "settings:world");
  };

  const values = statusValues(module, settings.lists);
  const customized = settings.lists.status !== undefined;

  async function save(next: string[] | null) {
    setBusy(true);
    setError(null);
    try {
      await setStatusList(projectId, module, next);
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
