import { useId, type ReactNode } from "react";

/**
 * Libellé relié à son champ par un identifiant (et non en l'englobant) : le
 * nom du champ pour les lecteurs d'écran reste le libellé seul, sans le texte
 * de l'option choisie.
 */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <label htmlFor={id} className="block">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
