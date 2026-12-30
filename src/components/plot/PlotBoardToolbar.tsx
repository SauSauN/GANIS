import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  EyeOff,
  Info,
  LayoutTemplate,
  ListTree,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import { IconSwap } from "@/components/common/IconSwap";
import { ActionMenu } from "@/components/documents/ActionMenu";
import { addEventSmart, addLane } from "@/components/plot/actions";
import type { PlotView } from "@/components/plot/PlotViewMenu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PlotBoardToolbarProps {
  projectId: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  view: PlotView;
  onView: (view: PlotView) => void;
  infoOpen: boolean;
  onToggleInfo: () => void;
  /** Bouton « Affichage » : le menu s'ouvre sous lui. */
  viewButtonRef: RefObject<HTMLButtonElement | null>;
  menuOpen: boolean;
  onToggleMenu: () => void;
  /** Un filtre est actif : le bouton « Affichage » est en couleur. */
  filterActive: boolean;
  onDialog: (dialog: "templates" | "import") => void;
  onClean: () => void;
  panelShown: boolean;
  onPanelButton: () => void;
}

/** Barre d'outils du plateau des trames : l'essentiel visible, le reste dans « Plus ». */
export function PlotBoardToolbar({
  projectId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  view,
  onView,
  infoOpen,
  onToggleInfo,
  viewButtonRef,
  menuOpen,
  onToggleMenu,
  filterActive,
  onDialog,
  onClean,
  panelShown,
  onPanelButton,
}: PlotBoardToolbarProps) {
  const { t } = useTranslation("plot");
  return (
    <div className="flex items-center gap-2 border-b bg-card/60 px-3 py-2">
      <Button variant="ghost" size="icon" disabled={!canUndo} onClick={onUndo} aria-label={t("toolbar.undo")} title={`${t("toolbar.undo")} (Ctrl+Z)`}>
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon" disabled={!canRedo} onClick={onRedo} aria-label={t("toolbar.redo")} title={`${t("toolbar.redo")} (Ctrl+Y)`}>
        <Redo2 />
      </Button>

      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={view.tension}
        onClick={() => onView({ ...view, tension: !view.tension })}
        aria-label={t("board.tension")}
        title={view.tension ? t("toolbar.tensionHide") : t("toolbar.tensionShow")}
        className={cn(view.tension && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary")}
      >
        <Activity />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={infoOpen}
        aria-controls="plot-board-info"
        onClick={onToggleInfo}
        aria-label={t("toolbar.info")}
        title={infoOpen ? t("toolbar.infoHide") : t("toolbar.infoShow")}
        className={cn(infoOpen && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary")}
      >
        <Info />
      </Button>

      <div className="ml-auto flex items-center gap-1.5">
        <Button onClick={() => addEventSmart(projectId)} title={`${t("toolbar.newEvent")} (Ctrl+N)`}>
          <Plus />
          {t("toolbar.newEvent")}
        </Button>
        <Button variant="outline" onClick={() => void addLane(projectId)} title={t("toolbar.newLaneHint")}>
          <Plus />
          {t("toolbar.newLaneShort")}
        </Button>
        <Button
          ref={viewButtonRef}
          variant="ghost"
          size="icon"
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
          onClick={onToggleMenu}
          aria-label={t("toolbar.view")}
          title={t("toolbar.view")}
          className={cn(filterActive && "text-primary")}
        >
          <SlidersHorizontal />
        </Button>
        <ActionMenu
          label={t("toolbar.more")}
          trigger={<MoreHorizontal className="size-4" />}
          items={[
            { id: "import", label: t("project.fromStructure"), icon: ListTree, run: () => onDialog("import") },
            { id: "templates", label: t("project.templates"), icon: LayoutTemplate, run: () => onDialog("templates") },
            { id: "clean", label: t("toolbar.clean"), icon: EyeOff, separated: true, run: onClean },
          ]}
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={onPanelButton}
          aria-label={t("toolbar.panel")}
          aria-expanded={panelShown}
          title={`${t("toolbar.panel")} (Ctrl+B)`}
        >
          <IconSwap state={panelShown}>{panelShown ? <PanelRightClose /> : <PanelRightOpen />}</IconSwap>
        </Button>
      </div>
    </div>
  );
}
