/*
 * Export EPUB 3 (liseuses, auto-édition) d'un document du romancier.
 *
 * Fabriqué sur l'ordinateur, sans rien envoyer : un fichier ZIP qui contient
 * le texte en XHTML (un fichier par chapitre), une feuille de style tirée de
 * la mise en page du projet, le sommaire (nav.xhtml) et la description du
 * livre (content.opf). Le fichier est en clair, comme tout export.
 *
 * Découpage : chaque titre de premier niveau du texte (ou de deuxième
 * niveau s'il n'y en a pas) ouvre un nouveau fichier. Les titres suivants
 * ont une ancre, et le sommaire les range sous le leur.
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
      if (run.strike) html = `<s>${html}</s>`;
      if (run.vertical) html = `<${run.vertical}>${html}</${run.vertical}>`;
      if (run.italics) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

type ParagraphBlock = Extract<ExportBlock, { type: "paragraph" }>;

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

/** Listes du texte, imbriquées et numérotées comme il faut. */
function listXhtml(blocks: ParagraphBlock[]): string {
  let html = "";
  /** Listes ouvertes, de la plus large à la plus profonde. */
  const open: { id: number; tag: string }[] = [];
  const close = () => (html += `</li></${open.pop()!.tag}>`);
  for (const { list, runs } of blocks) {
    if (!list) continue;
    while (open.length > list.level + 1 || (open.length === list.level + 1 && open[list.level].id !== list.id)) close();
    if (open.length === list.level + 1) {
      if (list.first) html += "</li><li>";
    } else {
      while (open.length <= list.level) {
        const last = open.length === list.level;
        const tag = last && list.ordered ? "ol" : "ul";
        html += `<${tag}${tag === "ol" && list.number !== 1 ? ` start="${list.number}"` : ""}><li>`;
        open.push({ id: last ? list.id : 0, tag });
      }
    }
    html += `<p>${runsToXhtml(runs)}</p>`;
  }
  while (open.length) close();
  return html;
}

/** Citations et listes : les paragraphes qui se suivent sont réunis dans leur balise. */
function groupedXhtml(blocks: ExportBlock[], one: (block: ExportBlock) => string): string {
  const parts: string[] = [];
  for (let i = 0; i < blocks.length;) {
    const first = blocks[i];
    let end = i + 1;
    if (first.type === "paragraph" && first.quote) {
      while (end < blocks.length && isQuote(blocks[end])) end += 1;
      const inside = blocks.slice(i, end).map((block) => ({ ...block, quote: false }) as ExportBlock);
      parts.push(`<blockquote>${groupedXhtml(inside, one)}</blockquote>`);
    } else if (first.type === "paragraph" && first.list) {
      const { root } = first.list;
      const same = (block: ExportBlock) => block.type === "paragraph" && !block.quote && block.list?.root === root;
      while (end < blocks.length && same(blocks[end])) end += 1;
      parts.push(listXhtml(blocks.slice(i, end) as ParagraphBlock[]));
    } else parts.push(one(first));
    i = end;
  }
  return parts.join("\n");
}

const isQuote = (block: ExportBlock) => block.type === "paragraph" && Boolean(block.quote);

