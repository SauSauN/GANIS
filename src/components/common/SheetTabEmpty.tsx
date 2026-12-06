import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingDots } from "@/components/common/LoadingDots";

/**
 * Sous-onglet vide du second affichage des fiches (planches, trame, liens…) :
 * le même cadre que « Rien dans cette section » des sections (Identité…),
 * une icône, un texte et, s'il y a lieu, un bouton pour commencer.
 */
export function SheetTabEmpty({
  icon: Icon,
  text,
  action,
}: {
  icon: LucideIcon;
  text: ReactNode;
  action?: { label: string; icon?: LucideIcon; busy?: boolean; disabled?: boolean; run: () => void };
}) {
  const ActionIcon = action?.icon;
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center" data-testid="sheet-tab-empty">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
      {action && (
        <Button type="button" variant="outline" size="sm" onClick={action.run} disabled={action.busy || action.disabled}>
          {action.busy ? <LoadingDots /> : ActionIcon && <ActionIcon />}
          {action.label}
        </Button>
      )}
    </div>
  );
}
