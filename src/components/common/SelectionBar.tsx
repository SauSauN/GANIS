import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck, X } from "lucide-react";
import type { Selection } from "@/lib/useSelection";
import { cn } from "@/lib/utils";

interface SelectionBarProps {
  selection: Selection;
  /** Actions groupées, montrées quand au moins un élément est choisi (facultatif). */
  children?: ReactNode;
  /** Actions montrées quand rien n'est choisi (facultatif). */
  idle?: ReactNode;
  disabled?: boolean;
  /**
   * Dans l'en-tête de la page (liste des notes, corbeille, suivi de
   * fabrication), à la place du bouton principal, que le parent rend
   * `invisible` : sans cadre, hors du flux, pour que l'en-tête et la liste ne
   * bougent pas quand elle apparaît. Le parent est en `relative`.
   */
  inHeader?: boolean;
  className?: string;
}

/** Barre posée dans l'en-tête (voir `inHeader`) : alignée à droite, centrée en hauteur ; sa marge gauche couvre en entier le ⓘ ou le nombre qu'elle atteint sur une page étroite. */
const IN_HEADER =
  "absolute top-1/2 right-0 min-h-9 -translate-y-1/2 flex-nowrap rounded-none border-0 bg-background py-0 pr-0 pl-10 whitespace-nowrap [&>div]:flex-nowrap";

const TEXT_BUTTON =
  "flex h-7 items-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50";

/**
 * Barre de sélection multiple : nombre d'éléments choisis, « Tout
 * sélectionner », « Désélectionner » et actions groupées (restaurer,
 * supprimer, déplacer…).
 */
export function SelectionBar({ selection, children, idle, disabled, inHeader, className }: SelectionBarProps) {
  const { t } = useTranslation("common");

  return (
    <div
      className={cn("flex min-h-11 flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-1.5", inHeader && IN_HEADER, className)}
      role="group"
      aria-label={t("selection.label")}
    >
      <span aria-live="polite" className="text-sm">
        {t("selection.count", { count: selection.count })}
      </span>

      {/* Écrit en toutes lettres : une case à moitié cochée ne dit pas qu'elle
          sélectionne tout. Grisé (et non retiré) quand tout est choisi, pour que
          « Désélectionner » ne vienne pas se placer sous la souris. */}
      <div className="flex items-center gap-1">
        <button type="button" onClick={selection.toggleAll} disabled={disabled || selection.allSelected} className={TEXT_BUTTON}>
          <CheckCheck className="size-3.5" />
          {t("selection.all")}
        </button>
        <button type="button" onClick={selection.clear} disabled={disabled || selection.count === 0} title={t("selection.clear")} className={TEXT_BUTTON}>
          <X className="size-3.5" />
          {/* Page étroite : la croix seule, pour que la barre tienne sur une ligne. */}
          <span className="@max-3xl:sr-only">{t("selection.clear")}</span>
        </button>
      </div>

      {/* Clés distinctes : les boutons ne sont pas réutilisés d'un état à
          l'autre (sinon leurs couleurs s'animent de l'un vers l'autre). */}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {selection.count > 0 ? <Fragment key="actions">{children}</Fragment> : <Fragment key="idle">{idle}</Fragment>}
      </div>
    </div>
  );
}

/** Case à cocher d'une ligne, avec un nom accessible explicite. */
export function SelectionCheckbox({
  selection,
  id,
  label,
  disabled,
}: {
  selection: Selection;
  id: string;
  /** « Sélectionner « Chapitre 3 » ». */
  label: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      className="size-4 shrink-0 accent-primary"
      checked={selection.isSelected(id)}
      onChange={() => selection.toggle(id)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      disabled={disabled}
      aria-label={label}
    />
  );
}
