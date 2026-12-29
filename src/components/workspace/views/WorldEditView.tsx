import { CoherenceFactsCard } from "@/components/coherence/CoherenceFactsCard";
import { SheetSaveButton } from "@/components/common/SheetSaveButton";
import { UnreadableSheet } from "@/components/common/UnreadableSheet";
import { LinkedBoardsCard } from "@/components/boards/LinkedBoardsCard";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { portraitFrameKey } from "@/lib/imageFrame";
import { FolderTree, PackageX, Plus, Trash2 } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { VersionsButton } from "@/components/history/VersionsDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { PageShell, cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import { WorldDisabledNotice } from "@/components/workspace/views/WorldListView";
import { WorldGallery } from "@/components/world/WorldGallery";
import { UniverseLinksCard } from "@/components/links/UniverseLinksCard";
import { LinkList, LinkRow } from "@/components/links/LinkRow";
import { PlotInStoryCard } from "@/components/plot/PlotInStoryCard";
import { StoryLinksCard } from "@/components/structure/StoryLinksCard";
import { useSheetDisplay } from "@/stores/sheetDisplayStore";
import { WorldSheet } from "@/components/world/WorldSheet";
import { WorldThumb } from "@/components/world/WorldVisuals";
import { useWorldLabels } from "@/components/world/useWorldLabels";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import { useSheetPreview } from "@/stores/sheetPreviewStore";
import { DockShell } from "@/components/common/SheetDock";
import { GALLERY_MAX_SIDE, PortraitError, preparePortrait } from "@/lib/portraitImage";
import { useUnsavedChanges } from "@/lib/unsavedChanges";
import {
  MAX_WORLD_NAME_LENGTH,
  childrenOf,
  createFeatureOf,
  draftFromEntry,
  hasNature,
  sameWorldDraft,
  toWorldInput,
  worldNameError,
  worldSettingsTab,
  worldTabId,
  type WorldDraft,
} from "@/lib/world";
import { useWorldEntries, useWorldEntry, useWorldImageUrl, useWorldStore } from "@/stores/worldStore";
import type { WorldModule } from "@/types";
import { SkeletonSheet } from "@/components/ui/skeleton";
import { loose } from "@/i18n/loose";

/**
 * Fiche d'un objet ou d'une espèce, dans son propre onglet. Les
 * modifications passent par « Enregistrer » (ou l'enregistrement
 * automatique) ; l'image principale et la galerie sont enregistrées dès
 * qu'on les change.
 */
