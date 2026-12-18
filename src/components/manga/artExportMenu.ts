import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileImage, FileType, ScrollText } from "lucide-react";
import type { MenuItem } from "@/components/documents/ActionMenu";
import { api } from "@/lib/api";
import { artToPdf, artToStrips, artToZip, safeFileName, type ArtItem } from "@/lib/artExport";
import { loadDocumentBlob } from "@/lib/documents";
import { exportFileName } from "@/lib/novel";
import { fileNameOf } from "@/lib/notify";
import { isExtraItem, type FlatplanItem, type VolumeExtras } from "@/lib/manga";
import { toast } from "@/stores/toastStore";
import type { MangaExtraPage, StructureDocument, StructureNode } from "@/types";

/** Largeur et hauteur des morceaux de la bande verticale (format courant des plateformes de webtoon). */
export const STRIP_WIDTH = 800;
export const STRIP_SLICE = 1280;

interface ArtExportInput {
  projectId: string;
  /** Nom de base des fichiers (projet, tome). */
  fileBase: string;
  /** Pages intérieures dans l'ordre d'impression. */
  items: FlatplanItem[];
  /** Couvertures du tome (hors des pages intérieures). */
  extras: VolumeExtras;
  /** Dessin attribué à chaque page du récit. */
  art: Map<string, StructureDocument>;
  /** Nom d'une page du récit / d'une page hors récit dans l'export. */
  pageLabel: (item: FlatplanItem) => string;
  extraLabel: (extra: MangaExtraPage, folio: number | null) => string;
  /** Webtoon : bande verticale par épisode (chapitre) en plus. */
  webtoon: boolean;
  labelOf: (node: StructureNode) => string;
  disabled: boolean;
}

/**
 * Entrées « Exporter les planches » du menu du chemin de fer : PDF, images
 * d'origine (.zip) et, pour un webtoon, la bande verticale de chaque
 * épisode. Les dessins sont assemblés sans être modifiés ; les fichiers
 * produits ne sont pas chiffrés (le message le rappelle).
 */
export function useArtExportItems(input: ArtExportInput): MenuItem[] {
  const { t } = useTranslation("manga");
  const [busy, setBusy] = useState(false);

  const extraItem = (extra: MangaExtraPage, folio: number | null): ArtItem => ({
    label: input.extraLabel(extra, folio),
    load: extra.hasArt ? async () => new Blob([await api.getMangaExtraArt(input.projectId, extra.id)]) : null,
  });

  /** Planches dans l'ordre : couverture, pages intérieures, quatrième. */
  function artItems(): ArtItem[] {
    const inner = input.items.map((item): ArtItem => {
      if (isExtraItem(item)) return extraItem(item.extra, item.folio);
      const document = input.art.get(item.page.id);
      return {
        label: input.pageLabel(item),
        fileName: document?.name,
        load: document ? () => loadDocumentBlob(input.projectId, document) : null,
      };
    });
    return [
      ...(input.extras.cover ? [extraItem(input.extras.cover, null)] : []),
      ...inner,
      ...(input.extras.backCover ? [extraItem(input.extras.backCover, null)] : []),
    ];
  }

  async function save(fileName: string, bytes: Uint8Array, missing: number) {
    const path = await api.saveExportFile(fileName, t("artExport.dialogTitle"), bytes);
    if (!path) return;
    toast({
      tone: "success",
      message: [t("artExport.done", { file: fileNameOf(path) }), missing ? t("artExport.missing", { count: missing }) : "", t("artExport.unencrypted")]
        .filter(Boolean)
        .join(" "),
      reveal: path,
    });
  }

  async function run(kind: "pdf" | "zip" | "strip") {
    setBusy(true);
    try {
      if (kind === "pdf") {
        const { bytes, missing } = await artToPdf(artItems(), input.fileBase, (label) => t("artExport.noArt", { label }));
        await save(exportFileName(`${input.fileBase} — ${t("artExport.suffix")}`, "pdf"), bytes, missing);
      } else if (kind === "zip") {
        const { bytes, missing } = await artToZip(artItems());
        await save(exportFileName(`${input.fileBase} — ${t("artExport.suffix")}`, "zip"), bytes, missing);
      } else {
        // Une bande par épisode (chapitre) : un dossier par épisode dans l'archive.
        const { default: JSZip } = await import("jszip");
        const zip = new JSZip();
        let missing = 0;
        const episodes = new Map<string, { node: StructureNode; items: ArtItem[] }>();
        for (const item of input.items) {
          if (isExtraItem(item) || !item.chapter) continue;
          const document = input.art.get(item.page.id);
          const entry = episodes.get(item.chapter.id) ?? { node: item.chapter, items: [] };
          entry.items.push({ label: input.pageLabel(item), load: document ? () => loadDocumentBlob(input.projectId, document) : null });
          episodes.set(item.chapter.id, entry);
        }
        for (const { node, items } of episodes.values()) {
          const strips = await artToStrips(items, STRIP_WIDTH, STRIP_SLICE);
          missing += strips.missing;
          if (!strips.parts.length) continue;
          const name = safeFileName(input.labelOf(node));
          const folder = zip.folder(name)!;
          for (const [index, part] of strips.parts.entries()) {
            folder.file(`${name}-${String(index + 1).padStart(2, "0")}.png`, await part.arrayBuffer(), { binary: true });
          }
        }
        const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
        await save(exportFileName(`${input.fileBase} — ${t("artExport.stripSuffix")}`, "zip"), bytes, missing);
      }
    } catch (error) {
      toast({ tone: "error", message: error instanceof Error && error.message ? error.message : t("artExport.failed") });
    } finally {
      setBusy(false);
    }
  }

  const disabled = input.disabled || busy;
  return [
    { id: "art-pdf", label: busy ? t("artExport.busy") : t("artExport.pdf"), icon: FileType, separated: true, disabled, run: () => void run("pdf") },
    { id: "art-zip", label: t("artExport.zip"), icon: FileImage, disabled, run: () => void run("zip") },
    ...(input.webtoon
      ? [
          {
            id: "art-strip",
            label: t("artExport.strip", { width: STRIP_WIDTH, height: STRIP_SLICE }),
            icon: ScrollText,
            disabled,
            run: () => void run("strip"),
          },
        ]
      : []),
  ];
}
