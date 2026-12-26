import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TypedConfirmation, confirmationMatches } from "@/components/common/TypedConfirmation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Project } from "@/types";

interface ProjectDeleteDialogProps {
  /** Projet à mettre à la corbeille ; `null` : fenêtre fermée. */
  project: Project | null;
  busy: boolean;
  onCancel: () => void;
  /** Nom retapé (projet public), vérifié aussi par Rust. */
  onConfirm: (confirmName?: string) => void;
}

/**
 * Confirmation avant de mettre un projet à la corbeille (tableau de bord et
 * paramètres du projet).
 *
 * Un projet public est partagé par toutes les personnes de l'ordinateur :
 * elles le perdent aussi. Son nom doit donc être retapé, comme pour le
 * rendre privé.
 */
export function ProjectDeleteDialog({ project, busy, onCancel, onConfirm }: ProjectDeleteDialogProps) {
  const { t } = useTranslation(["dashboard", "common"]);
  const [typed, setTyped] = useState("");
  const isPublic = project?.visibility === "public";
  const confirmed = !isPublic || confirmationMatches(project.name, typed);

  useEffect(() => setTyped(""), [project?.id]);

  return (
    <Dialog
      role="alertdialog"
      open={project !== null}
      guardInput={false}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (confirmed && !busy) onConfirm(isPublic ? typed : undefined);
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("delete.title")}</DialogTitle>
          <DialogDescription>{t("delete.description", { name: project?.name ?? "" })}</DialogDescription>
        </DialogHeader>

        {isPublic && (
          <>
            <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{t("delete.publicWarning")}</p>
            <TypedConfirmation label={t("delete.typeName")} expected={project.name} value={typed} onChange={setTyped} disabled={busy} />
          </>
        )}

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={busy || !confirmed}>
            {busy ? t("delete.deleting") : t("delete.confirm")}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
