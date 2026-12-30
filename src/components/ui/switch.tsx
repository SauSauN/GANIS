import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  /** Appelé au clic : le parent inverse la valeur (ou lance l'enregistrement). */
  onClick: () => void;
  /** Identifiant du texte qui nomme l'interrupteur (titre de la ligne). */
  labelledBy?: string;
  /** Nom de l'interrupteur, quand aucun texte visible ne le nomme. */
  label?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Interrupteur oui / non (`role="switch"`), le même partout : réglages
 * d'apparence, paramètres du projet, notes système… Éteint, il est gris
 * neutre : teinté comme les bordures des champs, il paraissait allumé.
 */
export function Switch({ checked, onClick, labelledBy, label, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50",
        checked ? "bg-primary" : "bg-switch-off",
        className,
      )}
    >
      <span className={cn("inline-block size-5 rounded-full bg-background shadow transition-transform", checked ? "translate-x-5" : "translate-x-0")} />
    </button>
  );
}