function chapterXhtml(chapter: Chapter, language: string, layout: ExportLayout, anchors: Map<ExportBlock, string>): string {
  const body = groupedXhtml(chapter.blocks, (block) => {
    if (block.type === "heading") {
      const anchor = anchors.get(block);
      // Le premier titre ouvre un fichier, donc déjà une nouvelle page.
      const newPage = anchor && block.pageBreakBefore && layout.chapterNewPage;
      return `<h${block.level}${anchor ? ` id="${anchor}"` : ""}${newPage ? ' class="newpage"' : ""}>${escapeXml(block.text)}</h${block.level}>`;
    }
    if (block.type === "sceneBreak") {
      const text = sceneBreakText(layout.sceneBreak);
      return text ? `<p class="break">${escapeXml(text)}</p>` : `<p class="break">&#160;</p>`;
    }
    const className = block.align ?? (block.indent && layout.indent ? "" : "noindent");
    return `<p${className ? ` class="${className}"` : ""}>${runsToXhtml(block.runs)}</p>`;
  });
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
p.center, p.right { text-indent: 0; margin: 0.6em 0; }
p.center { text-align: center; }
p.right { text-align: right; }
p.break { text-align: center; text-indent: 0; margin: 1em 0; }
blockquote { margin: 0.8em 2em; }
ul, ol { margin: 0.6em 0; padding-left: 1.6em; }
li p { text-indent: 0; text-align: left; }
sup, sub { font-size: 0.7em; line-height: 0; }
.newpage { page-break-before: always; break-before: page; }
.u { text-decoration: underline; }
.title { text-align: center; margin-top: 30%; }
.title h1 { font-size: 2em; }
.title p { text-align: center; text-indent: 0; margin-top: 0.6em; }
nav ol { list-style: none; padding-left: 0; margin: 0; }
nav ol ol { padding-left: 1.4em; }
`;
}

interface TocEntry {
  level: number;
  href: string;
  title: string;
}

/** Liste du sommaire : chaque titre sous le dernier titre de niveau supérieur. */
function tocXhtml(entries: TocEntry[]): string {
  let html = "<ol>";
  /** Niveaux ouverts : un niveau sauté (partie, puis scène) n'en ouvre qu'un. */
  const open: number[] = [];
  for (const { level, href, title } of entries) {
    if (open.length && level > open[open.length - 1]) html += "\n<ol>";
    else {
      while (open.length > 1 && level < open[open.length - 1]) {
        // Titre remonté entre deux niveaux : il reste à celui qui est ouvert.
        if (level > open[open.length - 2]) break;
        open.pop();
        html += "</li></ol>";
      }
      if (open.length) html += "</li>";
      open.pop();
    }
    open.push(level);
    html += `\n<li><a href="${href}">${escapeXml(title)}</a>`;
  }
  return html + "</li></ol>".repeat(open.length);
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

  const files: { id: string; href: string }[] = [];
  /** Sommaire : chaque titre et son niveau (0 : premier niveau de la liste). */
  const toc: TocEntry[] = [];
  /** Ancre de chaque titre placé à l'intérieur d'un fichier. */
  const anchors = new Map<ExportBlock, string>();
  if (layout.titlePage) {
    const lines = document.subtitle.map((line) => `<p>${escapeXml(line)}</p>`).join("\n");
    oebps.file("title.xhtml", xhtmlPage(document.title, language, `<div class="title">\n<h1>${escapeXml(document.title)}</h1>\n${lines}\n</div>`));
    files.push({ id: "title", href: "title.xhtml" });
    toc.push({ level: 0, href: "title.xhtml", title: document.title });
  }
  chapters.forEach((chapter, index) => {
    const name = `chapter-${String(index + 1).padStart(3, "0")}.xhtml`;
    toc.push({ level: 0, href: name, title: chapter.title });
    chapter.blocks.forEach((block, position) => {
      // Le premier bloc est le titre qui ouvre le fichier.
      if (block.type !== "heading" || (position === 0 && block.text === chapter.title)) return;
      const anchor = `h${anchors.size + 1}`;
      anchors.set(block, anchor);
      toc.push({ level: block.level, href: `${name}#${anchor}`, title: block.text });
    });
    oebps.file(name, chapterXhtml(chapter, language, layout, anchors));
    files.push({ id: `c${index + 1}`, href: name });
  });

  oebps.file(
    "nav.xhtml",
    xhtmlPage(
      document.title,
      language,
      `<nav epub:type="toc" id="toc">\n<h1>${escapeXml(document.title)}</h1>\n${tocXhtml(toc)}\n</nav>`,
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
