import { cn } from "@/lib/utils";

/**
 * Triangle plein des éléments repliables (sections, arborescences, cartes) :
 * vers la droite quand c'est fermé, vers le bas quand c'est ouvert. Les
 * flèches fines restent pour la navigation (précédent, suivant, chemin) et
 * les listes déroulantes.
 */
export function DisclosureIcon({ open = false, className }: { open?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={cn("size-4 shrink-0 transition", open && "rotate-90", className)}>
      {/* Contour arrondi de la même couleur : coins doux, comme les autres icônes. */}
      <path d="M9 6.5v11l7-5.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
