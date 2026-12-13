import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Squelettes de chargement : la forme grisée du contenu qui arrive, à sa
 * place, pour que rien ne saute quand il apparaît.
 *
 * Règles :
 * - Un squelette n'imite qu'une mise en page prévisible (grille de cartes,
 *   liste, arbre, fiche, texte, colonnes). Graphe, mur de post-it,
 *   chronologie : on garde la pastille `TabLoading`.
 * - Comme les messages « Chargement… », il n'apparaît qu'après un court
 *   instant (`loading-delayed`) : un chargement rapide ne fait rien
 *   clignoter.
 * - Il est annoncé une seule fois aux lecteurs d'écran (`role="status"` et
 *   le libellé du chargement) ; les blocs gris, eux, sont muets.
 * - Si le système demande moins d'animations, les blocs restent immobiles.
 */

/** Un bloc gris. Sa forme (hauteur, largeur, arrondi) vient de `className`. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" data-slot="skeleton" className={cn("skeleton rounded-md", className)} />;
}

/**
 * Conteneur d'un squelette : annonce le chargement aux lecteurs d'écran et
 * n'apparaît qu'après un court instant.
 */
export function SkeletonStatus({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} data-testid="skeleton" className={cn("loading-delayed", className)}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Largeurs variées et fixes (pas de hasard : le rendu reste le même d'une fois à l'autre). */
const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-2/5", "w-3/5", "w-4/5", "w-1/3"];
const widthAt = (index: number) => WIDTHS[index % WIDTHS.length];

/** Quelques lignes de texte, la dernière plus courte. */
export function SkeletonLines({ lines = 3, className, lineClassName = "h-3" }: { lines?: number; className?: string; lineClassName?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn(lineClassName, index === lines - 1 && lines > 1 ? "w-2/5" : index % 2 ? "w-11/12" : "w-full")} />
      ))}
    </div>
  );
}

/** Une carte : pastille ou image, titre, deux lignes. */
export function SkeletonCard({ media = "icon", className }: { media?: "icon" | "avatar" | "image" | "none"; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm", className)}>
      {media === "image" && <Skeleton className="aspect-[4/3] w-full rounded-lg" />}
      {media === "icon" && <Skeleton className="size-10 rounded-lg" />}
      {media === "avatar" ? (
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ) : (
        <Skeleton className="h-4 w-2/3" />
      )}
      <SkeletonLines lines={2} />
    </div>
  );
}

