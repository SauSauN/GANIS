import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Saisie de confirmation (« Retapez le nom du projet… ») pour une action
 * lourde de conséquences : la confirmation n'est possible que lorsque le
 * texte attendu a été retapé.
 *
 * Même règle que Rust (`project_service::name_confirmed`) : espaces de
 * début et de fin et majuscules ignorés ; un texte attendu vide ne
 * confirme jamais rien.
 */
export function confirmationMatches(expected: string, typed: string): boolean {
  const wanted = expected.trim().toLocaleLowerCase();

  return wanted.length > 0 && typed.trim().toLocaleLowerCase() === wanted;
}

interface TypedConfirmationProps {
  /** Consigne affichée au-dessus du champ (elle cite le texte attendu, sauf si `expected` est donné). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /**
   * Texte attendu. Donné, il s'affiche à part, dans une pastille facile à
   * lire (et à sélectionner), et une coche apparaît dans le champ dès qu'il
   * est bien retapé.
   */
  expected?: string;
}

export function TypedConfirmation({ label, value, onChange, disabled, expected }: TypedConfirmationProps) {
  const { t } = useTranslation("common");
  const id = useId();
  const matched = expected !== undefined && confirmationMatches(expected, value);

  return (
    <div className="mt-4 space-y-2">
      <Label htmlFor={id} className="block leading-relaxed">
        {label}
        {expected !== undefined && (
          <>
            {" "}
            <span className="rounded-md border bg-muted px-1.5 py-0.5 font-mono text-[0.8125rem] font-medium break-all text-foreground select-all">
              {expected}
            </span>
          </>
        )}
      </Label>
      <div className="relative">
        <Input
          id={id}
          value={value}
          placeholder={t("placeholders.typedConfirmation")}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          className={cn(expected !== undefined && "pr-9", matched && "border-success/60")}
          onChange={(event) => onChange(event.target.value)}
        />
        {matched && <Check className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-success" aria-hidden="true" />}
      </div>
    </div>
  );
}
