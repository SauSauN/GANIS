import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";

/**
 * Libellé relié à son champ par un identifiant (et non en l'englobant) : le
 * nom du champ pour les lecteurs d'écran reste le libellé seul, sans le texte
 * de l'option choisie.
 *
 * `form` : libellé des formulaires (comme les fiches), au lieu du petit
 * libellé des cartes compactes.
 */
export function Field({ label, form = false, children }: { label: string; form?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  if (form) {
    return (
      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        {children(id)}
      </div>
    );
  }
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <label htmlFor={id} className="block">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