/** Grille de cartes (accueil, listes de fiches, galerie…). `className` donne les colonnes de la vraie grille. */
export function SkeletonCardGrid({
  label,
  count = 6,
  media = "icon",
  className = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
  toolbar = false,
}: {
  label: string;
  count?: number;
  media?: "icon" | "avatar" | "image" | "none";
  className?: string;
  /** Barre de recherche et de filtres au-dessus de la grille. */
  toolbar?: boolean;
}) {
  return (
    <SkeletonStatus label={label}>
      {toolbar && <SkeletonToolbar />}
      <div className={className}>
        {Array.from({ length: count }, (_, index) => (
          <SkeletonCard key={index} media={media} />
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** Barre de recherche et de filtres d'une liste. */
export function SkeletonToolbar({ className }: { className?: string }) {
  return (
    <div className={cn("mb-4 flex items-center gap-3", className)}>
      <Skeleton className="h-9 min-w-56 flex-1 rounded-lg" />
      <Skeleton className="h-9 w-28 rounded-lg" />
      <Skeleton className="h-9 w-20 rounded-lg" />
    </div>
  );
}

/** Lignes d'arbre d'un panneau latéral : icône (ou avatar rond) et nom. */
export function SkeletonTree({ label, count = 7, round = false, className }: { label: string; count?: number; round?: boolean; className?: string }) {
  return (
    <SkeletonStatus label={label} className={cn("space-y-1 px-2 pb-2", className)}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={cn("flex items-center gap-2 px-2 py-1.5", index % 3 === 2 && "pl-6")}>
          <Skeleton className={cn("size-4 shrink-0", round ? "rounded-full" : "rounded")} />
          <Skeleton className={cn("h-3", widthAt(index))} />
        </div>
      ))}
    </SkeletonStatus>
  );
}

/** Liste de lignes encadrées (notes, glossaire, historique, corbeille…). */
export function SkeletonList({
  label,
  count = 6,
  icon = true,
  toolbar = false,
  className,
}: {
  label: string;
  count?: number;
  icon?: boolean;
  toolbar?: boolean;
  className?: string;
}) {
  return (
    <SkeletonStatus label={label} className={className}>
      {toolbar && <SkeletonToolbar />}
      <div className="divide-y rounded-xl border bg-card shadow-sm">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-4 py-3">
            {icon && <Skeleton className="size-8 shrink-0 rounded-lg" />}
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={cn("h-3.5", widthAt(index))} />
              <Skeleton className={cn("h-3", widthAt(index + 3), "opacity-70")} />
            </div>
            <Skeleton className="h-3 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** Une carte de formulaire : en-tête et quelques champs. */
function SkeletonFormCard({ fields = 3 }: { fields?: number }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="border-b px-6 py-5">
        <Skeleton className="h-4 w-1/3" />
      </div>
      <div className="space-y-5 px-6 py-6">
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className={cn("rounded-lg", index === fields - 1 ? "h-20" : "h-9")} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fiche (personnage, lieu, élément du monde, note…) : carte de profil à
 * gauche, formulaires à droite. `profile={false}` : formulaires seuls.
 */
export function SkeletonSheet({ label, profile = true, cards = 2 }: { label: string; profile?: boolean; cards?: number }) {
  return (
    <SkeletonStatus label={label} className={cn("grid gap-6", profile && "@xl:grid-cols-[18rem_minmax(0,1fr)]")}>
      {profile && (
        <div className="flex flex-col items-center gap-4 self-start rounded-xl border bg-card p-6 shadow-sm">
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-5 w-2/3" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>
          <Skeleton className="h-3 w-1/2" />
        </div>
      )}
      <div className="space-y-6">
        {Array.from({ length: cards }, (_, index) => (
          <SkeletonFormCard key={index} fields={index === 0 ? 3 : 2} />
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** Texte à lire (manuscrit, lecture) : titres de chapitre et paragraphes. */
export function SkeletonText({ label, sections = 2, className }: { label: string; sections?: number; className?: string }) {
  return (
    <SkeletonStatus label={label} className={cn("mx-auto w-full max-w-2xl space-y-10", className)}>
      {Array.from({ length: sections }, (_, section) => (
        <div key={section} className="space-y-6">
          <Skeleton className="mx-auto h-6 w-1/3" />
          {[5, 4, 6].map((lines, paragraph) => (
            <SkeletonLines key={paragraph} lines={lines} lineClassName="h-3.5" className="space-y-2.5" />
          ))}
        </div>
      ))}
    </SkeletonStatus>
  );
}

/** Tableau en colonnes de cartes (intrigue, découpage…). */
export function SkeletonColumns({
  label,
  columns = 4,
  cards = [3, 2, 4, 2],
  className,
}: {
  label: string;
  columns?: number;
  cards?: number[];
  className?: string;
}) {
  return (
    <SkeletonStatus label={label} className={cn("flex min-h-0 gap-4 overflow-hidden p-4", className)}>
      {Array.from({ length: columns }, (_, column) => (
        <div key={column} className="flex w-72 shrink-0 flex-col gap-3 rounded-xl border bg-muted/30 p-3">
          <Skeleton className="h-4 w-1/2" />
          {Array.from({ length: cards[column % cards.length] }, (_, index) => (
            <div key={index} className="space-y-2 rounded-lg border bg-card p-3 shadow-sm">
              <Skeleton className={cn("h-3.5", widthAt(column + index))} />
              <SkeletonLines lines={2} />
            </div>
          ))}
        </div>
      ))}
    </SkeletonStatus>
  );
}

/** Tableau de bord d'avancement : chiffres clés puis barres. */
export function SkeletonStats({ label, tiles = 4, bars = 5, className }: { label: string; tiles?: number; bars?: number; className?: string }) {
  return (
    <SkeletonStatus label={label} className={cn("space-y-6", className)}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: tiles }, (_, index) => (
          <div key={index} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-7 w-1/3" />
          </div>
        ))}
      </div>
      <div className="space-y-4 rounded-xl border bg-card p-6 shadow-sm">
        <Skeleton className="h-4 w-1/4" />
        {Array.from({ length: bars }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="h-3 w-28 shrink-0" />
            <Skeleton className={cn("h-2.5 rounded-full", widthAt(index + 1))} />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** Grille de pages (chemin de fer) : des feuilles au format de la page. */
export function SkeletonPages({
  label,
  count = 12,
  aspect = "aspect-[1/1.414]",
  className,
}: {
  label: string;
  count?: number;
  aspect?: string;
  className?: string;
}) {
  return (
    <SkeletonStatus label={label} className={cn("grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-4", className)}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className={cn("w-full rounded-sm", aspect)} />
          <Skeleton className="mx-auto h-3 w-8" />
        </div>
      ))}
    </SkeletonStatus>
  );
}

/** Lignes indentées d'un plan (structure, sections d'un nœud). */
export function SkeletonOutline({ label, count = 8, className }: { label: string; count?: number; className?: string }) {
  const depths = [0, 1, 1, 2, 2, 1, 0, 1, 2, 1];
  return (
    <SkeletonStatus label={label} className={cn("space-y-2", className)}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm"
          style={{ marginLeft: `${depths[index % depths.length] * 1.5}rem` }}
        >
          <Skeleton className="size-5 shrink-0 rounded" />
          <Skeleton className={cn("h-3.5", widthAt(index))} />
        </div>
      ))}
    </SkeletonStatus>
  );
}
