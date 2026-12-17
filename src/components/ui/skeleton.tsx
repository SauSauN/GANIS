import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Squelettes de chargement : la forme grisée du contenu qui arrive, à sa
 * place, pour que rien ne saute quand il apparaît.
 *
 * Règles :
 * - Un squelette recopie le vrai bloc de l'écran qu'il remplace : mêmes
 *   cadres, mêmes marges, mêmes hauteurs de ligne (`SkeletonLine`), mêmes
 *   colonnes. Rien ne doit bouger quand le contenu arrive. Un écran à la
 *   mise en page unique garde son squelette à côté de lui (carte projet,
 *   manuscrit, lecture de l'intrigue…) ; les blocs partagés sont ici.
 * - Graphe, mur de post-it, chronologie : mise en page imprévisible, on
 *   garde la pastille `TabLoading`.
 * - Comme les messages « Chargement… », il n'apparaît qu'après un court
 *   instant (`loading-delayed`) : un chargement rapide ne fait rien
 *   clignoter.
 * - Il est annoncé une seule fois aux lecteurs d'écran (`role="status"` et
 *   le libellé du chargement) ; les blocs gris, eux, sont muets.
 * - Si le système demande moins d'animations, les blocs restent immobiles.
 */

/** Un bloc gris. Sa forme (hauteur, largeur, arrondi) vient de `className`. */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" data-slot="skeleton" className={cn("skeleton rounded-md", className)} style={style} />;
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

/**
 * Une ligne de texte grisée qui occupe exactement la hauteur de la vraie
 * ligne : la taille de police (« text-sm », « text-2xl »…) se donne dans
 * `className`, la barre fait 70 % de la police. Sert à recopier un vrai
 * bloc d’interface sans que rien ne bouge à l’arrivée du contenu.
 */
export function SkeletonLine({ className, width = "w-2/3" }: { className?: string; width?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex items-center", className)}>
      {"\u200b"}
      <span className={cn("skeleton block h-[0.7em] rounded", width)} />
    </div>
  );
}

/** Largeurs variées et fixes (pas de hasard : le rendu reste le même d'une fois à l'autre). */
const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-2/5", "w-3/5", "w-4/5", "w-1/3"];
export const widthAt = (index: number) => WIDTHS[index % WIDTHS.length];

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

/**
 * Lignes d'un panneau latéral, recopiées des vraies :
 * - `tree` : arborescence (notes, plan, lieux, monde) : place du chevron
 *   (size-6), puis icône et nom, retrait de 0,875 rem par niveau ;
 * - sinon liste simple (planches, intrigues, personnages) : icône et nom.
 * `marker` : la forme devant le nom (icône carrée, pastille de couleur,
 * avatar rond) ; `count` : le nombre à droite (planches, intrigues).
 */
export function SkeletonTree({
  label,
  count = 7,
  tree = false,
  marker = "icon",
  trailing = false,
  className,
}: {
  label: string;
  count?: number;
  tree?: boolean;
  marker?: "icon" | "dot" | "avatar";
  trailing?: boolean;
  className?: string;
}) {
  const depths = [0, 1, 1, 2, 0, 1, 0, 1, 2, 0];
  const markerClass = {
    icon: "size-4 rounded",
    dot: "size-2.5 rounded-full",
    avatar: "size-(--panel-thumb) rounded-full",
  }[marker];
  return (
    <SkeletonStatus label={label} className={cn("px-2 pb-2", className)}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center" style={tree ? { paddingLeft: `${depths[index % depths.length] * 0.875}rem` } : undefined}>
          {tree && <span className="size-6 shrink-0" />}
          <div className={cn("flex min-w-0 flex-1 items-center gap-2 text-sm", tree ? "px-1.5 py-1" : marker === "avatar" ? "px-2 py-1" : "px-2 py-1.5")}>
            <Skeleton className={cn("shrink-0", markerClass)} />
            <SkeletonLine className="min-w-0 flex-1" width={widthAt(index)} />
            {trailing && <SkeletonLine className="text-xs" width="w-3" />}
          </div>
        </div>
      ))}
    </SkeletonStatus>
  );
}

