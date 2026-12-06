import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/**
 * Titre d'une planche d'inspiration. Chaque planche en reçoit un par défaut
 * (« Planche 1 »…), modifiable ; s'il est effacé, on l'indique (« Sans titre »)
 * plutôt que d'afficher une ligne vide.
 */
export function BoardTitle({ name, className }: { name: string; className?: string }) {
  const { t } = useTranslation("workspaceHome");
  const title = name.trim();
  // Titre complet au survol : utile quand il est coupé par « … ».
  return (
    <span className={cn(className, !title && "italic text-muted-foreground")} title={title || t("boards.untitled")}>
      {title || t("boards.untitled")}
    </span>
  );
}
