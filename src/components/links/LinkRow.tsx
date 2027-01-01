import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { DisclosureIcon } from "@/components/common/DisclosureIcon";
import { Button } from "@/components/ui/button";
import { useBareCards } from "@/components/workspace/views/CollapsibleCard";
import { cn } from "@/lib/utils";

/*
 * Présentation commune des liens d'une fiche (« Liens avec l'univers »,
 * « Récit », « Trame ») : une liste encadrée, une ligne par lien, en
 * colonnes alignées d'une ligne à l'autre quand la place le permet.
 *
 *   [vignette]  Nom de l'autre élément · précision   [nature du lien]   [badge]  [✎]
 *               ligne secondaire (période, description…)
 *
 * Liste étroite (inspecteur, petit écran) : la nature du lien passe sous
 * le nom, et le badge est masqué.
 */

/** `topLine` : trait au-dessus de la première ligne, pour une liste sans titre souligné juste au-dessus. */
export function LinkList({ children, ordered, topLine }: { children: ReactNode; ordered?: boolean; topLine?: boolean }) {
  const bare = useBareCards();
  // `overflow-hidden` : le survol d'une ligne suit les coins arrondis.
  // Sans cadre (sous-onglet de la fiche) : de fins traits entre les lignes, comme la lecture.
  // `@container` : les lignes choisissent leurs colonnes selon la largeur de la liste.
  const className = cn(
    "@container",
    bare ? "divide-y divide-border/60 border-b border-border/60" : "divide-y overflow-hidden rounded-lg border",
    bare && topLine && "border-t",
  );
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
            <DisclosureIcon open={open} className="self-center" />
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
  /** Hauteur fixe de la ligne, par exemple (`min-h-20` : deux lignes de texte sous le nom). */
  className?: string;
}

/**
 * Ligne d'un lien. Avec `onOpen`, toute la ligne est cliquable : le bouton
 * du nom s'étend sur la ligne entière (un seul arrêt au clavier) ; le crayon
 * reste au-dessus et garde son propre clic.
 */
export function LinkRow({
  thumb,
  label,
  labelColor,
  name,
  onOpen,
  detail,
  secondary,
  badge,
  hint,
  status,
  onEdit,
  editLabel,
  editIcon,
  className,
}: LinkRowProps) {
  const bare = useBareCards();
  // Pastille de la nature du lien : seule sa bordure prend la couleur du lien
  // (sinon : couleur principale) ; texte neutre, sans fond.
  const pillStyle: CSSProperties | undefined = labelColor ? { borderColor: labelColor } : undefined;

  return (
    <li
      className={cn(
        // Étroit : vignette | nom (+ nature du lien dessous) | actions.
        // Large : vignette | nom | nature du lien | badge | actions, colonnes de largeur fixe
        // pour que tout s'aligne d'une ligne à l'autre (et d'un groupe à l'autre).
        "grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1",
        "@2xl:grid-cols-[2rem_minmax(0,1fr)_minmax(0,13rem)_minmax(0,10rem)_4.5rem] @2xl:gap-x-4",
        bare ? "px-1 py-3" : "px-3 py-2.5",
        onOpen && "relative transition-colors hover:bg-muted/50 focus-within:bg-muted/50",
        className,
      )}
      title={hint}
    >
      {/* Vignette : sa place est gardée même sans image (élément supprimé). */}
      <span className={cn("col-start-1 row-start-1 flex items-center justify-center", label && "row-span-2 @2xl:row-span-1")}>{thumb}</span>

      <div className="col-start-2 row-start-1 min-w-0">
        <p className="flex min-w-0 items-baseline gap-x-2 text-sm">
          {onOpen ? (
            <button
              type="button"
              data-open=""
              onClick={onOpen}
              className="min-w-0 truncate text-left font-medium underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:underline"
            >
              {name}
            </button>
          ) : (
            <span className="min-w-0 truncate font-medium">{name}</span>
          )}
          {detail && <span className="min-w-0 shrink truncate text-muted-foreground">· {detail}</span>}
        </p>
        {secondary && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{secondary}</p>}
      </div>

      {label && (
        <span className="col-start-2 row-start-2 min-w-0 @2xl:col-start-3 @2xl:row-start-1">
          <span
            className="inline-block max-w-full truncate rounded-full border border-primary px-2.5 py-0.5 align-middle text-xs font-medium text-foreground"
            style={pillStyle}
            title={typeof label === "string" ? label : undefined}
          >
            {label}
          </span>
        </span>
      )}

      {badge && (
        <span className="col-start-4 row-start-1 hidden min-w-0 justify-self-end @2xl:block">
          <span className="block truncate rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{badge}</span>
        </span>
      )}

      <span className={cn("col-start-3 row-start-1 flex items-center justify-end gap-2 @2xl:col-start-5", label && "row-span-2 @2xl:row-span-1")}>
        {status && (
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: status.color }}
            title={status.label}
            role="img"
            aria-label={status.label}
          />
        )}
        {onEdit && (
          <Button type="button" size="icon-sm" variant="ghost" onClick={onEdit} aria-label={editLabel} title={editLabel} className="relative z-10">
            {editIcon ?? <Pencil />}
          </Button>
        )}
      </span>
    </li>
  );
}
