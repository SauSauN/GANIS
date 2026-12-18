/*
 * Export EPUB 3 (liseuses, auto-édition) d'un document du romancier.
 *
 * Fabriqué sur l'ordinateur, sans rien envoyer : un fichier ZIP qui contient
 * le texte en XHTML (un fichier par chapitre), une feuille de style tirée de
 * la mise en page du projet, le sommaire (nav.xhtml) et la description du
 * livre (content.opf). Le fichier est en clair, comme tout export.
 *
 * Découpage : chaque titre de premier niveau du texte (ou de deuxième
 * niveau s'il n'y en a pas) ouvre un nouveau fichier.
 */

import type { ExportBlock, ExportDocument, ExportRun } from "@/lib/novelExport";
import { BOOK_LAYOUT, sceneBreakText, type ExportLayout } from "@/lib/publishing";

/** Caractères spéciaux du XML échappés ; caractères interdits en XML retirés. */
export function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function runsToXhtml(runs: ExportRun[]): string {
  return runs
    .map((run) => {
      let html = escapeXml(run.text).replace(/\n/g, "<br/>");
      if (run.underline) html = `<span class="u">${html}</span>`;
      if (run.italics) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

interface Chapter {
  title: string;
  blocks: ExportBlock[];
}

/** Répartit les blocs en fichiers : un par titre du niveau qui découpe le livre. */
export function splitChapters(document: ExportDocument): Chapter[] {
  const headings = document.blocks.filter((block) => block.type === "heading") as Extract<ExportBlock, { type: "heading" }>[];
  const cut = headings.length === 0 ? null : Math.min(...headings.map((heading) => heading.level));
  const chapters: Chapter[] = [];
  let current: Chapter | null = null;
  for (const block of document.blocks) {
    if (block.type === "heading" && block.level === cut) {
      current = { title: block.text, blocks: [block] };
      chapters.push(current);
    } else {
      if (!current) {
        current = { title: document.title, blocks: [] };
        chapters.push(current);
      }
      current.blocks.push(block);
    }
  }
  return chapters.filter((chapter) => chapter.blocks.length > 0);
}

function chapterXhtml(chapter: Chapter, language: string, layout: ExportLayout): string {
  const body = chapter.blocks
    .map((block) => {
      if (block.type === "heading") return `<h${block.level}>${escapeXml(block.text)}</h${block.level}>`;
      if (block.type === "sceneBreak") {
        const text = sceneBreakText(layout.sceneBreak);
        return text ? `<p class="break">${escapeXml(text)}</p>` : `<p class="break">&#160;</p>`;
      }
      const classes = [block.indent && layout.indent ? "" : "noindent"].filter(Boolean).join(" ");
      return `<p${classes ? ` class="${classes}"` : ""}>${runsToXhtml(block.runs)}</p>`;
    })
    .join("\n");
  return xhtmlPage(chapter.title, language, body);
}

function xhtmlPage(title: string, language: string, body: string, extraNamespace = ""): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml"${extraNamespace} xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${body}
</body>
</html>
`;
}

/** Feuille de style : la mise en page du projet, en unités souples (la liseuse décide de la taille). */
export function epubCss(layout: ExportLayout): string {
  const family = layout.font === "times" ? "Georgia, 'Times New Roman', serif" : layout.font === "courier" ? "'Courier New', monospace" : "sans-serif";
  return `body { font-family: ${family}; line-height: ${layout.lineSpacing === 1 ? 1.3 : layout.lineSpacing === 1.5 ? 1.5 : 1.9}; }
h1, h2, h3 { text-align: center; font-weight: bold; page-break-after: avoid; }
h1 { font-size: 1.6em; margin: 2em 0 1.2em; }
h2 { font-size: 1.35em; margin: 1.6em 0 1em; }
h3 { font-size: 1.1em; margin: 1.2em 0 0.8em; }
p { margin: 0; text-align: ${layout.justify ? "justify" : "left"}; text-indent: ${layout.indent ? "1.5em" : "0"}; }
p.noindent { text-indent: 0; margin-bottom: 0.6em; }
p.break { text-align: center; text-indent: 0; margin: 1em 0; }
.u { text-decoration: underline; }
.title { text-align: center; margin-top: 30%; }
.title h1 { font-size: 2em; }
.title p { text-align: center; text-indent: 0; margin-top: 0.6em; }
nav ol { list-style: none; padding-left: 0; }
`;
}

/** Identifiant stable du livre (le même titre et le même auteur donnent le même). */
async function bookId(document: ExportDocument): Promise<string> {
  const data = new TextEncoder().encode(`${document.title}\u0000${document.author ?? ""}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const hex = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Fichier EPUB 3 du document. */
export async function documentToEpub(document: ExportDocument, layout: ExportLayout = BOOK_LAYOUT): Promise<Uint8Array> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const language = document.language || "fr";
  const chapters = splitChapters(document);
  const id = await bookId(document);
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  // Le type MIME doit être le premier fichier, sans compression.
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`,
  );

  const oebps = zip.folder("OEBPS")!;
  oebps.file("style.css", epubCss(layout));

  const files: { id: string; href: string; title: string }[] = [];
  if (layout.titlePage) {
    const lines = document.subtitle.map((line) => `<p>${escapeXml(line)}</p>`).join("\n");
    oebps.file("title.xhtml", xhtmlPage(document.title, language, `<div class="title">\n<h1>${escapeXml(document.title)}</h1>\n${lines}\n</div>`));
    files.push({ id: "title", href: "title.xhtml", title: document.title });
  }
  chapters.forEach((chapter, index) => {
    const name = `chapter-${String(index + 1).padStart(3, "0")}.xhtml`;
    oebps.file(name, chapterXhtml(chapter, language, layout));
    files.push({ id: `c${index + 1}`, href: name, title: chapter.title });
  });

  const navItems = files.map((file) => `<li><a href="${file.href}">${escapeXml(file.title)}</a></li>`).join("\n");
  oebps.file(
    "nav.xhtml",
    xhtmlPage(
      document.title,
      language,
      `<nav epub:type="toc" id="toc">\n<h1>${escapeXml(document.title)}</h1>\n<ol>\n${navItems}\n</ol>\n</nav>`,
      ` xmlns:epub="http://www.idpf.org/2007/ops"`,
    ),
  );

  const manifest = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="css" href="style.css" media-type="text/css"/>`,
    ...files.map((file) => `<item id="${file.id}" href="${file.href}" media-type="application/xhtml+xml"/>`),
  ].join("\n");
  const spine = files.map((file) => `<itemref idref="${file.id}"/>`).join("\n");
  oebps.file(
    "content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${escapeXml(language)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${id}</dc:identifier>
<dc:title>${escapeXml(document.title)}</dc:title>
${document.author ? `<dc:creator>${escapeXml(document.author)}</dc:creator>\n` : ""}<dc:language>${escapeXml(language)}</dc:language>
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
${manifest}
</manifest>
<spine>
${spine}
</spine>
</package>
`,
  );

  return zip.generateAsync({ type: "uint8array", mimeType: "application/epub+zip", compression: "DEFLATE" });
}
