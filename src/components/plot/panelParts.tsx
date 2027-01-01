import { createContext, useContext, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { DisclosureIcon } from "@/components/common/DisclosureIcon";
import type { TourState } from "@/components/plot/PlotTour";
import type { PlotLinks } from "@/components/plot/usePlotLinks";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/workspace/views/PageShell";
import type { PlotData, PlotFilter } from "@/lib/plot";
import { cn } from "@/lib/utils";
import { usePlotStore } from "@/stores/plotStore";

/*
 * Éléments partagés par les panneaux de la trame (choix et projet).
 */

export interface PlotPanelProps {
  projectId: string;
  data: PlotData;
  links: PlotLinks;
  onOpenFeature: (featureId: string) => void;
  onStartTour: (mode?: TourState["mode"], laneId?: string | null) => void;
  filter: PlotFilter;
  onFilter: (filter: PlotFilter) => void;
  /**
   * Panneau ouvert depuis « Modifier » de la lecture de la trame : ce que la
   * lecture montre déjà (« Lire à partir d'ici ») n'y est pas répété.
   */
  inReading?: boolean;
  /**
   * Croix de l'en-tête du panneau : ferme le panneau lui-même (le bouton qui
   * l'ouvre, en haut, se met à jour). Sans elle : la croix désélectionne.
   */
  onClose?: () => void;
}

/** Fermeture du panneau, transmise à la croix de son en-tête (voir `onClose`). */
export const PanelCloseContext = createContext<(() => void) | undefined>(undefined);

/** Section repliable (le titre seul quand elle est fermée). */
export function Fold({
  title,
  count,
  defaultOpen = false,
  children,
}: {
  title: string;
  /** Nombre d'éléments déjà remplis, montré à côté du titre (bloc replié compris). */
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="-mx-4 border-t px-4 pt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-8 w-full items-center gap-1.5 rounded-md text-left text-sm font-semibold hover:text-foreground"
      >
        <DisclosureIcon open={open} className="text-muted-foreground" />
        <span className="shrink-0">{title}</span>
        {count !== undefined && count > 0 && (
          <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums">{count}</span>
        )}
      </button>
      {open && <div className="space-y-4 pt-3 pb-1">{children}</div>}
    </section>
  );
}
// ----------------------------------------------------------------------------
// Petits éléments
// ----------------------------------------------------------------------------

/**
 * Cadre du panneau de droite, sur le modèle de l'inspecteur des fiches
 * (personnages, lieux…) : en-tête (pastille de couleur, ce qui est choisi,
 * fermer), champs qui défilent, intitulé au-dessus de chaque champ, et
 * boutons d'action dans un pied séparé par un trait.
 */
export function Inspector({ kind, color, actions, children }: { kind: string; color: string; actions?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation("plot");
  const select = usePlotStore((s) => s.select);
  const close = useContext(PanelCloseContext);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{kind}</h2>
        <Button variant="ghost" size="icon-sm" onClick={() => (close ? close() : select(null))} aria-label={t("panel.close")} title={t("panel.close")}>
          <X />
        </Button>
      </div>
      {/* Place de la barre de défilement toujours réservée : rien ne bouge quand un bloc se replie. */}
      <div className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
        <div className="space-y-4 px-4 py-4">{children}</div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">{actions}</div>}
    </div>
  );
}

/** Intitulé d'un champ, au-dessus de lui (comme dans l'inspecteur des fiches). */
export const labelClass = "mb-1.5 block text-xs text-muted-foreground [overflow-wrap:anywhere]";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const input = cn(fieldClass, "h-8");
export const area = cn(fieldClass, "resize-y py-2 leading-6");

export function useMutate(projectId: string) {
  const mutate = usePlotStore((s) => s.mutate);
  return (fn: (d: PlotData) => void, key?: string) => mutate(projectId, fn, key ? { key } : undefined);
}
