import type { ReactNode } from "react";
import { InfoTip } from "@/components/common/InfoTip";
import { CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Titre d'une carte (formulaire, réglage) avec son explication derrière un
 * petit « i », au lieu d'un long texte sous le titre. Dans les paramètres,
 * tous les titres suivent cette règle, avertissements de suppression compris.
 */
export function TitleWithInfo({ info, className, children }: { info: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <CardTitle className={cn("min-w-0", className)}>{children}</CardTitle>
      <InfoTip>{info}</InfoTip>
    </div>
  );
}

/**
 * Titre d'une page de paramètres (`h1`) : même taille que les titres des
 * cartes, avec l'explication de la page derrière un « i ».
 */
export function PageTitleWithInfo({ info, children }: { info: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <h1 className="min-w-0 font-heading text-base leading-snug font-medium">{children}</h1>
      <InfoTip>{info}</InfoTip>
    </div>
  );
}
