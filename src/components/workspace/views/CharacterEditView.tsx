import { CoherenceFactsCard } from "@/components/coherence/CoherenceFactsCard";
import { SheetSaveButton } from "@/components/common/SheetSaveButton";
import { UnreadableSheet } from "@/components/common/UnreadableSheet";
import { LinkedBoardsCard } from "@/components/boards/LinkedBoardsCard";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { VersionsButton } from "@/components/history/VersionsDialog";
import { portraitFrameKey } from "@/lib/imageFrame";
import { useTranslation } from "react-i18next";
import { Trash2, UserX } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CharacterSheet } from "@/components/characters/CharacterForm";
import { CharacterGallery } from "@/components/characters/fields/GalleryField";
import { UniverseLinksCard } from "@/components/links/UniverseLinksCard";
import { StoryLinksCard } from "@/components/structure/StoryLinksCard";
import { PlotInStoryCard } from "@/components/plot/PlotInStoryCard";
import { useSheetDisplay } from "@/stores/sheetDisplayStore";
import { PageShell, cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import { MAX_NAME_LENGTH, characterTabId, draftFromCharacter, fullName, nameError, sameDraft, toInput, type CharacterDraft } from "@/lib/characters";
import { PortraitError, preparePortrait } from "@/lib/portraitImage";
import { useUnsavedChanges } from "@/lib/unsavedChanges";
import { useCharacterStore, usePortraitUrl, useProjectCharacter, useProjectCharacters } from "@/stores/characterStore";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaved } from "@/lib/notify";
import { useSheetPreview } from "@/stores/sheetPreviewStore";
import { DockShell } from "@/components/common/SheetDock";
import { SkeletonSheet } from "@/components/ui/skeleton";
import { loose } from "@/i18n/loose";

interface CharacterEditViewProps {
  projectId: string;
  characterId: string;
  /** Ferme l'onglet de la fiche (après suppression). */
  onClose: () => void;
  /** Ouvre un autre onglet (graphe des relations…). */
  onOpenFeature: (featureId: string) => void;
}

/**
 * Fiche d'un personnage, dans son propre onglet.
 *
 * Les modifications passent par « Enregistrer » (ou par l'enregistrement
 * automatique, s'il est activé), avec le point ● sur l'onglet tant
 * qu'elles sont en cours. La photo est enregistrée dès qu'elle est choisie
 * ou retirée.
 */
