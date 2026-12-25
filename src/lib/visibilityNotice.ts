import i18n from "@/i18n";
import { toast } from "@/stores/toastStore";
import type { VisibilityChange } from "@/types";

/**
 * Annonce le nouvel état d'un projet après un changement de visibilité.
 *
 * Devenu privé sans nouvelle copie de sécurité, il n'en a aucune
 * d'utilisable (les anciennes ont l'ancienne clé) : c'est dit clairement,
 * à la place du simple message de réussite.
 */
export function announceVisibility({ project, backupFailed }: VisibilityChange) {
  if (backupFailed) toast({ tone: "error", message: i18n.t("projects:visibility.madePrivateNoBackup", { name: project.name }) });
  else
    toast({
      tone: "success",
      message: i18n.t(project.visibility === "private" ? "projects:visibility.madePrivate" : "projects:visibility.madePublic", { name: project.name }),
    });
}
