import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Sous-onglet vide du second affichage des fiches (planches, trame, liens…) :
 * le même cadre que « Rien dans cette section » des sections (Identité…),
 * une icône et un texte. Jamais de bouton dans le cadre : le bouton pour
 * relier ou ajouter est au-dessus, à droite (boutons de la carte).
 */
export function SheetTabEmpty({ icon: Icon, text }: { icon: LucideIcon; text: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center" data-testid="sheet-tab-empty">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
