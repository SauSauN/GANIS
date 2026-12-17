import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBareCards } from "@/components/workspace/views/CollapsibleCard";
import { useReadableText } from "@/lib/colorTheme";
import { cn } from "@/lib/utils";

/*
 * Présentation commune des liens d'une fiche (« Liens avec l'univers »,
 * « Récit », « Trame ») : une liste encadrée, une ligne par lien.
 *
 *   [vignette]  nature du lien  Nom de l'autre élément  · précision   [badge] [✎]
 *               ligne secondaire (période, description…)
 */

export function LinkList({ children, ordered }: { children: ReactNode; ordered?: boolean }) {
  const bare = useBareCards();
  // `overflow-hidden` : le survol d'une ligne suit les coins arrondis.
  // Sans cadre (sous-onglet de la fiche) : de fins traits entre les lignes, comme la lecture.
  const className = bare ? "divide-y divide-border/60 border-b border-border/60" : "divide-y overflow-hidden rounded-lg border";
  return ordered ? <ol className={className}>{children}</ol> : <ul className={className}>{children}</ul>;
}

/** Groupe de lignes sous un petit titre (« Personnages (3) »). */
export function LinkGroup({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const bare = useBareCards();
  /** Sous-onglet de la fiche : chaque groupe se replie (« › »), ouvert par défaut. */
  const [open, setOpen] = useState(true);
  const contentId = useId();
  if (bare) {
    // Même titre que les blocs de lecture (« Informations clés ») : grand, avec un trait dessous.
    return (
      <section>
        <h3 className={cn("border-b pb-3 text-lg font-semibold", !open && "border-b-0")}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={() => setOpen((value) => !value)}
            className="-ml-1 flex items-baseline gap-2 rounded-md px-1 text-left hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ChevronRight className={cn("size-4 shrink-0 self-center transition-transform", open && "rotate-90")} aria-hidden="true" />
            {title}
            {count !== undefined && <span className="text-sm font-normal text-muted-foreground tabular-nums">{count}</span>}
          </button>
        </h3>
        <div id={contentId} hidden={!open}>
          {children}
        </div>
      </section>
    );
  }
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
        {count !== undefined && <span className="tabular-nums"> ({count})</span>}
      </h3>
      {children}
    </section>
  );
}

/** Vignette sans image : un carré teinté (couleur du niveau, de la piste…) avec une icône ou un numéro. */
export function LinkMark({ color, children }: { color?: string; children: ReactNode }) {
  const style: CSSProperties | undefined = color ? { color, backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)` } : undefined;
  return (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary tabular-nums [&_svg]:size-4"
      style={style}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

interface LinkRowProps {
  /** Vignette de l'autre élément (avatar, image, `LinkMark`). */
  thumb?: ReactNode;
  /** Nature du lien (« possède », « habite », « Point de vue »…). */
  label?: ReactNode;
  /** Couleur de la nature du lien (sinon : couleur principale). */
  labelColor?: string;
  /** Nom de l'autre élément ; un clic l'ouvre. */
  name: ReactNode;
  onOpen?: () => void;
  /** Précision, après le nom (« · Maison familiale »). */
  detail?: ReactNode;
  /** Ligne sous le nom (période, description…). */
  secondary?: ReactNode;
  /** Étiquette à droite (sorte d'élément, rôle, statut). */
  badge?: ReactNode;
  /** Texte montré au survol de la ligne (description gardée hors de la vue). */
  hint?: string;
  /** Pastille d'état à droite (statut d'un événement…), son nom au survol. */
  status?: { color: string; label: string };
  /** Bouton crayon : modifier le lien. */
  onEdit?: () => void;
  editLabel?: string;
  /** Icône du bouton d'action, à la place du crayon (« + » : lier). */
  editIcon?: ReactNode;
}

/**
 * Ligne d'un lien. Avec `onOpen`, toute la ligne est cliquable : le bouton
 * du nom s'étend sur la ligne entière (un seul arrêt au clavier) ; le crayon
 * reste au-dessus et garde son propre clic.
 */
export function LinkRow({ thumb, label, labelColor, name, onOpen, detail, secondary, badge, hint, status, onEdit, editLabel, editIcon }: LinkRowProps) {
  const bare = useBareCards();
  // Couleur de la nature du lien, assombrie ou éclaircie juste assez pour se lire.
  const readableLabel = useReadableText(labelColor);
  return (
    <li
      className={cn(
        "flex items-center gap-3",
        bare ? "py-3" : "px-3 py-2.5",
        onOpen && "relative transition-colors hover:bg-muted/50 focus-within:bg-muted/50",
      )}
      title={hint}
    >
      {thumb}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {label && (
            <span className="font-medium text-primary" style={readableLabel ? { color: readableLabel } : undefined}>
              {label}
            </span>
          )}
          {onOpen ? (
            <button
              type="button"
              data-open=""
              onClick={onOpen}
              className="max-w-full truncate text-left font-medium underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:underline"
            >
              {name}
            </button>
          ) : (
            <span className="max-w-full truncate font-medium">{name}</span>
          )}
          {detail && <span className="text-muted-foreground">· {detail}</span>}
        </p>
        {secondary && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{secondary}</p>}
      </div>
      {badge && <span className="hidden max-w-40 shrink-0 truncate rounded-full border px-2 py-0.5 text-xs text-muted-foreground sm:inline">{badge}</span>}
      {status && (
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: status.color }} title={status.label} role="img" aria-label={status.label} />
      )}
      {onEdit && (
        <Button type="button" size="icon-sm" variant="ghost" onClick={onEdit} aria-label={editLabel} title={editLabel} className="relative z-10">
          {editIcon ?? <Pencil />}
        </Button>
      )}
    </li>
  );
}