/** Une section repliable de fiche : en-tête (pastille, titre, compteur, flèche) et champs sur deux colonnes. */
function SkeletonSheetSection({ fields, index }: { fields: number; index: number }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-4 border-b px-6 py-5">
        <Skeleton className="size-10 shrink-0 rounded-lg" />
        <SkeletonLine className="min-w-0 flex-1 text-base leading-snug" width={widthAt(index + 4)} />
        <Skeleton className="h-6 w-12 shrink-0 rounded-full" />
        <Skeleton className="size-5 shrink-0 rounded" />
      </div>
      <div className="grid gap-x-4 gap-y-5 px-6 py-6 @md:grid-cols-2">
        {Array.from({ length: fields }, (_, field) => (
          <div key={field} className="space-y-2">
            <SkeletonLine className="text-sm" width="w-24" />
            <Skeleton className="h-9 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fiche (personnage, lieu, élément du monde, élément du plan), recopiée de
 * la vraie : carte de gauche accrochée (17 rem) et sections à droite.
 * `profile` : la carte de gauche de la fiche :
 * - `portrait` (personnage) : portrait, nom, badges, « Fiche remplie » ;
 * - `banner` (lieux, monde) : grande image, nom, badges, emplacement ;
 * - `number` (plan) : pastille du numéro, titre, badges, résumé.
 */
export function SkeletonSheet({ label, profile = "portrait", sections = 3 }: { label: string; profile?: "portrait" | "banner" | "number"; sections?: number }) {
  return (
    <SkeletonStatus label={label} className="@container">
      <div className="grid items-start gap-8 @xl:grid-cols-[17rem_minmax(0,1fr)]">
        {/* Mêmes règles que `profileCardClass` (PageShell). */}
        <div className="rounded-xl border bg-card shadow-sm @xl:sticky @xl:top-8 @xl:h-[min(34rem,calc(100dvh-11rem))] @xl:overflow-hidden">
          <div className="flex flex-col items-center gap-4 px-5 py-5">
            {profile === "portrait" && (
              <div className="mx-auto w-full @xl:w-[min(100%,calc(min(34rem,100dvh-11rem)-20.5rem))]">
                <Skeleton className="aspect-square w-full rounded-xl" />
              </div>
            )}
            {profile === "banner" && (
              <Skeleton className="aspect-square w-full rounded-lg @xl:aspect-auto @xl:h-[calc((min(34rem,100dvh-11rem)-10rem)*0.75)]" />
            )}
            {profile === "number" && <Skeleton className="size-24 rounded-xl" />}
            <div className="w-full space-y-2">
              <SkeletonLine className="justify-center text-lg" width="w-2/3" />
              <div className="flex justify-center gap-1.5">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
            </div>
            {profile === "portrait" ? (
              <div className="w-full space-y-2.5 border-t pt-4">
                <SkeletonLine className="text-xs" width="w-24" />
                {[0, 1, 2].map((row) => (
                  <div key={row} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <SkeletonLine className="flex-1 text-sm" width={widthAt(row + 1)} />
                      <SkeletonLine className="text-xs" width="w-8" />
                    </div>
                    <Skeleton className="h-1.5 rounded-full" />
                  </div>
                ))}
              </div>
            ) : profile === "banner" ? (
              <SkeletonLine className="justify-center self-stretch text-xs" width="w-1/2" />
            ) : (
              <div className="w-full border-t pt-4 text-sm leading-6">
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-2/3" />
              </div>
            )}
          </div>
        </div>
        <div className="@container min-w-0 space-y-8">
          {Array.from({ length: sections }, (_, index) => (
            <SkeletonSheetSection key={index} index={index} fields={index === 0 ? 4 : 2} />
          ))}
        </div>
      </div>
    </SkeletonStatus>
  );
}

/**
 * Avancement (série, film, manga), recopié du vrai : bandeau de trois
 * chiffres (libellé, grand nombre, légende), puis tableau (en-tête, lignes).
 * `title` : le tableau a un titre dans un en-tête (saison).
 */
export function SkeletonStats({ label, rows = 6, title = false, className }: { label: string; rows?: number; title?: boolean; className?: string }) {
  return (
    <SkeletonStatus label={label} className={cn("space-y-6", className)}>
      <div className="grid gap-4 rounded-xl border bg-card p-5 shadow-sm sm:grid-cols-3">
        {[0, 1, 2].map((stat) => (
          <div key={stat} className="space-y-1">
            <SkeletonLine className="text-sm" width="w-24" />
            <SkeletonLine className="text-3xl" width="w-20" />
            <SkeletonLine className="text-xs" width="w-28" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        {title && (
          <div className="border-b px-5 py-3">
            <SkeletonLine className="text-sm" width="w-24" />
          </div>
        )}
        <div className="flex gap-10 border-b px-5 py-4 text-xs">
          <SkeletonLine width="w-16" />
          <SkeletonLine width="w-12" />
          <SkeletonLine className="ml-auto" width="w-12" />
          <SkeletonLine width="w-12" />
        </div>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex min-h-10 items-center gap-4 border-b px-5 text-sm last:border-0">
            <SkeletonLine className="min-w-0 flex-1" width={widthAt(index)} />
            <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
            <SkeletonLine className="w-12 shrink-0 justify-end" width="w-6" />
            <SkeletonLine className="w-12 shrink-0 justify-end" width="w-10" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}

/**
 * Barre de filtres d'une liste de fiches, recopiée de la vraie : recherche
 * qui s'étire, listes déroulantes (leurs largeurs), choix d'affichage.
 */
export function SkeletonFilterBar({ selects = ["w-52"], layouts = 2 }: { selects?: string[]; layouts?: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Skeleton className="h-9 min-w-56 flex-1 rounded-md" />
      {selects.map((width, index) => (
        <Skeleton key={index} className={cn("h-9 rounded-md", width)} />
      ))}
      <Skeleton className="h-9 rounded-md" style={{ width: `${layouts * 2.25}rem` }} />
    </div>
  );
}

/**
 * Cartes de fiche (`ProfileCard` : lieux, monde) : bandeau, vignette
 * carrée arrondie qui le chevauche, nom, étiquette, deux lignes de résumé.
 */
export function SkeletonProfileGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[112.5rem]:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
          <Skeleton className="h-24 rounded-none opacity-60" />
          <div className="-mt-10 flex flex-1 flex-col gap-3 px-5 pb-5">
            <Skeleton className="relative size-20 rounded-xl border-4 border-card" />
            <SkeletonLine className="text-lg" width={widthAt(index)} />
            <Skeleton className="h-5 w-20 rounded-full" />
            <div className="text-sm leading-6">
              <SkeletonLine width="w-full" />
              <SkeletonLine width={widthAt(index + 2)} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Arborescence d'une liste de fiches (lieux, monde) : lignes séparées dans
 * un cadre, retrait de 1,5 rem par niveau, flèche, vignette, nom, étiquette.
 */
export function SkeletonTreeRows({ count = 8, rowClassName = "py-2" }: { count?: number; rowClassName?: string }) {
  const depths = [0, 1, 1, 2, 0, 1, 0, 1, 2, 0];
  return (
    <div className="divide-y overflow-hidden rounded-xl border bg-card">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={cn("flex items-center gap-2 pr-3", rowClassName)}
          style={{ paddingLeft: `${0.75 + depths[index % depths.length] * 1.5}rem` }}
        >
          <span className="size-6 shrink-0" />
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <SkeletonLine className="min-w-0 flex-1 text-sm" width={widthAt(index)} />
            <Skeleton className="hidden h-5 w-20 shrink-0 rounded-full sm:block" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Éditeur de texte (notes, textes des fiches), recopié du vrai : cadre,
 * barre d'outils (boutons, liste des styles), puis paragraphes.
 */
export function SkeletonEditor({ paragraphs = [5, 4, 6] }: { paragraphs?: number[] }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-3">
        {Array.from({ length: 14 }, (_, slot) => (
          <Skeleton key={slot} className={cn("rounded", slot === 2 ? "h-6 w-24" : "size-6", slot === 6 && "ml-2")} />
        ))}
      </div>
      <div className="space-y-6 px-6 py-6 sm:px-10">
        {paragraphs.map((lines, paragraph) => (
          <SkeletonLines key={paragraph} lines={lines} lineClassName="h-3.5" className="space-y-2.5" />
        ))}
      </div>
    </div>
  );
}
