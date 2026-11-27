import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isFilled, useLinkedNames } from "@/components/common/SheetSummary";
import { SheetDock, useCompactFields, type DockSection, type DockTab } from "@/components/common/SheetDock";
import { SheetReading, type ReadingRow } from "@/components/common/SheetReading";
import {
  BookOpen,
  ChevronRight,
  EyeOff,
  Fingerprint,
  Images,
  Repeat2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  LocationFieldInput,
  ParentSelect,
  StatusSelect,
} from "@/components/locations/LocationFields";
import { LocationTypePicker } from "@/components/locations/LocationTypePicker";
import { BannerPicker, TypeBadge } from "@/components/locations/LocationVisuals";
import {
  CATEGORY_ICONS,
  categoryTint,
  typeIcon,
} from "@/components/locations/locationStyle";
import type { LocationLabels } from "@/components/locations/useLocationLabels";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import {
  profileCardClass,
  cardClass,
  cardContentClass,
} from "@/components/workspace/views/PageShell";
import {
  MAX_LOCATION_NAME_LENGTH,
  ancestorsOf,
  categoryFields,
  childrenOf,
  fieldByKey,
  findType,
  hiddenFilledKeys,
  levelHiddenFilledKeys,
  levelParts,
  typeFields,
  type LocationDraft,
  type LocationField,
} from "@/lib/locations";
import { parseList } from "@/lib/characters";
import { cn } from "@/lib/utils";
import type { Location, LocationSettings } from "@/types";
import { InfoTip } from "@/components/common/InfoTip";

export interface BannerControls {
  url: string | null;
  busy?: boolean;
  error?: string | null;
  onPick: (file: File) => void;
  onRemove: () => void;
  /** Clé du cadrage (fiche enregistrée) : un clic sur l'image l'ouvre en grand pour la cadrer, la remplacer ou la retirer. */
  frameKey?: string;
}

interface LocationSheetProps {
  projectId: string;
  draft: LocationDraft;
  onChange: (draft: LocationDraft) => void;
  /** Lieu modifié ; `null` à la création. */
  selfId: string | null;
  locations: Location[];
  settings: LocationSettings;
  labels: LocationLabels;
  /** Message d'erreur du nom (déjà traduit). */
  nameError?: string | null;
  banner: BannerControls;
  /** Galerie (fournie par la vue : enregistrée ou en attente). */
  gallery: ReactNode;
  /** Bloc affiché après les sections (lieux contenus…). */
  extra?: ReactNode;
  /** Boutons sous les sections. */
  footer: ReactNode;
  /** Ouvre la fiche d'un autre lieu (fil d'Ariane). */
  onOpenLocation?: (id: string) => void;
  /** Ouvre les paramètres des types personnalisés. */
  onManageTypes?: () => void;
  disabled?: boolean;
  /**
   * Second affichage (bouton livre de la barre d'onglets, voir `SheetDock`) :
   * la fiche en lecture, un sous-onglet par section et par bloc de liens,
   * et l'inspecteur à droite pour modifier la section affichée.
   */
  preview?: boolean;
  /** Second affichage : boutons du bas de l'inspecteur. */
  inspectorActions?: ReactNode;
  /** Second affichage : blocs de liens, un sous-onglet chacun (à la place de `extra`). */
  linkTabs?: DockTab[];
}

