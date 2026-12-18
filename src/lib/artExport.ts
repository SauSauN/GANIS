/*
 * Export des planches dessinées (manga, BD, webtoon) : les dessins rangés
 * sur les pages, assemblés dans l'ordre du chemin de fer, sans les modifier.
 * GANIS ne dessine pas : il range, lit et assemble.
 *
 * - PDF : une page par planche (A4, image centrée), une page « sans dessin »
 *   à la place d'une planche manquante pour garder les folios.
 * - Images (.zip) : chaque fichier d'origine, renommé par son folio.
 * - Bande verticale (webtoon) : les images d'un épisode mises bout à bout,
 *   à une largeur commune, découpées en morceaux d'une hauteur maximale.
 *
 * Tout est fait sur l'ordinateur ; les fichiers produits ne sont pas chiffrés.
 */

/** Une planche à exporter, dans l'ordre. */
export interface ArtItem {
  /** Nom lisible : « p. 12 — Page 3 », « Couverture ». */
  label: string;
  /** Dessin (image ou fichier source) ; `null` : pas de dessin. */
  load: (() => Promise<Blob>) | null;
  /** Nom du fichier d'origine (pour son extension). */
  fileName?: string;
}

/** Plus grande largeur d'une image dans le PDF (A4 à 300 dpi environ). */
const PDF_MAX_WIDTH = 2480;

const IMAGE_EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** Nom de fichier sûr : sans caractère interdit, raccourci. */
export function safeFileName(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "page"
  );
}

/** Extension d'un dessin : celle de son nom, sinon celle de son type. */
export function extensionFor(item: Pick<ArtItem, "fileName">, blob: Blob): string {
  const fromName = item.fileName?.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase();
  return fromName ?? IMAGE_EXTENSIONS[blob.type] ?? "bin";
}

/** Nom dans l'archive : numéro d'ordre sur trois chiffres, puis le nom de la planche. */
export function zipEntryName(index: number, label: string, extension: string): string {
  return `${String(index + 1).padStart(3, "0")} - ${safeFileName(label)}.${extension}`;
}

/** Image décodable par le navigateur (sinon un fichier source : PSD, CLIP…). */
async function decode(blob: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

/** Image en JPEG (fond blanc), réduite à `maxWidth` si besoin, pour le PDF. */
async function toJpegDataUrl(bitmap: ImageBitmap, maxWidth: number): Promise<{ url: string; width: number; height: number }> {
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return { url: canvas.toDataURL("image/jpeg", 0.92), width, height };
}

/** Archive des dessins d'origine, renommés dans l'ordre. Renvoie aussi le nombre de planches sans dessin. */
export async function artToZip(items: ArtItem[]): Promise<{ bytes: Uint8Array; missing: number }> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  let missing = 0;
  for (const [index, item] of items.entries()) {
    if (!item.load) {
      missing += 1;
      continue;
    }
    const blob = await item.load();
    zip.file(zipEntryName(index, item.label, extensionFor(item, blob)), await blob.arrayBuffer(), { binary: true });
  }
  // Les images sont déjà compressées : on les range sans les recompresser.
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
  return { bytes, missing };
}

/** PDF des planches : une page A4 par planche, une page « sans dessin » à la place d'une planche manquante. */
export async function artToPdf(items: ArtItem[], title: string, missingText: (label: string) => string): Promise<{ bytes: Uint8Array; missing: number }> {
  const pdfMakeModule = await import("pdfmake/build/pdfmake");
  const fontsModule = await import("pdfmake/build/vfs_fonts");
  const pdfMake = (pdfMakeModule.default ?? pdfMakeModule) as unknown as {
    createPdf: (
      definition: unknown,
      tableLayouts?: unknown,
      fonts?: unknown,
      vfs?: unknown,
    ) => { getBuffer: (cb: (buffer: ArrayBuffer | Uint8Array) => void) => void };
  };
  const fonts = (fontsModule.default ?? fontsModule) as unknown as Record<string, string> & { vfs?: Record<string, string> };
  const vfs = fonts.vfs ?? fonts;

  // A4 en points, marges de 18 pt.
  const pageWidth = 595.28 - 36;
  const pageHeight = 841.89 - 36;
  const content: Record<string, unknown>[] = [];
  let missing = 0;
  for (const [index, item] of items.entries()) {
    const breakBefore = index > 0 ? "before" : undefined;
    const bitmap = item.load ? await decode(await item.load()) : null;
    if (!bitmap) {
      missing += 1;
      content.push({ text: missingText(item.label), alignment: "center", color: "#888888", margin: [0, pageHeight / 2 - 20, 0, 0], pageBreak: breakBefore });
      continue;
    }
    const image = await toJpegDataUrl(bitmap, PDF_MAX_WIDTH);
    bitmap.close();
    const scale = Math.min(pageWidth / image.width, pageHeight / image.height);
    content.push({
      image: image.url,
      width: image.width * scale,
      height: image.height * scale,
      alignment: "center",
      margin: [0, (pageHeight - image.height * scale) / 2, 0, 0],
      pageBreak: breakBefore,
    });
  }

  const definition = {
    info: { title, creator: "GANIS" },
    pageSize: "A4",
    pageMargins: [18, 18, 18, 18],
    content: content.length ? content : [{ text: title }],
  };
  const fontSet = {
    Roboto: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" },
  };
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    try {
      pdfMake.createPdf(definition, undefined, fontSet, vfs).getBuffer((buffer) => resolve(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)));
    } catch (error) {
      reject(error);
    }
  });
  return { bytes, missing };
}

/** Hauteur maximale d'un morceau de bande verticale (limite courante des plateformes et des navigateurs). */
export const STRIP_MAX_HEIGHT = 12_000;

/**
 * Bande verticale d'un épisode (webtoon) : les images bout à bout à la
 * largeur `width`, découpées en morceaux de `maxHeight` pixels au plus.
 * Renvoie les morceaux en PNG et le nombre d'images illisibles ou absentes.
 */
export async function artToStrips(items: ArtItem[], width: number, maxHeight = STRIP_MAX_HEIGHT): Promise<{ parts: Blob[]; missing: number; height: number }> {
  const bitmaps: ImageBitmap[] = [];
  let missing = 0;
  for (const item of items) {
    const bitmap = item.load ? await decode(await item.load()) : null;
    if (bitmap) bitmaps.push(bitmap);
    else missing += 1;
  }
  const heights = bitmaps.map((bitmap) => Math.max(1, Math.round((bitmap.height * width) / bitmap.width)));
  const total = heights.reduce((sum, h) => sum + h, 0);
  const parts: Blob[] = [];
  for (let top = 0; top < total; top += maxHeight) {
    const height = Math.min(maxHeight, total - top);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    // Chaque image qui croise ce morceau y est dessinée à sa place.
    let y = 0;
    bitmaps.forEach((bitmap, index) => {
      const h = heights[index];
      if (y + h > top && y < top + height) context.drawImage(bitmap, 0, y - top, width, h);
      y += h;
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) parts.push(blob);
  }
  bitmaps.forEach((bitmap) => bitmap.close());
  return { parts, missing, height: total };
}