export function WorldEditView({
  projectId,
  module,
  entryId,
  onClose,
  onOpenFeature,
}: {
  projectId: string;
  module: WorldModule;
  entryId: string;
  onClose: () => void;
  onOpenFeature: (featureId: string) => void;
}) {
  const { t } = useTranslation(["world", "common", "characters"]);
  const sheetDisplay = useSheetDisplay(projectId, module);
  /** Aperçu (bouton livre / crayon de la barre d'onglets) : l'essentiel à la place du formulaire. */
  const preview = useSheetPreview(worldTabId(module, entryId));
  const { entries, settings, loaded, error: loadError, reload } = useWorldEntries(projectId, module);
  const entry = useWorldEntry(projectId, module, entryId);
  const imageUrl = useWorldImageUrl(projectId, module, entry);
  const labels = useWorldLabels(module, settings.customTypes);

  const updateEntry = useWorldStore((state) => state.updateEntry);
  const deleteEntry = useWorldStore((state) => state.deleteEntry);
  const setPortrait = useWorldStore((state) => state.setPortrait);
  const removePortrait = useWorldStore((state) => state.removePortrait);
  const setCreatePreset = useWorldStore((state) => state.setCreatePreset);

  const [childrenOpen, setChildrenOpen] = useCollapsible(`ganis.worldSheet.${module}.children.collapsed`);
  // Champs illisibles : pas de brouillon, donc rien à enregistrer par-dessus.
  const base = useMemo(() => (entry && !entry.damaged ? draftFromEntry(entry) : null), [entry]);

  const [draft, setDraft] = useState<WorldDraft | null>(null);
  const [showNameError, setShowNameError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const dirty = draft !== null && base !== null && !sameWorldDraft(module, draft, base);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (base && draftRef.current === null) setDraft(base);
  }, [base]);

  const nameProblem = draft ? worldNameError(draft.name) : null;

  async function save(): Promise<boolean> {
    if (!draft) return true;
    if (nameProblem) {
      setShowNameError(true);
      return false;
    }

    setSaving(true);
    try {
      await updateEntry(projectId, module, entryId, toWorldInput(module, draft));
      setShowNameError(false);
      notifySaved(t("edit.saved"), `world:${entryId}`);
      return true;
    } catch (e) {
      notifyError(errorText(e), `world:${entryId}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  useUnsavedChanges({ dirty, save, revision: draft ? JSON.stringify(draft) : null });

  async function pickBanner(file: File) {
    setBannerBusy(true);
    setBannerError(null);
    try {
      const { data } = await preparePortrait(file, GALLERY_MAX_SIDE);
      await setPortrait(projectId, module, entryId, data);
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
      await removePortrait(projectId, module, entryId);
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
      await deleteEntry(projectId, module, entryId);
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

  if (entry?.damaged) {
    return <UnreadableSheet projectId={projectId} kind={module} itemId={entryId} name={entry.name} />;
  }

  if (!entry || !draft) {
    const missing = loaded && !entry;
    return (
      <PageShell title={t("tab.fallback")}>
        {missing ? (
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <CardTitle className="flex items-center gap-2">
                <PackageX className="size-5 text-muted-foreground" aria-hidden="true" />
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

  if (!settings.enabled) {
    return <WorldDisabledNotice module={module} title={entry.name} onOpenFeature={onOpenFeature} />;
  }

  const children = childrenOf(entries, entry.id);
  const parent = entry.parentId ? entries.find((item) => item.id === entry.parentId) : undefined;
  // Seule une espèce (ou un objet) regroupe d'autres fiches.
  const canContain = !hasNature(module) || entry.nature === "species";

  function addInside() {
    setCreatePreset(module, { parentId: entryId, nature: "individual" });
    onOpenFeature(createFeatureOf(module));
  }

  const childrenCard = (canContain || children.length > 0) && (
    <CollapsibleCard
      open={childrenOpen}
      onOpenChange={setChildrenOpen}
      icon={FolderTree}
      title={labels.text("children.title")}
      description={labels.text("children.description", { name: entry.name })}
      count={children.length}
      actions={
        canContain ? (
          <Button type="button" onClick={addInside} disabled={deleting}>
            <Plus />
            <span className="hidden sm:inline">{labels.text("children.add")}</span>
          </Button>
        ) : undefined
      }
    >
      {children.length === 0 ? (
        // Rien de rattaché : un encadré clair plutôt qu'une ligne perdue.
        <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
          <FolderTree className="mx-auto mb-2 size-6 opacity-40" aria-hidden="true" />
          {labels.text("children.empty")}
        </div>
      ) : (
        // Même présentation que « Liens avec l'univers ».
        <LinkList>
          {children.map((child) => (
            <LinkRow
              key={child.id}
              thumb={<WorldThumb projectId={projectId} module={module} entry={child} customTypes={settings.customTypes} size="sm" />}
              name={child.name}
              onOpen={() => onOpenFeature(worldTabId(module, child.id))}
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
      <VersionsButton className="ml-auto" projectId={projectId} kind={module} itemId={entryId} name={entry.name} />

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
      <VersionsButton iconOnly projectId={projectId} kind={module} itemId={entryId} name={entry.name} />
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
      content: <UniverseLinksCard projectId={projectId} self={{ kind: module, id: entry.id }} onOpenFeature={onOpenFeature} />,
    },
    {
      id: "boards",
      title: tr("workspaceHome:boards.links.cardTitle"),
      content: <LinkedBoardsCard projectId={projectId} target={{ kind: module, id: entry.id }} name={entry.name} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showPlot
      ? [
          {
            id: "plot",
            title: tr("plot:inStory.title"),
            content: <PlotInStoryCard projectId={projectId} target={{ type: module, id: entry.id }} name={entry.name} onOpenFeature={onOpenFeature} />,
          },
        ]
      : []),
    {
      id: "coherence",
      title: tr("coherence:facts.title"),
      content: <CoherenceFactsCard projectId={projectId} target={{ kind: module, id: entry.id }} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showStory
      ? [
          {
            id: "story",
            title: tr("structure:story.title"),
            content: (
              <StoryLinksCard projectId={projectId} side={module} id={entry.id} firstAppearance={entry.fields.firstAppearance} onOpenFeature={onOpenFeature} />
            ),
          },
        ]
      : []),
    ...(childrenCard ? [{ id: "children", title: labels.text("children.title"), content: childrenCard }] : []),
  ];

  // Second affichage (bouton livre) : lecture et inspecteur sur toute la
  // hauteur de l'onglet, l'inspecteur collé au bord droit.
  const Shell = preview ? DockShell : PageShell;

  return (
    <Shell>
      <form onSubmit={onSubmit} noValidate className={preview ? "contents" : undefined}>
        <WorldSheet
          projectId={projectId}
          module={module}
          preview={preview}
          draft={draft}
          onChange={setDraft}
          selfId={entry.id}
          entries={entries}
          settings={settings}
          labels={labels}
          disabled={deleting}
          nameError={showNameError && nameProblem ? t(`world:errors.${nameProblem}`, { max: MAX_WORLD_NAME_LENGTH }) : null}
          banner={{
            url: imageUrl,
            busy: bannerBusy,
            error: bannerError,
            onPick: (file) => void pickBanner(file),
            onRemove: () => void dropBanner(),
            frameKey: portraitFrameKey(module, entry.id),
          }}
          gallery={<WorldGallery label={t("sections.gallery.title")} projectId={projectId} module={module} entryId={entry.id} disabled={deleting} />}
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
          onOpenEntry={(id) => onOpenFeature(worldTabId(module, id))}
          onManage={() => onOpenFeature(worldSettingsTab(module))}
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
          <DialogTitle>{t("edit.deleteTitle", { name: entry.name })}</DialogTitle>
          <DialogDescription>
            {t("edit.deleteDescription")}
            {children.length > 0 && (
              <>
                {" "}
                {parent ? t("edit.deleteChildrenUp", { count: children.length, parent: parent.name }) : t("edit.deleteChildrenTop", { count: children.length })}
              </>
            )}
            {entry.characterId && <> {t("edit.deleteKeepsCharacter")}</>}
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