export function CharacterEditView({ projectId, characterId, onClose, onOpenFeature }: CharacterEditViewProps) {
  const { t } = useTranslation(["characters", "common"]);
  const sheetDisplay = useSheetDisplay(projectId, "character");

  const { detailLevel, loaded, error: loadError, reload } = useProjectCharacters(projectId);
  const character = useProjectCharacter(projectId, characterId);
  /** Aperçu (bouton œil de la barre d'onglets) : l'essentiel à la place du formulaire. */
  const preview = useSheetPreview(characterTabId(characterId));
  const portraitUrl = usePortraitUrl(projectId, character);

  const updateCharacter = useCharacterStore((state) => state.updateCharacter);
  const deleteCharacter = useCharacterStore((state) => state.deleteCharacter);
  const setPortrait = useCharacterStore((state) => state.setPortrait);
  const removePortrait = useCharacterStore((state) => state.removePortrait);

  /** Fiche telle qu'enregistrée. Champs illisibles : pas de brouillon, donc rien à enregistrer par-dessus. */
  const base = useMemo(() => (character && !character.damaged ? draftFromCharacter(character) : null), [character]);

  const [draft, setDraft] = useState<CharacterDraft | null>(null);
  const [showNameError, setShowNameError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [portraitBusy, setPortraitBusy] = useState(false);
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const dirty = draft !== null && base !== null && !sameDraft(draft, base);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Fiche remplie au premier chargement du personnage.
  useEffect(() => {
    if (base && draftRef.current === null) {
      setDraft(base);
    }
  }, [base]);

  const nameProblem = draft ? nameError(draft.firstName, draft.lastName) : null;

  async function save(): Promise<boolean> {
    if (!draft) return true;

    if (nameProblem) {
      setShowNameError(true);
      return false;
    }

    setSaving(true);

    try {
      // Le brouillon n'est pas remplacé par la version enregistrée (espaces
      // retirés par Rust) : en plein milieu d'une phrase, un espace final
      // disparaîtrait sous le curseur. Les deux sont égaux pour `sameDraft`.
      await updateCharacter(projectId, characterId, toInput(draft));
      setShowNameError(false);
      notifySaved(t("edit.saved"), `character:${characterId}`);
      return true;
    } catch (e) {
      notifyError(errorText(e), `character:${characterId}`);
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

  async function pickPortrait(file: File) {
    setPortraitBusy(true);
    setPortraitError(null);

    try {
      const { data } = await preparePortrait(file);
      await setPortrait(projectId, characterId, data);
    } catch (e) {
      setPortraitError(e instanceof PortraitError ? t(`portrait.errors.${e.code}`) : errorText(e));
    } finally {
      setPortraitBusy(false);
    }
  }

  async function dropPortrait() {
    setPortraitBusy(true);
    setPortraitError(null);

    try {
      await removePortrait(projectId, characterId);
    } catch (e) {
      setPortraitError(errorText(e));
    } finally {
      setPortraitBusy(false);
    }
  }

  async function onDelete() {
    setDeleting(true);
    setDeleteError(null);

    try {
      await deleteCharacter(projectId, characterId);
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

  // ---------------------------------------------------------------------------
  // Chargement, personnage introuvable
  // ---------------------------------------------------------------------------

  if (character?.damaged) {
    return <UnreadableSheet projectId={projectId} kind="character" itemId={characterId} name={fullName(character)} />;
  }

  if (!character || !draft) {
    const missing = loaded && !character;

    return (
      <PageShell title={t("tab.fallback")}>
        {missing ? (
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <CardTitle className="flex items-center gap-2">
                <UserX className="size-5 text-muted-foreground" aria-hidden="true" />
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
          <SkeletonSheet label={t("edit.loading")} />
        )}
      </PageShell>
    );
  }

  const name = fullName(character);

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

  /** Versions et suppression : sous les cartes (formulaire) ou en bas de l'inspecteur. */
  const sheetActions = (
    <>
      <VersionsButton className="ml-auto" projectId={projectId} kind="character" itemId={characterId} name={character ? fullName(character) : ""} />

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
      <VersionsButton iconOnly projectId={projectId} kind="character" itemId={characterId} name={character ? fullName(character) : ""} />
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
   * Blocs de liens, chacun à part : l'univers (personnages, lieux, faune et
   * flore, objets, factions, peuples, magie), les planches, la trame, le
   * récit. « Trame » et « Récit » : masquables dans Paramètres du projet ›
   * Personnages. Formulaire : des cartes l'une sous l'autre ; second
   * affichage : un sous-onglet chacun.
   */
  const tr = loose(t);
  const linkTabs = [
    {
      id: "universe",
      title: tr("world:universe.title"),
      content: <UniverseLinksCard projectId={projectId} self={{ kind: "character", id: character.id }} onOpenFeature={onOpenFeature} />,
    },
    {
      id: "boards",
      title: tr("workspaceHome:boards.links.cardTitle"),
      content: <LinkedBoardsCard projectId={projectId} target={{ kind: "character", id: character.id }} name={name} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showPlot
      ? [
          {
            id: "plot",
            title: tr("plot:inStory.title"),
            content: <PlotInStoryCard projectId={projectId} target={{ type: "character", id: character.id }} name={name} onOpenFeature={onOpenFeature} />,
          },
        ]
      : []),
    {
      id: "coherence",
      title: tr("coherence:facts.title"),
      content: <CoherenceFactsCard projectId={projectId} target={{ kind: "character", id: character.id }} onOpenFeature={onOpenFeature} />,
    },
    ...(sheetDisplay.showStory
      ? [
          {
            id: "story",
            title: tr("structure:story.title"),
            content: (
              <StoryLinksCard
                projectId={projectId}
                side="character"
                id={character.id}
                firstAppearance={character.fields.firstAppearance}
                onOpenFeature={onOpenFeature}
              />
            ),
          },
        ]
      : []),
  ];

  // Second affichage (bouton livre) : lecture et inspecteur sur toute la
  // hauteur de l'onglet, l'inspecteur collé au bord droit.
  const Shell = preview ? DockShell : PageShell;

  // Pas de grand titre ni de date de modification : le nom est déjà dans
  // l'onglet et en tête de la fiche.
  return (
    <Shell>
      <form onSubmit={onSubmit} noValidate className={preview ? "contents" : undefined}>
        <CharacterSheet
          projectId={projectId}
          preview={preview}
          inspectorActions={
            <>
              {saveButtons}
              {inspectorTools}
            </>
          }
          linkTabs={linkTabs}
          draft={draft}
          onChange={setDraft}
          level={detailLevel ?? "basic"}
          // Pas désactivée pendant un enregistrement (automatique) : le
          // champ en cours de saisie perdrait le focus.
          disabled={deleting}
          nameError={showNameError && nameProblem ? t(`errors.${nameProblem}`, { max: MAX_NAME_LENGTH }) : null}
          portrait={{
            colorKey: character.id,
            url: portraitUrl,
            busy: portraitBusy,
            error: portraitError,
            onPick: (file) => void pickPortrait(file),
            onRemove: () => void dropPortrait(),
            frameKey: portraitFrameKey("character", character.id),
          }}
          gallery={<CharacterGallery label={t("fields.gallery")} projectId={projectId} characterId={character.id} disabled={deleting} />}
          galleryCount={character.galleryCount}
          footer={
            <>
              {linkTabs.map((tab) => (
                <Fragment key={tab.id}>{tab.content}</Fragment>
              ))}
              <div className="flex min-h-10 flex-wrap items-center gap-4">
                {saveButtons}
                {sheetActions}
              </div>
            </>
          }
        />
      </form>

      <Dialog role="alertdialog" open={confirmDelete} onOpenChange={(open) => !open && !deleting && setConfirmDelete(false)}>
        <DialogHeader>
          <DialogTitle>{t("edit.deleteTitle", { name })}</DialogTitle>
          <DialogDescription>{t("edit.deleteDescription")}</DialogDescription>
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
