import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { LoadingDots } from "@/components/common/LoadingDots";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { ProjectSettingsPanel } from "@/components/project-settings/ProjectSettingsPanel";
import type { ProjectSettingsId } from "@/components/project-settings/sections";
import {
  HOME_TAB,
  NOVEL_FEATURES,
  MANGA_FEATURES,
  SERIES_FEATURES,
  FILM_FEATURES,
  SETTINGS_PREFIX,
  featureAvailable,
  findFeature,
} from "@/components/workspace/modules";
import { CharacterCreateView } from "@/components/workspace/views/CharacterCreateView";
import { CharacterEditView } from "@/components/workspace/views/CharacterEditView";
import { CharacterListView } from "@/components/workspace/views/CharacterListView";
import { LocationCreateView } from "@/components/workspace/views/LocationCreateView";
import { LocationEditView } from "@/components/workspace/views/LocationEditView";
import { LocationListView } from "@/components/workspace/views/LocationListView";
import { NoteCreateView } from "@/components/workspace/views/NoteCreateView";
import { WorldCreateView } from "@/components/workspace/views/WorldCreateView";
import { WorldEditView } from "@/components/workspace/views/WorldEditView";
import { WorldListView } from "@/components/workspace/views/WorldListView";
import { NotesListView } from "@/components/workspace/views/NotesListView";
import { TrashView } from "@/components/workspace/views/TrashView";
import { GalleryView } from "@/components/workspace/views/GalleryView";
import {
  ComingSoonView,
  EmptyListView,
} from "@/components/workspace/views/GenericViews";
import { StructurePlanView } from "@/components/workspace/views/StructurePlanView";
import { SynopsisEditView } from "@/components/workspace/views/SynopsisEditView";
import { WorkspaceHome } from "@/components/workspace/WorkspaceHome";
import { characterIdOfTab } from "@/lib/characters";
import { locationIdOfTab } from "@/lib/locations";
import { noteIdOfTab } from "@/lib/notes";
import { boardIdOfTab } from "@/lib/boards";
import { createFeatureOf, listFeatureOf, WORLD_MODULES, worldEntryOfTab } from "@/lib/world";
import { structureNodeIdOfTab } from "@/lib/structure";
import type { Project } from "@/types";

/*
 * Interfaces lourdes (éditeur de notes, graphe des relations, mur de post-it,
 * trame, visionneuse de documents…) chargées à la première ouverture :
 * l'application démarre plus vite.
 */
const NoteEditView = lazy(() => import("@/components/workspace/views/NoteEditView").then((module) => ({ default: module.NoteEditView })));
const RelationsView = lazy(() => import("@/components/workspace/views/RelationsView").then((module) => ({ default: module.RelationsView })));
const StickyWallView = lazy(() => import("@/components/workspace/views/StickyWallView").then((module) => ({ default: module.StickyWallView })));
const GlossaryView = lazy(() => import("@/components/workspace/views/GlossaryView").then((module) => ({ default: module.GlossaryView })));
const HistoryView = lazy(() => import("@/components/workspace/views/HistoryView").then((module) => ({ default: module.HistoryView })));
const StructureNodeView = lazy(() => import("@/components/workspace/views/StructureNodeView").then((module) => ({ default: module.StructureNodeView })));
const PlotBoard = lazy(() => import("@/components/plot/PlotBoard").then((module) => ({ default: module.PlotBoard })));
const CharacterArcsView = lazy(() => import("@/components/characters/CharacterArcsView").then((module) => ({ default: module.CharacterArcsView })));
const InspirationBoardView = lazy(() => import("@/components/boards/InspirationBoardView").then((module) => ({ default: module.InspirationBoardView })));
const CoherenceView = lazy(() => import("@/components/coherence/CoherenceView").then((module) => ({ default: module.CoherenceView })));
const PlotTimelineView = lazy(() => import("@/components/plot/PlotTimelineView").then((module) => ({ default: module.PlotTimelineView })));
const PlotReadingView = lazy(() => import("@/components/plot/PlotReadingView").then((module) => ({ default: module.PlotReadingView })));
// Roman : manuscrit continu, suivi de rédaction, dossier éditorial.
const ManuscriptView = lazy(() => import("@/components/novel/ManuscriptView").then((module) => ({ default: module.ManuscriptView })));
const ProgressView = lazy(() => import("@/components/novel/ProgressView").then((module) => ({ default: module.ProgressView })));
const ReplaceView = lazy(() => import("@/components/novel/ReplaceView").then((module) => ({ default: module.ReplaceView })));
const ImportView = lazy(() => import("@/components/novel/ImportView").then((module) => ({ default: module.ImportView })));
const FlatplanView = lazy(() => import("@/components/manga/FlatplanView").then((module) => ({ default: module.FlatplanView })));
const ScriptProgressView = lazy(() => import("@/components/manga/ScriptProgressView").then((module) => ({ default: module.ScriptProgressView })));
const ProductionView = lazy(() => import("@/components/manga/ProductionView").then((module) => ({ default: module.ProductionView })));
const StoryContinuityView = lazy(() => import("@/components/structure/StoryContinuityView").then((module) => ({ default: module.StoryContinuityView })));
const SeriesReadView = lazy(() => import("@/components/series/SeriesReadView").then((module) => ({ default: module.SeriesReadView })));
const SeriesProgressView = lazy(() => import("@/components/series/SeriesProgressView").then((module) => ({ default: module.SeriesProgressView })));
const FilmBreakdownView = lazy(() => import("@/components/series/FilmBreakdownView").then((module) => ({ default: module.FilmBreakdownView })));
const FilmBoardView = lazy(() => import("@/components/series/FilmBoardView").then((module) => ({ default: module.FilmBoardView })));
const FilmImportView = lazy(() => import("@/components/series/FilmImportView").then((module) => ({ default: module.FilmImportView })));
const ContinuityView = lazy(() => import("@/components/manga/ContinuityView").then((module) => ({ default: module.ContinuityView })));
// Lecture complète (film, série, jeu vidéo, JDR, projet libre).
const StoryReadView = lazy(() => import("@/components/structure/StoryReadView").then((module) => ({ default: module.StoryReadView })));
const EditorialView = lazy(() => import("@/components/novel/EditorialView").then((module) => ({ default: module.EditorialView })));

