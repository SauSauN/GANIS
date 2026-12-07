import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LoadingDots } from "@/components/common/LoadingDots";

/** Attribut du conteneur d'un onglet de l'espace de travail (voir `pages/Workspace.tsx`). */
export const TAB_PANEL_ATTRIBUTE = "data-workspace-tab";

/**
 * Chargement d'un onglet : une petite pastille en bas à droite de l'onglet,
 * la même partout, quel que soit l'écran (plateau, liste, fiche…). Elle
 * s'affiche dans le conteneur de l'onglet (hors de ce qui défile) ; hors
 * d'un onglet, elle reste à sa place. N'apparaît qu'après un court instant
 * (`loading-delayed`) : un chargement rapide ne fait rien clignoter.
 */
export function TabLoading({ label }: { label?: string }) {
  const { t } = useTranslation("common");
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const anchor = useCallback((element: HTMLSpanElement | null) => {
    if (element) setPanel(element.closest<HTMLElement>(`[${TAB_PANEL_ATTRIBUTE}]`));
  }, []);

  const badge = (
    <div
      role="status"
      className="loading-delayed pointer-events-none absolute right-4 bottom-4 z-40 flex items-center gap-2 rounded-full border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-sm"
    >
      <LoadingDots className="size-4" aria-hidden="true" />
      {label ?? t("loading")}
    </div>
  );

  return (
    <>
      <span ref={anchor} hidden />
      {panel ? createPortal(badge, panel) : badge}
    </>
  );
}
