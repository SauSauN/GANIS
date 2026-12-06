import { useReactFlow, useStore, type FitViewOptions } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { useStatusZoom } from "@/stores/zoomStore";

/**
 * Zoom d'un graphe React Flow (relations, arbre généalogique), affiché dans
 * la barre d'état à la place des boutons flottants du graphe. À placer à
 * l'intérieur de `<ReactFlow>` : il lit le zoom courant et ses bornes.
 */
export function FlowStatusZoom({ fitOptions }: { fitOptions?: FitViewOptions }) {
  const { t } = useTranslation("statusbar");
  const flow = useReactFlow();
  const zoom = useStore((s) => s.transform[2]);
  const min = useStore((s) => s.minZoom);
  const max = useStore((s) => s.maxZoom);

  useStatusZoom({
    value: zoom,
    min,
    max,
    label: `${Math.round(zoom * 100)} %`,
    set: (value) => void flow.zoomTo(value, { duration: 0 }),
    zoomIn: () => void flow.zoomIn({ duration: 150 }),
    zoomOut: () => void flow.zoomOut({ duration: 150 }),
    reset: () => void flow.fitView({ ...fitOptions, duration: 300 }),
    resetTitle: t("zoom.fit"),
  });

  return null;
}
