import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadingDots } from "@/components/common/LoadingDots";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { alreadyInProject, selectedRefs, sheetKey, type DataImportReport, type OpenedData } from "@/lib/ganixpkgData";
import { toast } from "@/stores/toastStore";
import type { Project } from "@/types";
import { PackageIdentity } from "./PackageIdentity";
import { SheetPicker, sheetKindLabel } from "./SheetPicker";

interface GanixDataImportDialogProps {
  /** Projet auquel ajouter les fiches. */
  project: Project | null;
  /** Paquet ouvert et contrôlé ; `null` ferme la fenêtre. */
  data: OpenedData | null;
  onClose: () => void;
  /** Après l'import : les écrans relisent leurs fiches. */
  onImported: (report: DataImportReport) => Promise<void> | void;
}

/**
 * Import de données `.ganixpkg` : l'auteur coche les fiches à ajouter au
 * projet ouvert. Rien n'est remplacé : une fiche dont le nom existe déjà est
 * signalée et décochée ; recochée, elle s'ajoute à côté de l'autre.
 */
export function GanixDataImportDialog({ project, data, onClose, onImported }: GanixDataImportDialogProps) {
  const { t } = useTranslation(["projects", "common"]);

  /** Fiches déjà dans le projet ; `null` tant qu'elles ne sont pas lues. */
  const [existing, setExisting] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projectId = project?.id;

  useEffect(() => {
    if (!projectId || !data) return;
    let cancelled = false;
    setExisting(null);
    setSelected(new Set());
    setBusy(false);
    setError(null);

    api
      .listPackageSheets(projectId)
      .then((current) => {
        if (cancelled) return;
        const known = alreadyInProject(data.catalog.sheets, current.sheets);
        setExisting(known);
        setSelected(new Set(data.catalog.sheets.map(sheetKey).filter((key) => !known.has(key))));
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e, "projects:ganixpkg.data.loadFailed"));
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, data]);

  const duplicates = useMemo(() => [...selected].filter((key) => existing?.has(key)).length, [selected, existing]);

  if (!data || !project) return null;

  async function handleImport() {
    if (!data || !project) return;
    setBusy(true);
    setError(null);
    let report: DataImportReport;
    try {
      report = await api.importSheets(project.id, data.token, selectedRefs(data.catalog, selected));
    } catch (e) {
      setError(`${errorText(e, "projects:ganixpkg.data.importFailed")} ${t("ganixpkg.data.nothingAdded")}`);
      setBusy(false);
      return;
    }
    await onImported(report);

    const notes = [t("ganixpkg.data.imported", { count: report.sheets.length, project: project.name })];
    if (report.linksLeftOut > 0) notes.push(t("ganixpkg.data.linksLeftOut", { count: report.linksLeftOut }));
    if (report.modulesEnabled.length > 0) {
      notes.push(t("ganixpkg.data.modulesEnabled", { count: report.modulesEnabled.length, names: report.modulesEnabled.map(sheetKindLabel).join(", ") }));
    }
    if (report.powersEnabled) notes.push(t("ganixpkg.data.powersEnabled"));
    toast({ message: notes.join(" "), tone: "success", duration: 12000 });
    onClose();
  }

  return (
    <Dialog
      className="max-w-4xl"
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("ganixpkg.data.importTitle")}</DialogTitle>
          <DialogDescription>{t("ganixpkg.data.importDescription", { project: project.name })}</DialogDescription>
        </DialogHeader>

        <div className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto pr-1 pb-6">
          <PackageIdentity info={data.info} />

          {!existing && !error && (
            <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status">
              <LoadingDots className="size-4" aria-hidden="true" />
              {t("ganixpkg.data.loading")}
            </p>
          )}

          {existing && (
            <SheetPicker
              catalog={data.catalog}
              selected={selected}
              onChange={setSelected}
              disabled={busy}
              noteOf={(sheet) => (existing.has(sheetKey(sheet)) ? t("ganixpkg.data.alreadyThere") : null)}
            />
          )}

          {duplicates > 0 && <p className="text-xs text-muted-foreground">{t("ganixpkg.data.duplicates", { count: duplicates })}</p>}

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
          <Button type="button" disabled={busy || selected.size === 0} onClick={() => void handleImport()}>
            {busy ? t("ganixpkg.data.importing") : t("ganixpkg.data.importConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
