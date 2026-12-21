import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TriangleAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LoadingDots } from "@/components/common/LoadingDots";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { selectedRefs, type SheetCatalog } from "@/lib/ganixpkgData";
import { fileNameOf } from "@/lib/notify";
import { toast } from "@/stores/toastStore";
import type { Project } from "@/types";
import { SheetPicker } from "./SheetPicker";

interface GanixDataExportDialogProps {
  /** Projet dont on exporte des fiches ; `null` ferme la fenêtre. */
  project: Project | null;
  onClose: () => void;
}

/**
 * Export de données `.ganixpkg` : l'auteur coche des fiches (personnages,
 * lieux, objets…), puis choisit où enregistrer le fichier, à importer
 * ensuite dans un autre projet.
 */
export function GanixDataExportDialog({ project, onClose }: GanixDataExportDialogProps) {
  const { t } = useTranslation(["projects", "common"]);

  const [catalog, setCatalog] = useState<SheetCatalog | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projectId = project?.id;
  const projectName = project?.name;

  // Ouverture : fiches relues, rien n'est coché (on prend ce qu'on veut).
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setCatalog(null);
    setSelected(new Set());
    setError(null);
    setBusy(false);
    setName(t("ganixpkg.data.defaultName", { project: projectName }));

    api
      .listPackageSheets(projectId)
      .then((loaded) => {
        if (!cancelled) setCatalog(loaded);
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e, "projects:ganixpkg.data.loadFailed"));
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, projectName, t]);

  async function handleSave() {
    if (!project || !catalog) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.exportSheets(
        project.id,
        { name: name.trim(), description: "", author: null, sourceProjectType: project.type, sheets: selectedRefs(catalog, selected) },
        t("ganixpkg.export.dialogTitle"),
      );
      if (saved) {
        const { report, path } = saved;
        const notes = [t("ganixpkg.data.exported", { count: report.sheets, file: fileNameOf(path) })];
        if (report.linksLeftOut > 0) notes.push(t("ganixpkg.data.linksLeftOut", { count: report.linksLeftOut }));
        if (report.skipped > 0) notes.push(t("ganixpkg.data.skipped", { count: report.skipped }));
        notes.push(t("ganixpkg.data.notEncrypted"));
        toast({ message: notes.join(" "), tone: "success", duration: 12000, reveal: path });
        onClose();
        return;
      }
    } catch (e) {
      setError(errorText(e, "projects:ganixpkg.export.failed"));
    }
    setBusy(false);
  }

  const empty = catalog?.sheets.length === 0;

  return (
    <Dialog
      className="max-w-4xl"
      open={project !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("ganixpkg.data.exportTitle")}</DialogTitle>
          <DialogDescription>{t("ganixpkg.data.exportDescription")}</DialogDescription>
        </DialogHeader>

        <div className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto pr-1 pb-6">
          {!catalog && !error && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
              <LoadingDots className="size-4" aria-hidden="true" />
              {t("ganixpkg.data.loading")}
            </p>
          )}

          {empty && (
            <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
              <Users className="size-8" aria-hidden="true" />
              {t("ganixpkg.data.empty")}
            </div>
          )}

          {catalog && !empty && (
            <>
              <label className="grid gap-1.5 text-sm font-medium">
                {t("ganixpkg.export.name")}
                <Input
                  value={name}
                  maxLength={120}
                  disabled={busy}
                  placeholder={t("ganixpkg.data.namePlaceholder")}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <SheetPicker catalog={catalog} selected={selected} onChange={setSelected} disabled={busy} />
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                {t("ganixpkg.data.exportWarning")}
              </p>
            </>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter band className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="button" disabled={busy || selected.size === 0 || !name.trim()} onClick={() => void handleSave()}>
            {busy ? t("ganixpkg.export.saving") : t("ganixpkg.export.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
