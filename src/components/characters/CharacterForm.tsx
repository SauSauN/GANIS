import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Brain, ChevronDown, Eye, Fingerprint, WandSparkles, type LucideIcon } from "lucide-react";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { useProjectCharacters } from "@/stores/characterStore";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SectionReading } from "@/components/characters/SectionReading";
import { SheetDock, type DockSection } from "@/components/common/SheetDock";
import { Label } from "@/components/ui/label";
import { PortraitPicker } from "@/components/characters/PortraitPicker";
import { PlaceField } from "@/components/locations/PlaceField";
import {
  ChoiceField,
  ColorsField,
  ReferenceField,
  TagsField,
  useListLabel,
} from "@/components/characters/fields/SpecialFields";
import {
  profileCardClass,
  profileImageClass,
  cardClass,
  cardContentClass,
  cardHeaderClass,
  fieldClass,
} from "@/components/workspace/views/PageShell";
import { SheetProgress } from "@/components/common/SheetProgress";
import {
  MAX_NAME_LENGTH,
  fieldsOfLevel,
  fullName,
  levelProgress,
  levelsUpTo,
  parseList,
  POWER_FIELDS,
  type CharacterDraft,
  type CharacterField,
} from "@/lib/characters";
import { cn } from "@/lib/utils";
import type { CharacterDetailLevel } from "@/types";
import { InfoTip } from "@/components/common/InfoTip";

export interface PortraitControls {
  /** Clé de couleur des initiales (identifiant du personnage, ou provisoire). */
  colorKey: string;
  url: string | null;
  busy?: boolean;
  error?: string | null;
  onPick: (file: File) => void;
  onRemove: () => void;
  /** Clé du cadrage (fiche enregistrée) : un clic sur l'image l'ouvre en grand pour la cadrer, la remplacer ou la retirer. */
  frameKey?: string;
}

interface CharacterSheetProps {
  projectId: string;
  draft: CharacterDraft;
  onChange: (draft: CharacterDraft) => void;
  /** Niveau de détail des fiches du projet. */
  level: CharacterDetailLevel;
  /** Message d'erreur du prénom / nom (déjà traduit). */
  nameError?: string | null;
  portrait: PortraitControls;
  /** Galerie de références (niveau 2), fournie par la vue. */
  gallery: ReactNode;
  /** Nombre d'images de la galerie (progression). */
  galleryCount: number;
  /** Boutons sous les sections. */
  footer: ReactNode;
  disabled?: boolean;
  /**
   * Second affichage (bouton livre de la barre d'onglets) : la fiche en
   * lecture, un sous-onglet par section (identité, apparence, personnalité,
   * pouvoirs, liens), et à droite l'inspecteur, un panneau ouvrable et
   * fermable où chaque section se modifie. La vue l'affiche sur toute la
   * hauteur de l'onglet (pas dans `PageShell`).
   */
  preview?: boolean;
  /** Boutons du bas de l'inspecteur (enregistrer, versions, supprimer), second affichage. */
  inspectorActions?: ReactNode;
  /**
   * Second affichage : chaque bloc de liens (univers, planches, trame,
   * récit) dans son propre sous-onglet, après les sections de la fiche.
   */
  linkTabs?: Array<{ id: string; title: string; content: ReactNode }>;
}

const LEVEL_ICONS: Record<CharacterDetailLevel, LucideIcon> = {
  basic: Fingerprint,
  intermediate: Eye,
  advanced: Brain,
};

/** Niveaux repliés, mémorisés sur l'appareil (pour toutes les fiches). */
const COLLAPSED_KEY = "ganis.characterSheet.collapsed";

function loadCollapsed(): Set<CharacterDetailLevel> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? (raw as CharacterDetailLevel[]) : []);
  } catch {
    return new Set();
  }
}

function saveCollapsed(collapsed: Set<CharacterDetailLevel>) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
  } catch {
    // Stockage indisponible : le choix vaut pour cette fiche seulement.
  }
}

/** Champs qui prennent toute la largeur de la section. */
const WIDE_KINDS = new Set(["longText", "tags", "colors"]);
const WIDE_KEYS = new Set([
  "firstAppearance",
  "mainGoal",
  "distinctiveTrait",
  "accessories",
  "beliefs",
  "adversityResponse",
]);

