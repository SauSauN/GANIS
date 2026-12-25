import { useTranslation } from "react-i18next";

import { BackupList } from "@/components/project-settings/BackupList";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Project } from "@/types";

interface ProjectBackupsDialogProps {
  /** Projet dont on montre les copies ; `null` : fenêtre fermée. */
  project: Project | null;
  onClose: () => void;
  onRestored: () => void;
}

/**
 * Copies de sécurité d'un projet, depuis le tableau de bord : le projet n'a
 * pas besoin de s'ouvrir (base abîmée ou disparue).
 */
export function ProjectBackupsDialog({ project, onClose, onRestored }: ProjectBackupsDialogProps) {
  const { t } = useTranslation(["projectSettings", "common"]);

  return (
    <Dialog open={project !== null} onOpenChange={(open) => !open && onClose()} guardInput={false}>
      <DialogHeader>
        <DialogTitle>{t("backups.dialog.title", { name: project?.name ?? "" })}</DialogTitle>
        <DialogDescription>{t("backups.dialog.description")}</DialogDescription>
      </DialogHeader>

      <div className="mt-4 max-h-[50vh] overflow-y-auto">
        {project && <BackupList key={project.id} projectId={project.id} opened={false} onRestored={onRestored} />}
      </div>

      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common:actions.close")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
