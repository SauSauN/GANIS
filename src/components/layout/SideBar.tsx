import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { CircleHelp } from "lucide-react";
import { SideBarCharacters } from "@/components/characters/SideBarCharacters";
import { SideBarLocations } from "@/components/locations/SideBarLocations";
import { SideBarWorld } from "@/components/world/SideBarWorld";
import { SideBarNotes } from "@/components/notes/SideBarNotes";
import { SideBarBoards } from "@/components/boards/SideBarBoards";
import { boardIdOfTab } from "@/lib/boards";
import { SideBarSearch } from "@/components/search/SideBarSearch";
import { SideBarStructure } from "@/components/structure/SideBarStructure";
import { SideBarPlot } from "@/components/plot/SideBarPlot";
import { featureAvailable, getModule, type ModuleId } from "@/components/workspace/modules";
import { PANEL_CLOSE_THRESHOLD, PANEL_DEFAULT_WIDTH, PANEL_MAX_WIDTH, PANEL_MIN_WIDTH, clampPanelWidth, setPanelWidth, usePanelWidth } from "@/lib/preferences";
import { tutorialForModule, tutorialText, useTutorialStore } from "@/lib/tutorials";
import { handlePanelKey } from "@/lib/panelKeyboard";
import { FitLabel } from "@/components/common/FitLabel";
import { cn } from "@/lib/utils";
import { worldModuleOfWorkspace } from "@/lib/world";
import { useProjectStore } from "@/stores/projectStore";

interface SideBarProps {
  /** Module dont on affiche les fonctionnalités. */
  module: ModuleId;
  projectId: string;
  projectName: string;
  /** Onglet actuellement actif dans la zone centrale. */
  activeTab: string | null;
  /** Ouvre une fonctionnalité dans un onglet de la zone centrale. */
  onOpenFeature: (featureId: string) => void;
  /**
   * Simple clic sur un élément : ouverture en aperçu (comme VS Code). Le
   * double-clic appelle ensuite `onOpenFeature`, qui le rend définitif.
   */
  onPreviewFeature: (featureId: string) => void;
  /** Ferme le panneau (tiré vers la gauche au-delà de sa largeur minimale). */
  onClose: () => void;
}

/** Pas de redimensionnement au clavier (px). */
const KEYBOARD_STEP = 16;

/** Rend au document son curseur et la sélection de texte. */
function resetBodyStyle() {
  document.body.style.removeProperty("cursor");
  document.body.style.removeProperty("user-select");
}

/**
 * Panneau du milieu : liste des fonctionnalités du module sélectionné.
 * Un clic sur une fonctionnalité l'ouvre dans la zone centrale.
 *
 * Redimensionnement (comme VS Code) :
 * - glisser le bord droit élargit ou rétrécit le panneau ;
 * - tiré vers la gauche au-delà de sa largeur minimale, il se replie, puis
 *   se ferme au relâchement (revenir vers la droite avant de relâcher annule) ;
 * - double-clic sur le bord : largeur par défaut ;
 * - clavier (bord sélectionné avec Tab) : flèches gauche / droite,
 *   Origine / Fin pour la largeur minimale / maximale. Flèche gauche à la
 *   largeur minimale : fermeture.
 *
 * La largeur est mémorisée sur l'appareil ; le panneau rouvert retrouve
 * sa largeur précédente.
 */
/** Délai (ms) dans lequel un second clic rend l'aperçu définitif. */
const DOUBLE_CLICK_MS = 600;