/** Libellé + champ, avec un identifiant commun. */
function Field({
  label,
  wide,
  compact,
  children,
}: {
  label: string;
  wide?: boolean;
  /** Inspecteur : l'intitulé à gauche, le champ à droite (les textes longs dessous). */
  compact?: boolean;
  children: (id: string) => ReactNode;
}) {
  const id = useId();

  if (compact) {
    return (
      <div className={cn(wide ? "space-y-1.5" : "grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3")}>
        <Label htmlFor={id} className="min-w-0 text-[0.8rem] font-normal text-muted-foreground [overflow-wrap:anywhere]">
          {label}
        </Label>
        <div className="min-w-0">{children(id)}</div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", wide && "@md:col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

/**
 * Fiche d'un personnage : carte de profil à gauche (image, nom, rôle,
 * palette, progression), et une section par niveau à droite (identité,
 * apparence, personnalité), jusqu'au niveau du projet. Sert à la
 * création et à la modification.
 */
export function CharacterSheet({
  projectId,
  draft,
  onChange,
  level,
  nameError,
  portrait,
  gallery,
  galleryCount,
  footer,
  disabled,
  preview = false,
  inspectorActions,
  linkTabs = [],
}: CharacterSheetProps) {
  const { t } = useTranslation("characters");
  const listLabel = useListLabel();
  const sectionId = useId();
  const [collapsed, setCollapsed] = useState<Set<CharacterDetailLevel>>(loadCollapsed);
  const { powersEnabled } = useProjectCharacters(projectId);
  const [powersOpen, setPowersOpen] = useCollapsible("ganis.characterPowers.collapsed");
  /** Second affichage : les champs sont rangés dans l'inspecteur, en lignes compactes. */
  const compact = preview;

  function setOpen(level: CharacterDetailLevel, open: boolean) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (open) next.delete(level);
      else next.add(level);
      saveCollapsed(next);
      return next;
    });
  }

  // Nom manquant : l'identité est dépliée (et affichée, second affichage)
  // pour que l'erreur soit visible.
  useEffect(() => {
    if (!nameError) return;
    setOpen("basic", true);
  }, [nameError]);

  /** Déplie un niveau (s'il est replié) et l'amène à l'écran. */
  function goTo(level: CharacterDetailLevel) {
    setOpen(level, true);
    requestAnimationFrame(() =>
      document
        .getElementById(`${sectionId}-${level}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  const levels = levelsUpTo(level);
  const name = fullName(draft);
  const nickname = draft.fields.nickname?.trim();
  const palette = parseList(draft.fields.colorPalette);
  const images = { portrait: portrait.url !== null, gallery: galleryCount };

  const set = <K extends keyof CharacterDraft>(key: K, value: CharacterDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const setField = (key: string, value: string) =>
    onChange({ ...draft, fields: { ...draft.fields, [key]: value } });

  const label = (key: string) => t(`fields.${key}` as "fields.age");

  /** Exemple affiché dans un champ vide (`placeholders.<clé>`), s'il existe. */
  const example = (key: string): string | undefined =>
    (t as unknown as (key: string, options: object) => string)(`placeholders.${key}`, {
      defaultValue: "",
    }) || undefined;

  function renderField(field: CharacterField) {
    const value = draft.fields[field.key] ?? "";
    const change = (next: string) => setField(field.key, next);
    const placeholder = example(field.key);

    return (
      <Field key={field.key} label={label(field.key)} compact={compact} wide={WIDE_KINDS.has(field.kind) || WIDE_KEYS.has(field.key)}>
        {(id) => {
          switch (field.kind) {
            case "choice":
              return (
                <ChoiceField
                  id={id}
                  projectId={projectId}
                  list={field.list!}
                  value={value}
                  onChange={change}
                  allowEmpty
                  disabled={disabled}
                />
              );
            case "reference":
              return (
                <ReferenceField
                  id={id}
                  projectId={projectId}
                  value={value}
                  onChange={change}
                  disabled={disabled}
                />
              );
            case "place":
              return (
                <PlaceField
                  id={id}
                  projectId={projectId}
                  value={value}
                  onChange={change}
                  placeholder={placeholder}
                  maxLength={field.maxLength}
                  disabled={disabled}
                />
              );
            case "tags":
              return (
                <TagsField
                  id={id}
                  value={value}
                  onChange={change}
                  placeholder={placeholder ?? t("placeholders.tags")}
                  disabled={disabled}
                />
              );
            case "colors":
              return <ColorsField id={id} value={value} onChange={change} disabled={disabled} />;
            case "date":
              return (
                <Input
                  id={id}
                  type="date"
                  value={value}
                  disabled={disabled}
                  onChange={(e) => change(e.target.value)}
                />
              );
            case "longText":
              return (
                <textarea
                  id={id}
                  rows={3}
                  value={value}
                  maxLength={field.maxLength}
                  placeholder={placeholder}
                  disabled={disabled}
                  onChange={(e) => change(e.target.value)}
                  className={cn(fieldClass, "resize-y py-2 leading-6 placeholder:text-muted-foreground")}
                />
              );
            default:
              return (
                <Input
                  id={id}
                  value={value}
                  maxLength={field.maxLength}
                  placeholder={placeholder}
                  disabled={disabled}
                  onChange={(e) => change(e.target.value)}
                />
              );
          }
        }}
      </Field>
    );
  }

  /** Champs du niveau 1, dans l'ordre de la fiche. */
  function renderIdentity() {
    const fields = Object.fromEntries(fieldsOfLevel("basic").map((field) => [field.key, field]));
    const pick = (...keys: string[]) => keys.map((key) => renderField(fields[key]));

    return (
      <>
        <div className="space-y-2 @md:col-span-2">
          <p className={cn("text-sm font-medium", compact && "text-[0.8rem] font-normal text-muted-foreground")}>{label("fullName")}</p>
          <div className={cn("grid gap-4", compact ? "gap-2" : "@md:grid-cols-2")}>
            <Input
              aria-label={label("firstName")}
              placeholder={example("firstName")}
              value={draft.firstName}
              maxLength={MAX_NAME_LENGTH}
              aria-invalid={nameError ? true : undefined}
              disabled={disabled}
              onChange={(e) => set("firstName", e.target.value)}
            />
            <Input
              aria-label={label("lastName")}
              placeholder={example("lastName")}
              value={draft.lastName}
              maxLength={MAX_NAME_LENGTH}
              aria-invalid={nameError ? true : undefined}
              disabled={disabled}
              onChange={(e) => set("lastName", e.target.value.toLocaleUpperCase())}
            />
          </div>
          {nameError && (
            <p role="alert" className="text-sm text-destructive">
              {nameError}
            </p>
          )}
        </div>

        {pick("nickname", "age", "birthDate", "gender")}

        <Field label={label("status")} compact={compact}>
          {(id) => (
            <ChoiceField
              id={id}
              projectId={projectId}
              list="status"
              value={draft.status}
              onChange={(value) => set("status", value)}
              disabled={disabled}
            />
          )}
        </Field>

        <Field label={label("role")} compact={compact}>
          {(id) => (
            <ChoiceField
              id={id}
              projectId={projectId}
              list="role"
              value={draft.role}
              onChange={(value) => set("role", value)}
              disabled={disabled}
            />
          )}
        </Field>

        {pick(
          "occupation",
          "origin",
          "firstAppearance",
          "mainGoal",
          "distinctiveTrait",
          "description",
          "notes",
        )}
      </>
    );
  }

  if (preview) {
    /** Sections : un sous-onglet en lecture, ses champs dans l'inspecteur. */
    const sections: DockSection[] = [
      ...levels.map((item): DockSection => {
        const progress = levelProgress(draft, item, images);
        return {
          id: item,
          icon: LEVEL_ICONS[item],
          title: t(`levels.${item}.theme`),
          info: t(`levels.${item}.goal`),
          count: `${progress.filled} / ${progress.total}`,
          reading: (onEdit) => (
            <SectionReading projectId={projectId} draft={draft} sectionId={item} fields={fieldsOfLevel(item)} onEdit={onEdit} />
          ),
          form: (
            <>
              {item === "basic" && renderIdentity()}
              {item === "intermediate" && (
                <>
                  {fieldsOfLevel("intermediate").map(renderField)}
                  {gallery}
                </>
              )}
              {item === "advanced" && fieldsOfLevel("advanced").map(renderField)}
            </>
          ),
        };
      }),
      ...(powersEnabled
        ? [{
            id: "powers",
            icon: WandSparkles,
            title: t("powers.title"),
            info: t("powers.description"),
            reading: (onEdit: () => void) => (
              <SectionReading projectId={projectId} draft={draft} sectionId="powers" fields={POWER_FIELDS} onEdit={onEdit} />
            ),
            form: <>{POWER_FIELDS.map(renderField)}</>,
          }]
        : []),
    ];

    return (
      <SheetDock
        visual={
          <PortraitPicker
            colorKey={portrait.colorKey}
            name={name}
            url={portrait.url}
            busy={portrait.busy}
            error={portrait.error}
            disabled={disabled}
            frame
            ringColors={palette}
            onPick={portrait.onPick}
            onRemove={portrait.onRemove}
            projectId={projectId}
            frameKey={portrait.frameKey}
          />
        }
        name={name || t("profile.newCharacter")}
        nameMuted={!name}
        subtitle={nickname ? <span className="italic">{nickname}</span> : undefined}
        badges={
          <>
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{listLabel("role", draft.role)}</span>
            <span className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">{listLabel("status", draft.status)}</span>
          </>
        }
        sections={sections}
        tabs={linkTabs}
        actions={inspectorActions}
        focusSection={nameError ? "basic" : null}
      />
    );
  }

  return (
    <div className="grid items-start gap-8 @xl:grid-cols-[17rem_minmax(0,1fr)]">
      {/* ================================================================
          CARTE DE PROFIL
          ================================================================ */}
      <Card className={cn(cardClass, profileCardClass)}>
        <CardContent className="flex flex-col items-center gap-4 px-5 py-5 text-center">
          <div className={profileImageClass}>
          <PortraitPicker
            colorKey={portrait.colorKey}
            name={name}
            url={portrait.url}
            busy={portrait.busy}
            error={portrait.error}
            disabled={disabled}
            frame
            ringColors={palette}
            onPick={portrait.onPick}
            onRemove={portrait.onRemove}
            projectId={projectId}
            frameKey={portrait.frameKey}
          />
          </div>

          <div className="w-full min-w-0 space-y-1">
            <p className={cn("break-words text-lg font-semibold", !name && "text-muted-foreground")}>
              {name || t("profile.newCharacter")}
            </p>
            {nickname && <p className="truncate text-sm text-muted-foreground italic">{nickname}</p>}
          </div>

          <div className="flex flex-wrap justify-center gap-1.5">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {listLabel("role", draft.role)}
            </span>
            <span className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
              {listLabel("status", draft.status)}
            </span>
          </div>

          <SheetProgress
            title={t("profile.progress")}
            rows={levels.map((item) => ({
              key: item,
              label: t(`levels.${item}.theme`),
              ...levelProgress(draft, item, images),
              onClick: () => goTo(item),
            }))}
          />
        </CardContent>
      </Card>

      {/* ================================================================
          SECTIONS PAR NIVEAU
          ================================================================ */}
      <div className="@container min-w-0 space-y-8">
        {levels.map((item) => {
          const Icon = LEVEL_ICONS[item];
          const progress = levelProgress(draft, item, images);
          const open = !collapsed.has(item);

          return (
            <Card key={item} id={`${sectionId}-${item}`} className={cn(cardClass, "scroll-mt-4")}>
              {/* En-tête cliquable : replie ou déplie le niveau. */}
              {/* En-tête : le titre replie ou déplie le niveau ; son objectif est
                  derrière le « i » (hors du bouton) ; le reste de l'en-tête
                  replie aussi. */}
              <CardHeader
                className={cn(
                  cardHeaderClass,
                  "flex flex-row items-center gap-2 rounded-t-xl p-0 transition-colors hover:bg-muted/40",
                  !open && "border-b-0",
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`${sectionId}-${item}-content`}
                  title={open ? t("levels.collapse") : t("levels.expand")}
                  onClick={() => setOpen(item, !open)}
                  className="flex min-w-0 items-center gap-4 rounded-tl-xl py-5 pl-6 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <CardTitle className="min-w-0 truncate">{t(`levels.${item}.theme`)}</CardTitle>
                </button>

                <InfoTip>{t(`levels.${item}.goal`)}</InfoTip>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  title={open ? t("levels.collapse") : t("levels.expand")}
                  onClick={() => setOpen(item, !open)}
                  className="flex min-w-4 flex-1 items-center justify-end gap-4 self-stretch rounded-tr-xl py-5 pr-6 pl-2"
                >
                  <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
                    {progress.filled} / {progress.total}
                  </span>
                  <ChevronDown
                    className={cn(
                      "size-5 shrink-0 text-muted-foreground transition-transform duration-300",
                      !open && "-rotate-90",
                    )}
                  />
                </button>
              </CardHeader>

              {/* Repli animé : la hauteur passe de 0 à « auto » (grille 0fr → 1fr). */}
              <div
                id={`${sectionId}-${item}-content`}
                inert={!open}
                className={cn(
                  "grid transition-[grid-template-rows] duration-300 ease-out",
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  <CardContent className={cn(cardContentClass, "grid gap-x-4 gap-y-5 @md:grid-cols-2")}>
                    {item === "basic" && renderIdentity()}
                    {item === "intermediate" && (
                      <>
                        {fieldsOfLevel("intermediate").map(renderField)}
                        {gallery}
                      </>
                    )}
                    {item === "advanced" && fieldsOfLevel("advanced").map(renderField)}
                  </CardContent>
                </div>
              </div>
            </Card>
          );
        })}

        {/* Pouvoirs : hors des niveaux, si l'auteur les a activés pour le projet. */}
        {powersEnabled && (
          <CollapsibleCard
            open={powersOpen}
            onOpenChange={setPowersOpen}
            icon={WandSparkles}
            title={t("powers.title")}
            description={t("powers.description")}
            contentClassName={cn(cardContentClass, "grid gap-x-4 gap-y-5 @md:grid-cols-2")}
          >
            {POWER_FIELDS.map(renderField)}
          </CollapsibleCard>
        )}

        {footer}
      </div>
    </div>
  );
}
