import { cn } from "@/lib/utils";

interface ErrorLineProps {
  /** Relie l'erreur à son champ (`aria-describedby`). */
  id?: string;
  message: string | null | undefined;
  className?: string;
}

/*
 * Erreurs d'un formulaire : leur place est toujours réservée, si bien que
 * rien ne bouge quand elles apparaissent. Le rôle `alert` n'est posé que sur
 * un vrai message (une ligne vide n'est pas annoncée).
 *
 * Échec d'une action hors formulaire : `notifyError` (notification).
 */

/** Erreur d'un champ, juste dessous (dernier élément d'un bloc `space-y-2`). */
export function FieldErrorLine({ id, message, className }: ErrorLineProps) {
  return (
    <div id={id} className={cn("-mb-2 min-h-4 text-xs text-destructive", className)}>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}

/** Erreur du formulaire entier, logée dans la marge au-dessus des boutons (`DialogFooter` en `mt-6`). */
export function FormErrorLine({ id, message, className }: ErrorLineProps) {
  return (
    <div id={id} className={cn("mt-2 -mb-4 min-h-5 text-sm text-destructive", className)}>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
