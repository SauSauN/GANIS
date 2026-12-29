import { UnreadableSheet } from "@/components/common/UnreadableSheet";
import { CoherenceFactsCard } from "@/components/coherence/CoherenceFactsCard";
import { SheetSaveButton } from "@/components/common/SheetSaveButton";
import { LinkedBoardsCard } from "@/components/boards/LinkedBoardsCard";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { VersionsButton } from "@/components/history/VersionsDialog";
import { portraitFrameKey } from "@/lib/imageFrame";
import { useTranslation } from "react-i18next";
import { MapPinOff, Network, Plus, Trash2 } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LocationGallery } from "@/components/locations/LocationGallery";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { UniverseLinksCard } from "@/components/links/UniverseLinksCard";
import { LinkList, LinkRow } from "@/components/links/LinkRow";
import { StoryLinksCard } from "@/components/structure/StoryLinksCard";
import { PlotInStoryCard } from "@/components/plot/PlotInStoryCard";
import { useSheetDisplay } from "@/stores/sheetDisplayStore";
import { LocationSheet } from "@/components/locations/LocationSheet";
import { LocationThumb } from "@/components/locations/LocationVisuals";
import { useLocationLabels } from "@/components/locations/useLocationLabels";
import { PageShell, cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import {
  LOCATION_SETTINGS_TAB,
  MAX_LOCATION_NAME_LENGTH,
  childrenOf,
  draftFromLocation,
  locationNameError,
  locationTabId,
  sameLocationDraft,
  toLocationInput,
  type LocationDraft,
} from "@/lib/locations";
import { GALLERY_MAX_SIDE, PortraitError, preparePortrait } from "@/lib/portraitImage";
import { useUnsavedChanges } from "@/lib/unsavedChanges";
import { useLocationImageUrl, useLocationStore, useProjectLocation, useProjectLocations } from "@/stores/locationStore";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import { useSheetPreview } from "@/stores/sheetPreviewStore";
import { DockShell } from "@/components/common/SheetDock";
import { SkeletonSheet } from "@/components/ui/skeleton";
import { loose } from "@/i18n/loose";

interface LocationEditViewProps {
  projectId: string;
  locationId: string;
  /** Ferme l'onglet de la fiche (après suppression). */
  onClose: () => void;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Fiche d'un lieu, dans son propre onglet. Les modifications passent par
 * « Enregistrer » (ou l'enregistrement automatique s'il est activé) ;
 * l'image principale et la galerie sont enregistrées dès qu'on les change.
 */
export function LocationEditView({ projectId, locationId, onClose, onOpenFeature }: LocationEditViewProps) {
  const { t } = useTranslation(["locations", "common", "characters", "errors"]);
  const sheetDisplay = useSheetDisplay(projectId, "location");

  const { locations, settings, loaded, error: loadError, reload } = useProjectLocations(projectId);
  const location = useProjectLocation(projectId, locationId);
  /** Aperçu (bouton livre / crayon de la barre d'onglets) : l'essentiel à la place du formulaire. */
  const preview = useSheetPreview(locationTabId(locationId));
  const imageUrl = useLocationImageUrl(projectId, location);
  const labels = useLocationLabels(settings.customTypes);

  const updateLocation = useLocationStore((state) => state.updateLocation);
  const deleteLocation = useLocationStore((state) => state.deleteLocation);
  const setPortrait = useLocationStore((state) => state.setPortrait);
  const removePortrait = useLocationStore((state) => state.removePortrait);
  const setCreatePreset = useLocationStore((state) => state.setCreatePreset);

  const [childrenOpen, setChildrenOpen] = useCollapsible("ganis.locationSheet.children.collapsed");

  // Champs illisibles : pas de brouillon, donc rien à enregistrer par-dessus.
  const base = useMemo(() => (location && !location.damaged ? draftFromLocation(location) : null), [location]);

  const [draft, setDraft] = useState<LocationDraft | null>(null);
  const [showNameError, setShowNameError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const dirty = draft !== null && base !== null && !sameLocationDraft(draft, base);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (base && draftRef.current === null) {
      setDraft(base);
    }
  }, [base]);

  const nameProblem = draft ? locationNameError(draft.name) : null;

  async function save(): Promise<boolean> {
    if (!draft) return true;

    if (nameProblem) {
      setShowNameError(true);
      return false;
    }

    setSaving(true);

    try {
      await updateLocation(projectId, locationId, toLocationInput(draft));
      setShowNameError(false);
      notifySaved(t("edit.saved"), `location:${locationId}`);
      return true;
    } catch (e) {
      notifyError(errorText(e), `location:${locationId}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  useUnsavedChanges({
    dirty,
    save,
    revision: draft ? JSON.stringify(draft) : null,
  });

  async function pickBanner(file: File) {
    setBannerBusy(true);
    setBannerError(null);

    try {
      const { data } = await preparePortrait(file, GALLERY_MAX_SIDE);
      await setPortrait(projectId, locationId, data);
    } catch (e) {
      setBannerError(e instanceof PortraitError ? t(`characters:portrait.errors.${e.code}`) : errorText(e));
    } finally {
      setBannerBusy(false);
    }
  }

  async function dropBanner() {
    setBannerBusy(true);
    setBannerError(null);

    try {
      await removePortrait(projectId, locationId);
    } catch (e) {
      setBannerError(errorText(e));
    } finally {
      setBannerBusy(false);
    }
  }

  async function onDelete() {
    setDeleting(true);
    setDeleteError(null);

    try {
      await deleteLocation(projectId, locationId);
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      setDeleteError(errorText(e));
    } finally {
      setDeleting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save();
  }

  function addInside() {
    setCreatePreset({ parentId: locationId });
    onOpenFeature("locations.create");
  }

  // ---------------------------------------------------------------------------
  // Chargement, lieu introuvable
  // ---------------------------------------------------------------------------

  if (location?.damaged) {
    return <UnreadableSheet projectId={projectId} kind="location" itemId={locationId} name={location.name} />;
  }

  if (!location || !draft) {
    const missing = loaded && !location;

    return (
      <PageShell title={t("tab.fallback")}>
        {missing ? (
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <CardTitle className="flex items-center gap-2">
                <MapPinOff className="size-5 text-muted-foreground" aria-hidden="true" />
                {t("edit.notFound.title")}
              </CardTitle>
              <CardDescription>{t("edit.notFound.description")}</CardDescription>
            </CardHeader>
            <CardContent className={cardContentClass}>
              <Button variant="outline" onClick={onClose}>
                {t("edit.notFound.close")}
              </Button>
            </CardContent>
          </Card>
        ) : loadError ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              {loadError}
            </p>
            <Button variant="outline" onClick={() => void reload()}>
              {t("list.retry")}
            </Button>
          </div>
        ) : (
          <SkeletonSheet label={t("edit.loading")} profile="banner" />
        )}
      </PageShell>
    );
  }

  const children = childrenOf(locations, location.id);
  const parent = location.parentId ? locations.find((item) => item.id === location.parentId) : undefined;

  const childrenCard = (
    <CollapsibleCard
      open={childrenOpen}
      onOpenChange={setChildrenOpen}
      icon={Network}
      title={t("sections.children.title")}
      description={t("sections.children.description", { name: location.name })}
      count={children.length}
      actions={
        <Button type="button" onClick={addInside} disabled={deleting}>
          <Plus />
          <span className="hidden sm:inline">{t("sections.children.add")}</span>
        </Button>
      }
    >
      {children.length === 0 ? (
        // Rien de rattaché : un encadré clair plutôt qu'une ligne perdue.
        <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
          <Network className="mx-auto mb-2 size-6 opacity-40" aria-hidden="true" />
          {t("sections.children.empty")}
        </div>
      ) : (
        // Même présentation que « Liens avec l'univers » : une ligne par
        // lieu contenu, cliquable sur toute sa largeur.
        <LinkList>
          {children.map((child) => (
            <LinkRow
              key={child.id}
              thumb={<LocationThumb projectId={projectId} location={child} customTypes={settings.customTypes} size="sm" />}
              name={child.name}
              onOpen={() => onOpenFeature(locationTabId(child.id))}
              badge={labels.type(child.type)}
            />
          ))}
        </LinkList>
      )}
    </CollapsibleCard>
  );

  const saveButtons = (
    <>
      <SheetSaveButton dirty={dirty} saving={saving} />

      {dirty && (
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={() => {
            setDraft(base);
            setShowNameError(false);
          }}
        >
          {t("common:actions.cancel")}
        </Button>
      )}
    </>
  );

  /** Versions et suppression : sous les sections (formulaire) ou en bas de l'inspecteur. */
  const sheetActions = (
    <>
      <VersionsButton className="ml-auto" projectId={projectId} kind="location" itemId={locationId} name={location?.name ?? ""} />

      <Button
        type="button"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        disabled={saving || deleting}
        onClick={() => {
          setDeleteError(null);
          setConfirmDelete(true);
        }}
      >
        <Trash2 />
        {t("edit.delete")}
      </Button>
    </>
  );

  /**
   * Inspecteur : Versions et Supprimer en icônes, côte à côte (séparées par
   * un trait), à droite d'« Enregistrer », sur la même ligne.
   */
  const inspectorTools = (
    <div className="ml-auto flex items-center gap-1">
      <VersionsButton iconOnly projectId={projectId} kind="location" itemId={locationId} name={location?.name ?? ""} />
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-destructive hover:text-destructive"
        title={t("edit.delete")}
        aria-label={t("edit.delete")}
        disabled={saving || deleting}
        onClick={() => {
          setDeleteError(null);
          setConfirmDelete(true);
        }}
      >
        <Trash2 />
      </Button>
    </div>
  );

  /**
   * Blocs de liens, chacun à part : l'univers, les planches, la trame, le
   * récit (ces deux-là masquables dans les paramètres), les fiches
   * contenues. Formulaire : des cartes l'une sous l'autre ; second
   * affichage : un sous-onglet chacun.
   */
  const tr = loose(t);
  const linkTabs = [
    {
      id: "universe",
      title: tr("world:universe.title"),
      content: <UniverseLinksCard projectId={projectId} self={{ kind: "location", id: location.id }} onOpenFeature={onOpenFeature} />,
    },
    {
      id: "boards",
      title: tr("workspaceHome:boards.links.cardTitle"),
      content: <LinkedBoardsCard projectId={projectId} target={{ kind: "location", id: location.id }} name={location.name} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showPlot
      ? [
          {
            id: "plot",
            title: tr("plot:inStory.title"),
            content: (
              <PlotInStoryCard projectId={projectId} target={{ type: "location", id: location.id }} name={location.name} onOpenFeature={onOpenFeature} />
            ),
          },
        ]
      : []),
    {
      id: "coherence",
      title: tr("coherence:facts.title"),
      content: <CoherenceFactsCard projectId={projectId} target={{ kind: "location", id: location.id }} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showStory
      ? [
          {
            id: "story",
            title: tr("structure:story.title"),
            content: (
              <StoryLinksCard
                projectId={projectId}
                side={"location"}
                id={location.id}
                firstAppearance={location.fields.firstAppearance}
                onOpenFeature={onOpenFeature}
              />
            ),
          },
        ]
      : []),
    ...(childrenCard ? [{ id: "children", title: t("sections.children.title"), content: childrenCard }] : []),
  ];

  // Second affichage (bouton livre) : lecture et inspecteur sur toute la
  // hauteur de l'onglet, l'inspecteur collé au bord droit.
  const Shell = preview ? DockShell : PageShell;

  return (
    <Shell>
      <form onSubmit={onSubmit} noValidate className={preview ? "contents" : undefined}>
        <LocationSheet
          projectId={projectId}
          preview={preview}
          draft={draft}
          onChange={setDraft}
          selfId={location.id}
          locations={locations}
          settings={settings}
          labels={labels}
          // Pas désactivée pendant un enregistrement automatique : le champ
          // en cours de saisie perdrait le focus.
          disabled={deleting}
          nameError={
            showNameError && nameProblem
              ? t(`errors:location.${nameProblem}` as "errors:location.nameRequired", {
                  max: MAX_LOCATION_NAME_LENGTH,
                })
              : null
          }
          banner={{
            url: imageUrl,
            busy: bannerBusy,
            error: bannerError,
            onPick: (file) => void pickBanner(file),
            onRemove: () => void dropBanner(),
            frameKey: portraitFrameKey("location", location.id),
          }}
          gallery={<LocationGallery label={t("sections.gallery.title")} projectId={projectId} locationId={location.id} disabled={deleting} />}
          extra={
            <>
              {linkTabs.map((tab) => (
                <Fragment key={tab.id}>{tab.content}</Fragment>
              ))}
            </>
          }
          linkTabs={linkTabs}
          inspectorActions={
            <>
              {saveButtons}
              {inspectorTools}
            </>
          }
          onOpenLocation={(id) => onOpenFeature(locationTabId(id))}
          onManageTypes={() => onOpenFeature(LOCATION_SETTINGS_TAB)}
          footer={
            <div className="flex min-h-10 flex-wrap items-center gap-4">
              {saveButtons}
              {sheetActions}
            </div>
          }
        />
      </form>

      <Dialog role="alertdialog" open={confirmDelete} onOpenChange={(open) => !open && !deleting && setConfirmDelete(false)}>
        <DialogHeader>
          <DialogTitle>{t("edit.deleteTitle", { name: location.name })}</DialogTitle>
          <DialogDescription>
            {t("edit.deleteDescription")}
            {children.length > 0 && (
              <>
                {" "}
                {parent ? t("edit.deleteChildrenUp", { count: children.length, parent: parent.name }) : t("edit.deleteChildrenTop", { count: children.length })}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {deleteError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {deleteError}
          </p>
        )}

        <DialogFooter className="mt-6 gap-2">
          <Button variant="ghost" disabled={deleting} onClick={() => setConfirmDelete(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button variant="destructive" disabled={deleting} onClick={() => void onDelete()}>
            {deleting && <LoadingDots />}
            {t("edit.deleteConfirm")}
          </Button>
        </DialogFooter>
      </Dialog>
    </Shell>
  );
}
