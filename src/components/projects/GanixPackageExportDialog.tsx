import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PackageOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/common/InfoTip";
import { LoadingDots } from "@/components/common/LoadingDots";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import {
  buildPackageContent,
  exportableSections,
  isContentEmpty,
  loadPackageSources,
  unreadableModules,
  type PackageSectionId,
  type PackageSources,
} from "@/lib/ganixpkg";
import { fileNameOf } from "@/lib/notify";
import { toast } from "@/stores/toastStore";
import type { Project } from "@/types";
import { sectionLabel, sectionSummary } from "./ganixPackageSummary";
import { textareaClass as sharedArea } from "@/components/ui/field";

interface GanixPackageExportDialogProps {
  /** Projet dont on exporte les modèles ; `null` ferme la fenêtre. */
  project: Project | null;
  onClose: () => void;
}

const textareaClass = sharedArea("min-h-20 px-2.5");

/**
 * Export d'un paquet `.ganixpkg` : l'auteur coche les parties (et les mots
 * du glossaire) à mettre dans le paquet, lui donne un nom, puis choisit où
 * l'enregistrer. Aucun contenu du projet n'y entre.
 */
export function GanixPackageExportDialog({ project, onClose }: GanixPackageExportDialogProps) {
  const { t } = useTranslation(["projects", "common", "structure"]);

  const [sources, setSources] = useState<PackageSources | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<PackageSectionId>>(new Set());
  const [terms, setTerms] = useState<Set<string>>(new Set());
  const [showTerms, setShowTerms] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projectId = project?.id;
  const projectType = project?.type;
  const projectName = project?.name;

  // Ouverture : réglages du projet relus, tout est coché.
  useEffect(() => {
    if (!projectId || !projectType) return;
    let cancelled = false;
    setSources(null);
    setLoadError(null);
    setError(null);
    setBusy(false);
    setShowTerms(false);
    setName(t("ganixpkg.export.defaultName", { project: projectName }));
    setDescription("");

    loadPackageSources(projectId, projectType)
      .then((loaded) => {
        if (cancelled) return;
        setSources(loaded);
        setSelected(new Set(exportableSections(loaded)));
        setTerms(new Set(loaded.glossary.map((term) => term.id)));
      })
      .catch((e) => {
        if (!cancelled) setLoadError(errorText(e, "projects:ganixpkg.export.loadFailed"));
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, projectType, projectName, t]);

  const sections = useMemo(() => (sources ? exportableSections(sources) : []), [sources]);
  // Aperçu complet (toutes les parties) pour les résumés.
  const preview = useMemo(
    () => (sources ? buildPackageContent(sources, new Set(sections), new Set(sources.glossary.map((term) => term.id))) : null),
    [sources, sections],
  );
  const content = useMemo(() => (sources ? buildPackageContent(sources, selected, terms) : null), [sources, selected, terms]);
  const empty = !content || isContentEmpty(content);

  function toggle(section: PackageSectionId) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }

  function toggleTerm(id: string) {
    setTerms((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSave() {
    if (!project || !content) return;
    setBusy(true);
    setError(null);
    try {
      const path = await api.exportPackage(
        { name: name.trim(), description: description.trim(), author: author.trim() || null, sourceProjectType: project.type, content },
        t("ganixpkg.export.dialogTitle"),
      );
      if (path) {
        toast({
          message: `${t("ganixpkg.export.done", { file: fileNameOf(path) })} ${t("ganixpkg.export.notEncrypted")}`,
          tone: "success",
          duration: 10000,
          reveal: path,
        });
        onClose();
        return;
      }
    } catch (e) {
      setError(errorText(e, "projects:ganixpkg.export.failed"));
    }
    setBusy(false);
  }

  return (
    <Dialog
      open={project !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle className="flex items-center gap-2">
              <PackageOpen className="size-5 text-muted-foreground" aria-hidden="true" />
              {t("ganixpkg.export.title")}
            </DialogTitle>
            <InfoTip>{t("ganixpkg.export.info")}</InfoTip>
          </div>
          <DialogDescription>{t("ganixpkg.export.description")}</DialogDescription>
        </DialogHeader>

        {sources && unreadableModules(sources).length > 0 && <UnreadableNotice />}

        {!sources && !loadError && (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <LoadingDots className="size-4" aria-hidden="true" />
            {t("ganixpkg.export.loading")}
          </p>
        )}
        {loadError && (
          <p role="alert" className="py-4 text-sm text-destructive">
            {loadError}
          </p>
        )}

        {sources && preview && (
          <div className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            <div className="grid gap-3">
              <label className="grid gap-1.5 text-sm font-medium">
                {t("ganixpkg.export.name")}
                <Input
                  value={name}
                  maxLength={120}
                  disabled={busy}
                  placeholder={t("ganixpkg.export.namePlaceholder")}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                {t("ganixpkg.export.descriptionLabel")}
                <textarea
                  className={textareaClass}
                  value={description}
                  maxLength={2000}
                  disabled={busy}
                  placeholder={t("ganixpkg.export.descriptionPlaceholder")}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                {t("ganixpkg.export.author")}
                <Input
                  value={author}
                  maxLength={120}
                  disabled={busy}
                  placeholder={t("ganixpkg.export.authorPlaceholder")}
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </label>
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">{t("ganixpkg.export.contents")}</legend>
              {sections.map((section) => (
                <div key={section} className="rounded-lg border">
                  <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-accent/40">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={selected.has(section)}
                      disabled={busy}
                      onChange={() => toggle(section)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{sectionLabel(section)}</span>
                      <span className="block text-xs text-muted-foreground">{sectionSummary(section, preview)}</span>
                    </span>
                  </label>

                  {section === "glossary" && selected.has("glossary") && (
                    <div className="border-t px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="text-muted-foreground">
                          {t("ganixpkg.export.termsSelected", { count: terms.size, total: sources.glossary.length })}
                        </span>
                        <button type="button" className="text-primary hover:underline" onClick={() => setShowTerms((v) => !v)}>
                          {showTerms ? t("ganixpkg.export.hideTerms") : t("ganixpkg.export.chooseTerms")}
                        </button>
                        {showTerms && (
                          <>
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => setTerms(new Set(sources.glossary.map((term) => term.id)))}
                            >
                              {t("ganixpkg.export.allTerms")}
                            </button>
                            <button type="button" className="text-primary hover:underline" onClick={() => setTerms(new Set())}>
                              {t("ganixpkg.export.noTerms")}
                            </button>
                          </>
                        )}
                      </div>
                      {showTerms && (
                        <ul className="mt-2 grid max-h-48 gap-0.5 overflow-y-auto sm:grid-cols-2">
                          {sources.glossary.map((term) => (
                            <li key={term.id}>
                              <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-accent/40">
                                <input
                                  type="checkbox"
                                  className="size-3.5 accent-primary"
                                  checked={terms.has(term.id)}
                                  disabled={busy}
                                  onChange={() => toggleTerm(term.id)}
                                />
                                <span className="truncate">{term.term}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </fieldset>

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="button" disabled={busy || empty || !name.trim()} onClick={() => void handleSave()}>
            {busy ? t("ganixpkg.export.saving") : t("ganixpkg.export.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
