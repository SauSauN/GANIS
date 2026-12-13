import { fileNameOf } from "@/lib/notify";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, Download, FileText, FileType } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { ActionMenu } from "@/components/documents/ActionMenu";
import { api } from "@/lib/api";
import { exportFileName } from "@/lib/novel";
import { renderDocument, type ExportDocument, type ExportFormat } from "@/lib/novelExport";
import { parsePublishingSettings, type ExportLayout } from "@/lib/publishing";
import { toast } from "@/stores/toastStore";
import { IconSwap } from "@/components/common/IconSwap";

interface ExportMenuProps {
  /** Libellé du bouton (« Exporter »). */
  label: string;
  /** Titre de la fenêtre d'enregistrement. */
  dialogTitle: string;
  /** Nom du fichier, sans extension. */
  fileBase: string;
  /** Document à exporter, construit au moment du clic. */
  build: () => ExportDocument;
  /** Export Fountain en plus (scénario de série) : texte construit au clic, et son libellé. */
  fountain?: { label: string; build: () => string };
  /** Rendu propre au document (scénario au format standard), à la place de `build`. */
  render?: (format: ExportFormat) => Promise<Uint8Array>;
  disabled?: boolean;
  /**
   * Projet dont la mise en page s'applique (Paramètres du projet › Mise en
   * page des exports) : manuscrit, lecture complète, dossier éditorial.
   * Absent : mise en page d'origine.
   */
  projectId?: string;
  /** Export EPUB en plus (livre pour liseuse). */
  epub?: boolean;
  /**
   * Second document proposé dans le même menu (script pour le lettreur) :
   * ses formats Word, PDF et texte, sous un intitulé, après une séparation.
   */
  alternate?: { label: string; fileBase: string; build: () => ExportDocument };
}

/** Mise en page du projet, lue au moment de l'export (`undefined` : celle d'origine). */
async function projectLayout(projectId: string | undefined): Promise<ExportLayout | undefined> {
  if (!projectId) return undefined;
  try {
    return parsePublishingSettings((await api.getPublishingSettings(projectId)).data).export;
  } catch {
    return undefined;
  }
}

/**
 * Bouton « Exporter » : Word, PDF ou texte brut. Le fichier est créé dans
 * GANIS, puis enregistré à l'emplacement choisi dans la fenêtre du système.
 */
export function ExportMenu({ label, dialogTitle, fileBase, build, fountain, render, disabled, projectId, epub, alternate }: ExportMenuProps) {
  const { t } = useTranslation("novel");
  const [busy, setBusy] = useState(false);

  async function run(format: ExportFormat | "fountain", second = false) {
    setBusy(true);
    try {
      if (second && alternate) {
        const bytes = await renderDocument(alternate.build(), format as ExportFormat);
        const path = await api.saveExportFile(exportFileName(alternate.fileBase, format), dialogTitle, bytes);
        if (path) toast({ tone: "success", message: t("manuscript.exported", { file: fileNameOf(path) }), reveal: path });
        return;
      }
      const bytes =
        format === "fountain"
          ? new TextEncoder().encode(fountain?.build() ?? "")
          : render
            ? await render(format)
            : await renderDocument(build(), format, await projectLayout(projectId));
      const path = await api.saveExportFile(exportFileName(fileBase, format), dialogTitle, bytes);
      if (path) toast({ tone: "success", message: t("manuscript.exported", { file: fileNameOf(path) }), reveal: path });
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error && e.message ? e.message : t("manuscript.exportFailed") });
    } finally {
      setBusy(false);
    }
  }

  if (disabled || busy) {
    return (
      <span className="inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm text-muted-foreground opacity-70">
        <IconSwap state={busy}>{busy ? <LoadingDots className="size-4" /> : <Download className="size-4" />}</IconSwap>
        {busy ? t("manuscript.exporting") : label}
      </span>
    );
  }

  return (
    <ActionMenu
      label={label}
      className="h-8 w-auto gap-2 border px-3 text-sm text-foreground"
      trigger={
        <>
          <Download className="size-4" />
          {label}
        </>
      }
      items={[
        { id: "docx", label: t("manuscript.exportWord"), icon: FileText, run: () => void run("docx") },
        { id: "pdf", label: t("manuscript.exportPdf"), icon: FileType, run: () => void run("pdf") },
        ...(epub ? [{ id: "epub", label: t("manuscript.exportEpub"), icon: BookOpen, run: () => void run("epub") }] : []),
        { id: "txt", label: t("manuscript.exportText"), icon: FileText, separated: true, run: () => void run("txt") },
        ...(fountain ? [{ id: "fountain", label: fountain.label, icon: FileText, run: () => void run("fountain") }] : []),
        ...(alternate
          ? [
              {
                id: "alt-docx",
                label: t("manuscript.alternate", { what: alternate.label, format: t("manuscript.exportWord") }),
                icon: FileText,
                separated: true,
                run: () => void run("docx", true),
              },
              {
                id: "alt-pdf",
                label: t("manuscript.alternate", { what: alternate.label, format: t("manuscript.exportPdf") }),
                icon: FileType,
                run: () => void run("pdf", true),
              },
              {
                id: "alt-txt",
                label: t("manuscript.alternate", { what: alternate.label, format: t("manuscript.exportText") }),
                icon: FileText,
                run: () => void run("txt", true),
              },
            ]
          : []),
      ]}
    />
  );
}
