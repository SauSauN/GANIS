import { useTranslation } from "react-i18next";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useActiveZoom } from "@/stores/zoomStore";

/** Pas de la glissière (0 à STEPS). */
const STEPS = 1000;

/**
 * Zoom de l'onglet affiché, dans la barre d'état : − / glissière / + et le
 * niveau (un clic dessus revient à la vue d'ensemble). La glissière suit une
 * échelle logarithmique : chaque cran agrandit d'autant, de la vue
 * d'ensemble au plus fort zoom.
 * Rien n'est affiché pour un onglet qui ne se zoome pas.
 */
export function StatusZoom() {
  const { t } = useTranslation("statusbar");
  const zoom = useActiveZoom();
  if (!zoom || !(zoom.max > zoom.min)) return null;

  const lo = Math.log(zoom.min);
  const hi = Math.log(zoom.max);
  const position = Math.round(((Math.log(Math.min(zoom.max, Math.max(zoom.min, zoom.value))) - lo) / (hi - lo)) * STEPS);
  const button =
    "flex size-5 items-center justify-center rounded-md hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40";

  return (
    <div role="group" aria-label={t("zoom.label")} className="flex items-center gap-1">
      <button
        type="button"
        onClick={zoom.zoomOut}
        disabled={zoom.value <= zoom.min + 1e-9}
        aria-label={t("zoom.out")}
        title={`${t("zoom.out")} (−)`}
        className={button}
      >
        <Minus className="h-3 w-3" />
      </button>
      <input
        type="range"
        min={0}
        max={STEPS}
        step={1}
        value={position}
        aria-label={t("zoom.slider")}
        aria-valuetext={zoom.label}
        onChange={(e) => zoom.set(Math.exp(lo + (Number(e.target.value) / STEPS) * (hi - lo)))}
        // Curseur réduit (10 px au lieu de ~16) : il tient dans la barre d'état.
        className={cn(
          "h-1 w-24 cursor-pointer appearance-none rounded-full bg-border focus-visible:outline-none",
          "[&::-webkit-slider-thumb]:size-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary",
          "focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-ring",
          "[&::-moz-range-thumb]:size-2.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary",
        )}
      />
      <button
        type="button"
        onClick={zoom.zoomIn}
        disabled={zoom.value >= zoom.max - 1e-9}
        aria-label={t("zoom.in")}
        title={`${t("zoom.in")} (+)`}
        className={button}
      >
        <Plus className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={zoom.reset}
        title={zoom.resetTitle}
        className="flex h-5 min-w-12 items-center justify-center rounded-md px-1.5 tabular-nums text-foreground hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {zoom.label}
      </button>
    </div>
  );
}