interface WorkspaceViewProps {
  /** Identifiant de l'onglet à afficher. */
  tabId: string;
  project: Project;
  onOpenFeature: (featureId: string) => void;
  /** Ferme cet onglet sans question (ex. personnage supprimé). */
  onCloseTab: (tabId: string) => void;
}

/**
 * Choisit l'interface à afficher dans la zone centrale selon l'onglet.
 *
 * Pour brancher une nouvelle interface : ajouter la fonctionnalité dans
 * `modules.ts`, puis son cas ici.
 */
export function WorkspaceView(props: WorkspaceViewProps) {
  const { t } = useTranslation("common");
  return (
    <Suspense
      fallback={
        <main className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground" role="status">
          <LoadingDots className="mr-2 size-4" aria-hidden="true" />
          {t("loading")}
        </main>
      }
    >
      {/* Un onglet qui plante n'emporte pas le reste de l'espace de travail. */}
      <ErrorBoundary scope="tab">
        <WorkspaceContent {...props} />
      </ErrorBoundary>
    </Suspense>
  );
}

function WorkspaceContent({
  tabId,
  project,
  onOpenFeature,
  onCloseTab,
}: WorkspaceViewProps) {
  if (tabId === HOME_TAB) {
    return <WorkspaceHome project={project} />;
  }

  if (tabId.startsWith(SETTINGS_PREFIX)) {
    return (
      <ProjectSettingsPanel
        project={project}
        section={tabId.slice(SETTINGS_PREFIX.length) as ProjectSettingsId}
      />
    );
  }

  const found = findFeature(tabId);

  if (!found) {
    return null;
  }

  const { module, feature } = found;

  // ---------------------------------------------------------------------------
  // Synopsis
  // ---------------------------------------------------------------------------
  if (tabId === "history") {
    return <HistoryView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "trash") {
    return <TrashView projectId={project.id} feature={feature} />;
  }

  if (tabId === "synopsis.edit") {
    return <SynopsisEditView projectId={project.id} feature={feature} />;
  }

  if (tabId === "gallery") {
    return <GalleryView project={project} feature={feature} />;
  }

  if (tabId === "boards") {
    return <InspirationBoardView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // Une planche d'inspiration dans son propre onglet.
  const boardId = boardIdOfTab(tabId);

  if (boardId) {
    return (
      <InspirationBoardView
        key={boardId}
        projectId={project.id}
        boardId={boardId}
        feature={feature}
        onOpenFeature={onOpenFeature}
        onClose={() => onCloseTab(tabId)}
      />
    );
  }

  if (tabId === "glossary.list") {
    return <GlossaryView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // ---------------------------------------------------------------------------
  // Découpage du récit
  // ---------------------------------------------------------------------------
  const structureNodeId = structureNodeIdOfTab(tabId);

  if (structureNodeId) {
    return (
      <StructureNodeView
        projectId={project.id}
        nodeId={structureNodeId}
        onClose={() => onCloseTab(tabId)}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // Trame
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Roman (réservé aux projets de roman ; l'onglet se ferme sinon)
  // ---------------------------------------------------------------------------
  if (NOVEL_FEATURES.has(tabId) && project.type !== "novel") {
    return null;
  }

  if (tabId === "manuscript.continuity") {
    return <StoryContinuityView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "manuscript.read") {
    return <ManuscriptView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "manuscript.progress") {
    return <ProgressView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "manuscript.replace") {
    return <ReplaceView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "manuscript.import") {
    return <ImportView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "manuscript.editorial") {
    return <EditorialView project={project} feature={feature} />;
  }

  // ---------------------------------------------------------------------------
  // Manga / BD (réservé aux projets de manga ; l'onglet se ferme sinon)
  // ---------------------------------------------------------------------------
  if (MANGA_FEATURES.has(tabId) && project.type !== "manga") {
    return null;
  }

  if (tabId === "script.read") {
    // Lecture de l'histoire chapitre par chapitre (voir `StoryReadView`).
    return <StoryReadView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "script.flatplan") {
    return <FlatplanView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "script.progress") {
    return <ScriptProgressView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "script.production") {
    return <ProductionView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "script.continuity") {
    return <ContinuityView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // ---------------------------------------------------------------------------
  // Série (réservé aux projets de série ; l'onglet se ferme sinon)
  // ---------------------------------------------------------------------------
  if (SERIES_FEATURES.has(tabId) && project.type !== "series") {
    return null;
  }

  // Outils du film : réservés aux projets de film (l'onglet se ferme sinon).
  if (FILM_FEATURES.has(tabId) && project.type !== "film") {
    return null;
  }

  if (tabId === "screenplay.read") {
    return <SeriesReadView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "screenplay.continuity") {
    return <StoryContinuityView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "screenplay.progress") {
    return <SeriesProgressView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // Outils communs au film et à la série (mêmes vues).
  if (tabId === "screenplay.board" || tabId === "film.board") {
    return <FilmBoardView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "screenplay.breakdown" || tabId === "film.breakdown") {
    return <FilmBreakdownView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "screenplay.import" || tabId === "film.import") {
    return <FilmImportView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // ---------------------------------------------------------------------------
  // Film (réservé aux projets de film ; mêmes vues que la série, en version
  // long métrage)
  // ---------------------------------------------------------------------------

  if (tabId === "film.read") {
    return <SeriesReadView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "film.continuity") {
    return <StoryContinuityView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "film.progress") {
    return <SeriesProgressView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "plot.board") {
    return <PlotBoard projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "plot.timeline") {
    return <PlotTimelineView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "plot.coherence") {
    return <CoherenceView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "plot.reading") {
    return <PlotReadingView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }


  if (tabId === "structure.continuity") {
    if (!featureAvailable(tabId, project.type)) return null;
    return <StoryContinuityView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "structure.read") {
    if (!featureAvailable(tabId, project.type)) return null;
    return <StoryReadView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "structure.plan") {
    return <StructurePlanView project={project} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // ---------------------------------------------------------------------------
  // Personnages
  // ---------------------------------------------------------------------------
  const characterId = characterIdOfTab(tabId);

  if (characterId) {
    return (
      <CharacterEditView
        projectId={project.id}
        characterId={characterId}
        onClose={() => onCloseTab(tabId)}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  if (tabId === "characters.create") {
    return (
      <CharacterCreateView
        projectId={project.id}
        feature={feature}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  if (tabId === "characters.arcs") {
    return <CharacterArcsView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "characters.relations") {
    return <RelationsView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "characters.list") {
    return (
      <CharacterListView
        projectId={project.id}
        feature={feature}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // Lieux
  // ---------------------------------------------------------------------------
  const locationId = locationIdOfTab(tabId);

  if (locationId) {
    return (
      <LocationEditView
        projectId={project.id}
        locationId={locationId}
        onClose={() => onCloseTab(tabId)}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  if (tabId === "locations.create") {
    return <LocationCreateView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "locations.list") {
    return <LocationListView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  // ---------------------------------------------------------------------------
  // Objets, faune et flore (modules facultatifs)
  // ---------------------------------------------------------------------------
  const worldEntry = worldEntryOfTab(tabId);

  if (worldEntry) {
    return (
      <WorldEditView
        // Une autre fiche dans le même onglet : formulaire neuf.
        key={tabId}
        projectId={project.id}
        module={worldEntry.module}
        entryId={worldEntry.id}
        onClose={() => onCloseTab(tabId)}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  const worldCreate = WORLD_MODULES.find((module) => createFeatureOf(module) === tabId);
  if (worldCreate) {
    const worldModule = worldCreate;
    return (
      <WorldCreateView
        key={worldModule}
        projectId={project.id}
        module={worldModule}
        feature={feature}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  const worldList = WORLD_MODULES.find((module) => listFeatureOf(module) === tabId);
  if (worldList) {
    const worldModule = worldList;
    return (
      <WorldListView
        key={worldModule}
        projectId={project.id}
        module={worldModule}
        feature={feature}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------------
  const noteId = noteIdOfTab(tabId);

  if (noteId) {
    return (
      <NoteEditView
        // Une autre note dans le même onglet : éditeur neuf.
        key={noteId}
        projectId={project.id}
        noteId={noteId}
        onClose={() => onCloseTab(tabId)}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  if (tabId === "notes.create") {
    return <NoteCreateView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "notes.list") {
    return <NotesListView projectId={project.id} feature={feature} onOpenFeature={onOpenFeature} />;
  }

  if (tabId === "notes.wall") {
    return <StickyWallView projectId={project.id} feature={feature} />;
  }

  // ---------------------------------------------------------------------------
  // Listes vides génériques
  // ---------------------------------------------------------------------------
  if (tabId.endsWith(".list")) {
    return (
      <EmptyListView
        module={module}
        feature={feature}
        createFeature={module.features.find((item) =>
          item.id.endsWith(".create"),
        )}
        onOpenFeature={onOpenFeature}
      />
    );
  }

  return <ComingSoonView feature={feature} />;
}