/** Libellé + champ, avec un identifiant commun. */
function Field({
  label,
  wide,
  hint,
  children,
}: {
  label: string;
  wide?: boolean;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  const compact = useCompactFields();

  // Inspecteur : l'intitulé à gauche, le champ à droite (les champs larges dessous).
  if (compact) {
    return (
      <div className={cn(wide ? "space-y-1.5" : "grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3")}>
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id} className="min-w-0 text-[0.8rem] font-normal text-muted-foreground [overflow-wrap:anywhere]">
            {label}
          </Label>
          {hint && <InfoTip>{hint}</InfoTip>}
        </div>
        <div className="min-w-0">{children(id)}</div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", wide && "@md:col-span-2")}>
      {/* L'aide du champ est derrière un « i », à côté du libellé. */}
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {hint && <InfoTip>{hint}</InfoTip>}
      </div>
      {children(id)}
    </div>
  );
}

/** Section repliable : icône, titre, description, champs sur deux colonnes. */
function Section({
  sectionKey,
  icon,
  title,
  description,
  tint,
  forceOpen,
  children,
}: {
  /** Identifiant mémorisé de l'état replié (commun à toutes les fiches). */
  sectionKey: string;
  icon: LucideIcon;
  title: string;
  description: string;
  tint?: React.CSSProperties;
  /** Déplie la section (ex. erreur à montrer). */
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useCollapsible(`ganis.locationSheet.${sectionKey}.collapsed`);

  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen, setOpen]);

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={icon}
      title={title}
      description={description}
      tint={tint}
      contentClassName={cn(cardContentClass, "grid gap-x-4 gap-y-5 @md:grid-cols-2")}
    >
      {children}
    </CollapsibleCard>
  );
}

/** Galerie du lieu, repliable comme les autres sections. */
function GallerySection({ children }: { children: ReactNode }) {
  const { t } = useTranslation("locations");
  const [open, setOpen] = useCollapsible("ganis.locationSheet.gallery.collapsed");

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Images}
      title={t("sections.gallery.title")}
      description={t("sections.gallery.description")}
    >
      {children}
    </CollapsibleCard>
  );
}

const WIDE_KINDS = new Set(["longText", "tags", "colors"]);

/**
 * Fiche d'un lieu : carte de présentation à gauche (image, nom, type,
 * emplacement), et à droite les sections — identité, champs de la
 * catégorie, champs du type, histoire et notes, images. Sert à la
 * création et à la modification.
 */
