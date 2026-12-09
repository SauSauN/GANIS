import { cn } from "@/lib/utils";

interface StatusMarkProps {
  /** Couleur du statut. */
  color: string;
  /** Avancement du statut, de 0 (à faire) à 1 (terminé). */
  progress: number;
  /** Nom du statut, lu par les lecteurs d'écran et affiché au survol. */
  label?: string;
  className?: string;
}

/**
 * Pastille de statut qui ne repose pas sur la couleur seule : elle se
 * remplit comme un camembert selon l'avancement (vide pour « à faire »,
 * pleine pour « terminé »). Deux statuts voisins restent distincts même
 * pour qui ne distingue pas leurs couleurs.
 */
export function StatusMark({ color, progress, label, className }: StatusMarkProps) {
  const angle = Math.round(Math.min(1, Math.max(0, progress)) * 360);
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      title={label}
      className={cn("inline-block size-2 shrink-0 rounded-full border", className)}
      style={{ borderColor: color, background: `conic-gradient(${color} ${angle}deg, transparent 0)` }}
    />
  );
}

/** Avancement d'un statut d'après sa place dans la liste ordonnée des statuts. */
export function statusProgress<T>(statuses: readonly T[], status: T): number {
  const index = statuses.indexOf(status);
  return statuses.length > 1 && index >= 0 ? index / (statuses.length - 1) : 0;
}
