import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { PackageOpen, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/errors";
import { applyPackage, packageSections, type ApplyReport, type PackageFile, type PackageSectionId } from "@/lib/ganixpkg";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { usesMangaTools, type Project } from "@/types";
import { sectionReplaces, sectionSummary } from "./ganixPackageSummary";

const DATE_LOCALES = { fr, en: enUS } as const;

interface GanixPackageImportDialogProps {
  /** Projet auquel appliquer le paquet. */
  project: Project | null;
  /** Paquet ouvert et contrôlé ; `null` ferme la fenêtre. */
  pkg: PackageFile | null;
  onClose: () => void;
  /** Après application (même partielle) : les écrans relisent leurs réglages. */
  onApplied: (report: ApplyReport) => Promise<void> | void;
}

/**
 * Aperçu d'un paquet `.ganixpkg` avant de l'appliquer au projet ouvert :
 * l'auteur coche les parties voulues. Les listes, types et mots s'ajoutent
 * à l'existant ; le découpage et les niveaux de détail remplacent ceux du
 * projet. Rien n'est jamais supprimé.
 */
export function GanixPackageImportDialog({ project, pkg, onClose, onApplied }: GanixPackageImportDialogProps) {
  const { t, i18n } = useTranslation(["projects", "common", "structure"]);
  const language = i18n.resolvedLanguage === "en" ? "en" : "fr";

  const [selected, setSelected] = useState<Set<PackageSectionId>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<Array<{ section: PackageSectionId; message: string }>>([]);

  const isManga = usesMangaTools(project?.type);
  const usable = (section: PackageSectionId) => section !== "manga" || isManga;

  // Nouveau paquet : tout ce qui s'applique à ce projet est coché.
  useEffect(() => {
    setSelected(new Set(pkg ? packageSections(pkg.content).filter((s) => s !== "manga" || usesMangaTools(project?.type)) : []));
    setBusy(false);
    setFailures([]);
  }, [pkg, project?.type]);

  if (!pkg || !project) return null;

  const sections = packageSections(pkg.content);
  const replacing = [...selected].some((section) => sectionReplaces(section, pkg.content));
  const createdAt = (() => {
    const date = new Date(pkg.info.createdAt);
    return Number.isNaN(date.getTime()) ? pkg.info.createdAt : format(date, "d MMM yyyy", { locale: DATE_LOCALES[language] });
  })();
  const sourceType = pkg.info.sourceProjectType;

  function toggle(section: PackageSectionId) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }

  async function handleApply() {
    if (!pkg || !project) return;
    setBusy(true);
    setFailures([]);
    const report = await applyPackage(project.id, project.type, pkg.content, selected);
    await onApplied(report);

    const notes: string[] = [];
    if (report.termsAdded > 0) notes.push(t("ganixpkg.import.termsAdded", { count: report.termsAdded }));
    if (report.termsSkipped > 0) notes.push(t("ganixpkg.import.termsSkipped", { count: report.termsSkipped }));

    if (report.failed.length === 0) {
      toast({ message: [t("ganixpkg.import.done", { project: project.name }), ...notes].join(" "), tone: "success", duration: 8000 });
      onClose();
      return;
    }

    // Échec partiel : la fenêtre reste ouverte avec le détail.
    setFailures(report.failed.map(({ section, error }) => ({ section, message: errorText(error) })));
    setSelected(new Set(report.failed.map(({ section }) => section)));
    setBusy(false);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("ganixpkg.import.title")}</DialogTitle>
          <DialogDescription>{t("ganixpkg.import.description", { project: project.name })}</DialogDescription>
        </DialogHeader>

        <div className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          {/* Identité du paquet */}
          <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <PackageOpen className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {pkg.info.name}
                {pkg.info.author && <span className="font-normal text-muted-foreground"> · {t("ganixpkg.import.by", { author: pkg.info.author })}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("ganixpkg.import.createdAt", { date: createdAt, app: pkg.info.createdWith })}
                {sourceType && ` · ${t("ganixpkg.import.from", { type: t(`types.${sourceType}`, { defaultValue: sourceType }) })}`}
              </p>
              {pkg.info.description && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{pkg.info.description}</p>}
            </div>
          </div>

          {/* Parties */}
          <fieldset className="space-y-2">
            {sections.map((section) => {
              const disabled = busy || !usable(section);
              const replaces = sectionReplaces(section, pkg.content);
              return (
                <label
                  key={section}
                  className={cn("flex items-start gap-3 rounded-lg border p-3", disabled ? "opacity-60" : "cursor-pointer hover:bg-accent/40")}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-primary"
                    checked={selected.has(section)}
                    disabled={disabled}
                    onChange={() => toggle(section)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {t(`ganixpkg.sections.${section}`)}
                      <span className="rounded border px-1.5 py-px text-[0.7rem] font-normal text-muted-foreground">
                        {replaces ? t("ganixpkg.effects.replace") : t("ganixpkg.effects.merge")}
                      </span>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {usable(section) ? sectionSummary(section, pkg.content) : t("ganixpkg.import.mangaOnly")}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          {replacing && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              {t("ganixpkg.import.replaceWarning")}
            </p>
          )}

          {failures.length > 0 && (
            <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">{t("ganixpkg.import.partial")}</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {failures.map(({ section, message }) => (
                  <li key={section}>
                    <span className="font-medium">{t(`ganixpkg.sections.${section}`)}</span> : {message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {failures.length > 0 ? t("common:actions.close", { defaultValue: t("common:actions.cancel") }) : t("common:actions.cancel")}
          </Button>
          <Button type="button" disabled={busy || selected.size === 0} onClick={() => void handleApply()}>
            {busy ? t("ganixpkg.import.applying") : t("ganixpkg.import.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
