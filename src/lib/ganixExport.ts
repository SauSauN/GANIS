import { askConfirm } from "@/stores/confirmStore";
import type { Project } from "@/types";
import { translate } from "@/i18n/loose";

/**
 * Avant d'exporter un projet **privé** en `.ganix` : le fichier n'est pas
 * chiffré, il sort donc de la protection du compte. L'utilisateur le
 * confirme (avec « Ne plus demander »). Un projet public n'est déjà pas
 * protégé : aucune question.
 */
export function confirmGanixExport(project: Pick<Project, "name" | "visibility">): Promise<boolean> {
  if (project.visibility === "public") return Promise.resolve(true);

  const t = translate;

  return askConfirm({
    title: t("projects:ganix.export.warning.title"),
    description: t("projects:ganix.export.warning.description", { name: project.name }),
    confirmLabel: t("projects:ganix.export.warning.confirm"),
    tone: "danger",
    dontAskAgainKey: "ganix-export-not-encrypted",
  });
}