export function SideBar({ module: moduleId, projectId, projectName, activeTab, onOpenFeature, onPreviewFeature, onClose }: SideBarProps) {
  const { t } = useTranslation("sidebar");
  const module = getModule(moduleId);
  const tutorial = tutorialForModule(moduleId);
  const showTutorial = useTutorialStore((s) => s.show);
  const projectType = useProjectStore((s) => s.projects.find((p) => p.id === projectId)?.type);
  const savedWidth = usePanelWidth();

  /** Largeur demandée pendant un glisser (`null` hors glisser). */
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  const dragging = dragWidth !== null;
  const collapsing = dragging && dragWidth < PANEL_CLOSE_THRESHOLD;
  const width = collapsing ? 0 : clampPanelWidth(dragWidth ?? savedWidth);

  // Sécurité : si le panneau disparaît en plein glisser, le curseur
  // du document est rétabli.
  useEffect(() => resetBodyStyle, []);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    drag.current = { startX: event.clientX, startWidth: savedWidth };
    setDragWidth(savedWidth);

    // Le curseur reste « redimensionner » et le texte n'est pas
    // sélectionné, même quand la souris quitte le bord.
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;

    if (current) {
      setDragWidth(current.startWidth + event.clientX - current.startX);
    }
  }

  function stopDrag(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = null;
    setDragWidth(null);
    resetBodyStyle();

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;

    if (!current) {
      return;
    }

    const finalWidth = current.startWidth + event.clientX - current.startX;

    stopDrag(event);

    if (finalWidth < PANEL_CLOSE_THRESHOLD) {
      // La largeur enregistrée n'est pas modifiée : le panneau
      // rouvert retrouvera sa largeur d'avant.
      onClose();
    } else if (clampPanelWidth(finalWidth) !== savedWidth) {
      setPanelWidth(finalWidth);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();

        if (savedWidth <= PANEL_MIN_WIDTH) {
          onClose();
        } else {
          setPanelWidth(savedWidth - KEYBOARD_STEP);
        }
        break;

      case "ArrowRight":
        event.preventDefault();
        setPanelWidth(savedWidth + KEYBOARD_STEP);
        break;

      case "Home":
        event.preventDefault();
        setPanelWidth(PANEL_MIN_WIDTH);
        break;

      case "End":
        event.preventDefault();
        setPanelWidth(PANEL_MAX_WIDTH);
        break;
    }
  }

  /**
   * Aperçu (simple clic) : on retient le dernier élément ouvert ainsi. Un
   * double-clic juste après, sur cet élément, le rend définitif.
   */
  const lastPreview = useRef<{ id: string; at: number } | null>(null);
  const preview = (featureId: string) => {
    lastPreview.current = { id: featureId, at: Date.now() };
    onPreviewFeature(featureId);
  };
  const keepOnDoubleClick = () => {
    const last = lastPreview.current;
    if (last && Date.now() - last.at < DOUBLE_CLICK_MS) {
      lastPreview.current = null;
      onOpenFeature(last.id);
    }
  };

  return (
    <div className="relative flex shrink-0" style={{ width }}>
      <aside
        aria-label={t("label")}
        onDoubleClick={keepOnDoubleClick}
        // Flèches haut / bas (et Début, Fin, gauche, droite dans les arbres) :
        // passer d'un élément à l'autre au clavier (voir `panelKeyboard`).
        onKeyDown={(event) => {
          if (handlePanelKey(event.currentTarget, event)) event.preventDefault();
        }}
        aria-hidden={collapsing || undefined}
        className={cn("flex min-w-0 flex-1 flex-col overflow-hidden bg-sidebar text-sidebar-foreground", !collapsing && "border-r border-sidebar-border")}
      >
        <div className="flex items-start gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{module.label}</p>
            <p className="truncate text-sm font-semibold">{projectName}</p>
          </div>
          {tutorial && (
            <button
              type="button"
              title={tutorialText("button")}
              aria-label={tutorialText("button")}
              onClick={() => showTutorial(tutorial)}
              className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            >
              <CircleHelp className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {module.id === "search" ? (
          <SideBarSearch projectId={projectId} onOpenFeature={preview} />
        ) : (
          <ul className="px-2">
            {module.features
              .filter((feature) => featureAvailable(feature.id, projectType))
              .map(({ id, label, shortLabel, icon: Icon }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={activeTab === id ? "page" : undefined}
                    onClick={() => preview(id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-sidebar-accent",
                      activeTab === id && "bg-sidebar-accent font-medium",
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", activeTab === id ? "text-primary" : "text-muted-foreground")} />
                    <FitLabel labels={[label, shortLabel]} className="flex-1 text-left" />
                  </button>
                </li>
              ))}
          </ul>
        )}

        {/* Personnages du projet, sous les fonctionnalités du module. */}
        {module.id === "characters" && <SideBarCharacters projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />}

        {/* Lieux du projet, en arborescence. */}
        {module.id === "locations" && <SideBarLocations projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />}

        {/* Objets, faune et flore, factions (modules facultatifs), en arborescence. */}
        {worldModuleOfWorkspace(module.id) && (
          <SideBarWorld projectId={projectId} module={worldModuleOfWorkspace(module.id)!} activeTab={activeTab} onOpenFeature={preview} />
        )}

        {/* Découpage du récit, en arborescence, sous « Plan du récit ». */}
        {module.id === "structure" && <SideBarStructure projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />}

        {/* Trames du projet. */}
        {module.id === "plot" && <SideBarPlot projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />}

        {/* Dossiers et notes, en arborescence ; les planches d'inspiration à
            leur place tant que leur onglet est ouvert. */}
        {module.id === "notes" &&
          (activeTab === "boards" || boardIdOfTab(activeTab) ? (
            <SideBarBoards projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />
          ) : (
            <SideBarNotes projectId={projectId} activeTab={activeTab} onOpenFeature={preview} />
          ))}
      </aside>

      {/* Bord droit : poignée de redimensionnement (fine ligne au survol). */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("resize.label")}
        aria-valuemin={PANEL_MIN_WIDTH}
        aria-valuemax={PANEL_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        title={t("resize.title")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={stopDrag}
        onDoubleClick={() => setPanelWidth(PANEL_DEFAULT_WIDTH)}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none outline-none",
          "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-primary after:opacity-0 after:transition-opacity",
          "hover:after:opacity-100 focus-visible:after:opacity-100",
          dragging && "after:opacity-100",
        )}
      />
    </div>
  );
}