export function LocationSheet({
  projectId,
  draft,
  onChange,
  selfId,
  locations,
  settings,
  labels,
  nameError,
  banner,
  gallery,
  extra,
  footer,
  onOpenLocation,
  onManageTypes,
  disabled,
  preview = false,
  inspectorActions,
  linkTabs = [],
}: LocationSheetProps) {
  const { t } = useTranslation("locations");
  const names = useLinkedNames(projectId);
  const [changingType, setChangingType] = useState(false);

  const customTypes = settings.customTypes;
  const category = findType(draft.type, customTypes)?.category;
  const CategoryIcon = category ? CATEGORY_ICONS[category] : typeIcon(draft.type, undefined);
  const TypeIcon = typeIcon(draft.type, category);

  const parts = levelParts(settings.detailLevel);
  const ownFields = parts.category ? categoryFields(category) : [];
  const specificFields = parts.type ? typeFields(draft.type, category) : [];
  const hidden = hiddenFilledKeys(draft.fields, draft.type, category);
  const hiddenByLevel = levelHiddenFilledKeys(draft.fields, draft.type, category, settings.detailLevel);

  // Emplacement : parents connus d'après le brouillon (parent choisi).
  const parent = draft.parentId ? locations.find((item) => item.id === draft.parentId) : undefined;
  const path = parent ? [...ancestorsOf(locations, parent.id), parent] : [];
  const contained = selfId ? childrenOf(locations, selfId).length : 0;

  const set = <K extends keyof LocationDraft>(key: K, value: LocationDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const setField = (key: string, value: string) =>
    onChange({ ...draft, fields: { ...draft.fields, [key]: value } });

  function renderField(field: LocationField | undefined) {
    if (!field) return null;

    return (
      <Field key={field.key} label={labels.field(field.key)} wide={WIDE_KINDS.has(field.kind)}>
        {(id) => (
          <LocationFieldInput
            id={id}
            projectId={projectId}
            field={field}
            value={draft.fields[field.key] ?? ""}
            onChange={(value) => setField(field.key, value)}
            labels={labels}
            locations={locations}
            selfId={selfId}
            disabled={disabled}
          />
        )}
      </Field>
    );
  }

  /** Valeur lisible d'un champ rempli, pour la lecture (second affichage). */
  function readingRow(field: LocationField | undefined): ReadingRow | null {
    if (!field) return null;
    const value = draft.fields[field.key];
    const list = field.kind === "tags" || field.kind === "colors";
    if (!isFilled(value, list)) return null;
    const text = value.trim();
    const label = labels.field(field.key);
    switch (field.kind) {
      case "tags":
        return { key: field.key, label, value: text, kind: "tags" };
      case "colors":
        return { key: field.key, label, value: text, kind: "colors" };
      case "longText":
        return { key: field.key, label, value: text, kind: "long" };
      case "choice":
        return { key: field.key, label, value: labels.option(field.key, text) };
      case "reference":
        return { key: field.key, label, value: names.node(text) };
      case "location":
        return { key: field.key, label, value: names.location(text) };
      case "character":
        return { key: field.key, label, value: names.character(text) };
      default:
        return { key: field.key, label, value: text };
    }
  }
  const readingRows = (fields: Array<LocationField | undefined>) => fields.map(readingRow).filter((row): row is ReadingRow => row !== null);
  const parentLabel = t("form.parent");
  const pathText = path.length ? path.map((item) => item.name).join(" › ") : t("profile.topLevel");
  const fieldOf = fieldByKey;
  /** Champs de l'identité (formulaire et inspecteur). */
  const identityBody = (
    <>
      <Field label={t("form.name")} wide>
        {(id) => (
          <div className="space-y-2">
            <Input
              id={id}
              value={draft.name}
              maxLength={MAX_LOCATION_NAME_LENGTH}
              placeholder={t("form.namePlaceholder")}
              aria-invalid={nameError ? true : undefined}
              disabled={disabled}
              onChange={(e) => set("name", e.target.value)}
            />
            {nameError && (
              <p role="alert" className="text-sm text-destructive">
                {nameError}
              </p>
            )}
          </div>
        )}
      </Field>

      <Field label={t("form.type")}>
        {(id) => (
          <div className="flex h-9 items-center justify-between gap-2 rounded-md border border-input bg-background pr-1 pl-2">
            <span id={id} className="inline-flex min-w-0 items-center gap-2 text-sm">
              <TypeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{labels.type(draft.type)}</span>
            </span>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={disabled}
              onClick={() => setChangingType(true)}
            >
              <Repeat2 />
              {t("picker.change")}
            </Button>
          </div>
        )}
      </Field>

      <Field label={t("form.status")}>
        {(id) => (
          <StatusSelect
            id={id}
            projectId={projectId}
            value={draft.status}
            onChange={(value) => set("status", value)}
            settings={settings}
            labels={labels}
            disabled={disabled}
          />
        )}
      </Field>

      <Field label={t("form.parent")} wide hint={t("form.parentHint")}>
        {(id) => (
          <ParentSelect
            id={id}
            value={draft.parentId}
            onChange={(value) => set("parentId", value)}
            locations={locations}
            selfId={selfId}
            disabled={disabled}
          />
        )}
      </Field>

      {parts.identity.map((key) => renderField(fieldByKey(key)))}
    </>
  );

  /** Champs remplis cachés (autre type, niveau de détail) : signalés sous les sections. */
  const hiddenNotes = (
    <>
    {hidden.length > 0 && (
      <div className="flex gap-3 rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm">
        <EyeOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium">{t("sections.hidden.title")}</p>
          <p className="text-muted-foreground">{t("sections.hidden.description")}</p>
          <p className="text-muted-foreground">
            {t("sections.hidden.list", { fields: hidden.map(labels.field).join(", ") })}
          </p>
        </div>
      </div>
    )}

    {hiddenByLevel.length > 0 && (
      <div className="flex gap-3 rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm">
        <EyeOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium">{t("sections.hiddenByLevel.title")}</p>
          <p className="text-muted-foreground">
            {t("sections.hiddenByLevel.description", { fields: hiddenByLevel.map(labels.field).join(", ") })}
          </p>
        </div>
      </div>
    )}
    </>
  );

  /** Changer de type (formulaire et inspecteur). */
  const typeDialog = (
    <Dialog open={changingType} onOpenChange={setChangingType} className="max-w-5xl">
      <DialogHeader>
        <DialogTitle>
          {t("picker.changeTitle", { name: draft.name.trim() || t("profile.newLocation") })}
        </DialogTitle>
        <DialogDescription>{t("picker.changeDescription")}</DialogDescription>
      </DialogHeader>

      <div className="mt-4">
        <LocationTypePicker
          value={draft.type}
          customTypes={customTypes}
          labels={labels}
          onManageTypes={
            onManageTypes
              ? () => {
                  setChangingType(false);
                  onManageTypes();
                }
              : undefined
          }
          onSelect={(type) => {
            set("type", type);
            setChangingType(false);
          }}
        />
      </div>
    </Dialog>
  );

  if (preview) {
    const sections: DockSection[] = [
      {
        id: "identity",
        icon: Fingerprint,
        title: t("sections.identity.title"),
        info: t("sections.identity.description"),
        reading: (onEdit) => (
          <SheetReading
            description={isFilled(draft.fields.description) ? draft.fields.description.trim() : null}
            rows={[
              { key: "type", label: t("form.type"), value: labels.type(draft.type) },
              { key: "status", label: t("form.status"), value: labels.status(draft.status) },
              { key: "parent", label: parentLabel, value: pathText },
              ...readingRows(parts.identity.filter((key) => key !== "description").map(fieldOf)),
            ]}
            onEdit={onEdit}
          />
        ),
        form: (
          <>
            {identityBody}
            {hiddenNotes}
          </>
        ),
      },
      ...(category && ownFields.length > 0
        ? [{
            id: "category",
            icon: CategoryIcon,
            title: labels.category(category),
            info: t("sections.category.description"),
            tint: categoryTint(category),
            reading: (onEdit: () => void) => <SheetReading rows={readingRows(ownFields)} onEdit={onEdit} />,
            form: <>{ownFields.map(renderField)}</>,
          }]
        : []),
      ...(specificFields.length > 0
        ? [{
            id: "type",
            icon: TypeIcon,
            title: t("sections.type.title", { type: labels.type(draft.type) }),
            info: t("sections.type.description"),
            tint: categoryTint(category),
            reading: (onEdit: () => void) => <SheetReading rows={readingRows(specificFields)} onEdit={onEdit} />,
            form: <>{specificFields.map(renderField)}</>,
          }]
        : []),
      {
        id: "story",
        icon: BookOpen,
        title: t("sections.story.title"),
        info: t("sections.story.description"),
        reading: (onEdit) => <SheetReading rows={readingRows(parts.story.map(fieldOf))} onEdit={onEdit} />,
        form: <>{parts.story.map((key) => renderField(fieldByKey(key)))}</>,
      },
    ];

    return (
      <>
        <SheetDock
          visual={
          <BannerPicker
            url={banner.url}
            type={draft.type}
            category={category}
            busy={banner.busy}
            error={banner.error}
            disabled={disabled}
            ringColors={parseList(draft.fields.colorPalette)}
            onPick={banner.onPick}
            onRemove={banner.onRemove}
            projectId={projectId}
            frameKey={banner.frameKey}
            name={draft.name}
          />
          }
          name={draft.name.trim() || t("profile.newLocation")}
          nameMuted={!draft.name.trim()}
          subtitle={
            <>
              {parentLabel} : {pathText}
              {contained > 0 && <> · {t("profile.contains", { count: contained })}</>}
            </>
          }
          badges={
          <>
            <TypeBadge type={draft.type} customTypes={customTypes} labels={labels} />
            <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{labels.status(draft.status)}</span>
          </>
          }
          sections={sections}
          tabs={[{ id: "gallery", title: t("sections.gallery.title"), content: gallery }, ...linkTabs]}
          actions={inspectorActions}
          focusSection={nameError ? "identity" : null}
        />
        {typeDialog}
      </>
    );
  }

  return (
    <div className="grid items-start gap-8 @xl:grid-cols-[17rem_minmax(0,1fr)]">
      {/* ================================================================
          CARTE DE PRÉSENTATION
          ================================================================ */}
      <Card className={cn(cardClass, profileCardClass)}>
        <CardContent className="flex flex-col items-center gap-4 px-5 py-5 text-center">
          <div className="w-full">
          <BannerPicker
            tall
            url={banner.url}
            type={draft.type}
            category={category}
            busy={banner.busy}
            error={banner.error}
            disabled={disabled}
            ringColors={parseList(draft.fields.colorPalette)}
            onPick={banner.onPick}
            onRemove={banner.onRemove}
            projectId={projectId}
            frameKey={banner.frameKey}
            name={draft.name}
          />
          </div>

          <div className="w-full min-w-0 space-y-2">
            <p className={cn("break-words text-lg font-semibold", !draft.name.trim() && "text-muted-foreground")}>
              {draft.name.trim() || t("profile.newLocation")}
            </p>

            <div className="flex flex-wrap justify-center gap-1.5">
              <TypeBadge type={draft.type} customTypes={customTypes} labels={labels} />
              <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                {labels.status(draft.status)}
              </span>
            </div>
          </div>

          <div className="w-full space-y-1 text-sm">
            {path.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("profile.topLevel")}</p>
            ) : (
              <nav aria-label={t("form.parent")} className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-xs">
                {path.map((item, index) => (
                  <span key={item.id} className="inline-flex items-center gap-1">
                    {index > 0 && <ChevronRight className="size-3 text-muted-foreground" aria-hidden="true" />}
                    {onOpenLocation ? (
                      <button
                        type="button"
                        onClick={() => onOpenLocation(item.id)}
                        className="rounded text-primary underline-offset-4 hover:underline"
                      >
                        {item.name}
                      </button>
                    ) : (
                      <span>{item.name}</span>
                    )}
                  </span>
                ))}
              </nav>
            )}

            {contained > 0 && (
              <p className="text-xs text-muted-foreground">{t("profile.contains", { count: contained })}</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ================================================================
          SECTIONS
          ================================================================ */}
      <div className="@container min-w-0 space-y-8">
        <Section
          sectionKey="identity"
          forceOpen={Boolean(nameError)}
          icon={Fingerprint}
          title={t("sections.identity.title")}
          description={t("sections.identity.description")}
        >
          {identityBody}
        </Section>

        {category && ownFields.length > 0 && (
          <Section
            sectionKey="category"
            icon={CategoryIcon}
            title={labels.category(category)}
            description={t("sections.category.description")}
            tint={categoryTint(category)}
          >
            {ownFields.map(renderField)}
          </Section>
        )}

        {specificFields.length > 0 && (
          <Section
            sectionKey="type"
            icon={TypeIcon}
            title={t("sections.type.title", { type: labels.type(draft.type) })}
            description={t("sections.type.description")}
            tint={categoryTint(category)}
          >
            {specificFields.map(renderField)}
          </Section>
        )}

        <Section
          sectionKey="story"
          icon={BookOpen}
          title={t("sections.story.title")}
          description={t("sections.story.description")}
        >
          {parts.story.map((key) => renderField(fieldByKey(key)))}
        </Section>

        <GallerySection>{gallery}</GallerySection>

        {hiddenNotes}

        {extra}

        {footer}
      </div>

      {typeDialog}
    </div>
  );
}
