/*
 * Export des textes du romancier : manuscrit continu, pitch et résumés.
 *
 * Le contenu (HTML de l'éditeur, toujours nettoyé) est d'abord converti en
 * un document neutre (`ExportDocument` : titres, paragraphes mis en forme,
 * séparateurs de scène, sauts de page), puis écrit en Word (.docx), en PDF
 * ou en texte brut. Les bibliothèques Word et PDF ne sont chargées qu'au
 * moment de l'export.
 *
 * Mise en page « manuscrit » : réglée par le projet (`ExportLayout`, voir
 * `publishing.ts`) — police, taille, interligne, justification, retrait,
 * chapitres sur une nouvelle page, séparateur de scène, page de titre, en-tête
 * courant. Par défaut : page de titre, chapitres sur une nouvelle page,
 * paragraphes justifiés avec retrait, interligne 1,5, numéros de page.
 * La mise en page « scénario » garde son format, sans ces réglages.
 */

import { BOOK_LAYOUT, sceneBreakText, type ExportLayout } from "@/lib/publishing";

export interface ExportRun {
  text: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** Exposant ou indice. */
  vertical?: "sup" | "sub";
}

/** Place d'un paragraphe dans une liste. */
export interface ExportListItem {
  /** Numéro de la liste dans le texte, et de la liste qui contient toutes les autres. */
  id: number;
  root: number;
  /** Profondeur : 0, 1… */
  level: number;
  ordered: boolean;
  /** Numéro de l'élément. */
  number: number;
  /** Premier paragraphe de l'élément : le seul qui porte la puce ou le numéro. */
  first: boolean;
}

export type ExportBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string; pageBreakBefore?: boolean }
  | {
      type: "paragraph";
      runs: ExportRun[];
      indent?: boolean;
      /** Retrait à gauche (scénario) : 1, 2… */
      inset?: number;
      /** Centré, ou aligné à droite (transition d'un scénario de série). */
      align?: "center" | "right";
      /** Citation : en retrait des deux côtés. */
      quote?: boolean;
      list?: ExportListItem;
    }
  /** Séparateur de scène (* * *). */
  | { type: "sceneBreak" };

export interface ExportDocument {
  title: string;
  /** Auteur (en-tête courant, EPUB). */
  author?: string;
  /** Langue du texte (EPUB) : « fr », « en »… */
  language?: string;
  /** Lignes sous le titre (auteur, nombre de mots…). */
  subtitle: string[];
  /** Page de titre séparée (manuscrit) ou titre en tête (pitch, résumé). */
  titlePage: boolean;
  /**
   * Mise en page : « manuscrit » (par défaut : titres centrés, paragraphes
   * justifiés) ou « scénario » (tout aligné à gauche, titres compacts,
   * retraits pour les champs et les textes des cases).
   */
  layout?: "manuscript" | "script";
  /** Police à chasse fixe (scénario de série, dans Word). */
  monospace?: boolean;
  blocks: ExportBlock[];
}

export type ExportFormat = "docx" | "pdf" | "txt" | "epub";

/** Nom à écrire sur le livre : le nom de plume, sinon le nom du compte. */
export function authorName(user: { username: string; profile?: { penName: string } | null } | null): string | null {
  return user ? user.profile?.penName.trim() || user.username : null;
}

// ----------------------------------------------------------------------------
// HTML → blocs
// ----------------------------------------------------------------------------

const BLOCKS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "PRE", "DIV", "TD", "TH"]);

/** Espaces que le HTML réunit en une seule. Les espaces insécables, elles, sont voulues. */
const SPACES = "[ \\t\\n\\r\\f]+";
const ANY_SPACES = new RegExp(SPACES, "g");
const LEADING_SPACES = new RegExp(`^${SPACES}`);
const TRAILING_SPACES = new RegExp(`${SPACES}$`);

/** Ce qui entoure les paragraphes : alignement, citation, élément de liste. */
interface BlockContext {
  align?: "center" | "right";
  quote?: boolean;
  item?: Omit<ExportListItem, "first"> & { started: boolean };
}

/** Paragraphes mis en forme d'un HTML de l'éditeur (déjà nettoyé). */
export function htmlToBlocks(html: string, indent = true): ExportBlock[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const blocks: ExportBlock[] = [];
  let runs: ExportRun[] = [];
  let context: BlockContext = {};
  let lists = 0;

  const flush = () => {
    // Espaces superflues en début et fin de paragraphe.
    while (runs.length && !runs[0].text.trim()) runs.shift();
    while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
    if (runs.length) {
      runs[0] = { ...runs[0], text: runs[0].text.replace(LEADING_SPACES, "") };
      const last = runs.length - 1;
      runs[last] = { ...runs[last], text: runs[last].text.replace(TRAILING_SPACES, "") };
      const { align, quote, item } = context;
      blocks.push({
        type: "paragraph",
        runs,
        // Un paragraphe placé à part n'a pas de retrait de première ligne.
        indent: indent && !align && !quote && !item,
        ...(align ? { align } : {}),
        ...(quote ? { quote } : {}),
        ...(item ? { list: { id: item.id, root: item.root, level: item.level, ordered: item.ordered, number: item.number, first: !item.started } } : {}),
      });
      if (item) item.started = true;
    }
    runs = [];
  };

  const walk = (node: Node, style: Omit<ExportRun, "text">) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(ANY_SPACES, " ");
      if (text) runs.push({ text, ...style });
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName;
    if (tag === "BR") {
      runs.push({ text: "\n", ...style });
      return;
    }
    if (tag === "HR") {
      flush();
      blocks.push({ type: "sceneBreak" });
      return;
    }
    if (tag === "UL" || tag === "OL") {
      flush();
      const id = ++lists;
      const parent = context.item;
      let number = tag === "OL" ? Number.parseInt(node.getAttribute("start") ?? "1", 10) || 1 : 1;
      const outside = context;
      node.childNodes.forEach((child) => {
        if (child instanceof Element && child.tagName === "LI") {
          const item = { id, root: parent?.root ?? id, level: parent ? parent.level + 1 : 0, ordered: tag === "OL", number, started: false };
          context = { quote: outside.quote, item };
          number += 1;
        }
        walk(child, style);
        flush();
        context = outside;
      });
      return;
    }
    const heading = /^H[1-6]$/.test(tag);
    const next = {
      ...style,
      ...(tag === "STRONG" || tag === "B" || heading ? { bold: true } : {}),
      ...(tag === "EM" || tag === "I" ? { italics: true } : {}),
      ...(tag === "U" ? { underline: true } : {}),
      ...(tag === "S" || tag === "DEL" || tag === "STRIKE" ? { strike: true } : {}),
      ...(tag === "SUP" || tag === "SUB" ? { vertical: tag.toLowerCase() as "sup" | "sub" } : {}),
    };
    if (!BLOCKS.has(tag)) {
      node.childNodes.forEach((child) => walk(child, next));
      return;
    }
    flush();
    const outside = context;
    const own = node instanceof HTMLElement ? node.style.textAlign : "";
    // Intertitre dans le texte : en gras, et centré comme à l'écran.
    const align = own === "center" || own === "right" ? own : heading && indent ? "center" : outside.align;
    context = { ...outside, align, quote: outside.quote || tag === "BLOCKQUOTE" };
    node.childNodes.forEach((child) => walk(child, next));
    flush();
    context = outside;
  };

  doc.body.childNodes.forEach((child) => walk(child, {}));
  flush();
  return blocks;
}

/** Puce ou numéro d'un élément de liste. */
const markerOf = (list: ExportListItem) => (list.ordered ? `${list.number}.` : "•");

type ParagraphBlock = Extract<ExportBlock, { type: "paragraph" }>;

/** Texte d'un paragraphe : puce ou numéro, retrait des listes et des citations. */
function paragraphText(block: ParagraphBlock): string {
  const text = block.runs.map((run) => run.text).join("");
  const marker = block.list ? `${markerOf(block.list)} ` : "";
  const margin = (block.quote ? "    " : "") + "    ".repeat(block.list?.level ?? 0);
  if (!margin && !marker) return text;
  const rest = margin + " ".repeat(marker.length);
  return (block.list?.first ? margin + marker : rest) + text.replace(/\n/g, `\n${rest}`);
}

/** Texte brut d'un document (pour l'export .txt). */
export function documentToText(document: ExportDocument, layout: ExportLayout = BOOK_LAYOUT): string {
  const lines: string[] = [document.title, ...document.subtitle, ""];
  const separator = document.layout === "script" ? "* * *" : sceneBreakText(layout.sceneBreak).replace(/ {3}/g, " ");
  const script = document.layout === "script";
  for (const [index, block] of document.blocks.entries()) {
    if (block.type === "heading") {
      if (!script || block.level === 1) lines.push("", block.text.toUpperCase(), script ? "=".repeat(Math.min(60, block.text.length)) : "", "");
      else if (block.level === 2) lines.push("", block.text, "-".repeat(Math.min(60, block.text.length)));
      else lines.push("", block.text);
    } else if (block.type === "sceneBreak") lines.push("", separator, "");
    else if (script) {
      const text = paragraphText(block);
      lines.push(block.align === "right" ? text.padStart(60) : "    ".repeat(block.inset ?? 0) + text);
    } else {
      const next = document.blocks[index + 1];
      // Une liste reste groupée, sans ligne vide entre ses éléments.
      const sameList = block.list && next?.type === "paragraph" && next.list?.root === block.list.root;
      lines.push(paragraphText(block), ...(sameList ? [] : [""]));
    }
  }
  return (
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n"
  );
}

// ----------------------------------------------------------------------------
// Word
// ----------------------------------------------------------------------------

/** Police Word de chaque choix. */
const WORD_FONTS: Record<ExportLayout["font"], string> = { times: "Times New Roman", sans: "Arial", courier: "Courier New" };

export async function documentToDocx(document: ExportDocument, layout: ExportLayout = BOOK_LAYOUT): Promise<Uint8Array> {
  const docx = await import("docx");
  const { AlignmentType, Document, Footer, Header, HeadingLevel, LevelFormat, Packer, PageBreak, PageNumber, Paragraph, Tab, TabStopType, TextRun } = docx;
  const script = document.layout === "script";
  // Le scénario garde son format : les réglages ne touchent que le texte.
  const titlePage = document.titlePage && (script || layout.titlePage);

  const runsOf = (runs: ExportRun[]) =>
    runs.flatMap((run) =>
      run.text.split("\n").map(
        (part, index) =>
          new TextRun({
            text: part,
            bold: run.bold,
            italics: run.italics,
            underline: run.underline ? {} : undefined,
            strike: run.strike,
            superScript: run.vertical === "sup",
            subScript: run.vertical === "sub",
            break: index > 0 ? 1 : undefined,
          }),
      ),
    );

  /** Vraies listes de Word : une définition par liste, pour que chacune garde sa numérotation. */
  const listStep = 425;
  const lists = new Map<number, ExportListItem>();
  for (const block of document.blocks) if (block.type === "paragraph" && block.list && !lists.has(block.list.id)) lists.set(block.list.id, block.list);
  const numbering = {
    config: Array.from(lists.values(), (list) => ({
      reference: `list-${list.id}`,
      levels: Array.from({ length: Math.min(list.level, 8) + 1 }, (_, level) => ({
        level,
        format: list.ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
        text: list.ordered ? `%${level + 1}.` : "•",
        start: list.ordered ? list.number : 1,
      })),
    })),
  };

  /** Alignement et retraits d'un paragraphe placé à part (centré, citation, liste). */
  const placeOf = (block: ParagraphBlock) => {
    const quote = block.quote ? 709 : 0;
    const left = quote + (block.list ? listStep * (block.list.level + 1) : 0);
    return {
      alignment: block.align === "right" ? AlignmentType.RIGHT : block.align === "center" ? AlignmentType.CENTER : undefined,
      indent: left ? { left, right: quote, ...(block.list?.first ? { hanging: listStep } : {}) } : undefined,
      numbering: block.list?.first ? { reference: `list-${block.list.id}`, level: Math.min(block.list.level, 8) } : undefined,
    };
  };

  const children: InstanceType<typeof Paragraph>[] = [];

  if (titlePage) {
    children.push(new Paragraph({ spacing: { before: 3600 } }));
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: document.title, size: 48, bold: true })] }));
    for (const line of document.subtitle) {
      children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [new TextRun({ text: line, size: 24 })] }));
    }
  } else {
    children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: document.title })] }));
    for (const line of document.subtitle) children.push(new Paragraph({ children: [new TextRun({ text: line, italics: true })] }));
  }

  document.blocks.forEach((block, index) => {
    if (block.type === "heading" && script) {
      children.push(
        new Paragraph({
          heading: block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          keepNext: true,
          spacing: { before: block.level === 1 ? 240 : block.level === 2 ? 360 : 200, after: 100 },
          children: [...(block.pageBreakBefore ? [new PageBreak()] : []), new TextRun({ text: block.text })],
        }),
      );
    } else if (block.type === "paragraph" && script) {
      children.push(
        new Paragraph({
          ...placeOf(block),
          ...(block.inset ? { indent: { left: 567 * block.inset } } : {}),
          spacing: { line: 276, after: 80 },
          children: runsOf(block.runs),
        }),
      );
    } else if (block.type === "heading") {
      const breakBefore = (layout.chapterNewPage && block.pageBreakBefore) || (titlePage && index === 0);
      children.push(
        new Paragraph({
          heading: block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          alignment: AlignmentType.CENTER,
          spacing: { before: block.level === 1 ? 2400 : 1200, after: 480 },
          children: [...(breakBefore ? [new PageBreak()] : []), new TextRun({ text: block.text })],
        }),
      );
    } else if (block.type === "sceneBreak") {
      children.push(
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, children: [new TextRun(sceneBreakText(layout.sceneBreak))] }),
      );
    } else {
      const indent = block.indent && layout.indent;
      const place = placeOf(block);
      children.push(
        new Paragraph({
          numbering: place.numbering,
          alignment: place.alignment ?? (layout.justify ? AlignmentType.JUSTIFIED : AlignmentType.LEFT),
          indent: indent ? { firstLine: 709 } : place.indent,
          spacing: { line: Math.round(240 * layout.lineSpacing), after: indent ? 0 : 160 },
          children: runsOf(block.runs),
        }),
      );
    }
  });

  // En-tête courant (manuscrit pour éditeur) : « Auteur / TITRE » à gauche, page à droite.
  const runningHeader = !script && layout.runningHeader;
  const headerLeft = [document.author, document.title.toUpperCase()].filter(Boolean).join(" / ");

  const file = new Document({
    creator: document.author || "GANIS",
    title: document.title,
    numbering,
    styles: {
      default: {
        document: {
          run: { font: document.monospace ? "Courier New" : script ? "Times New Roman" : WORD_FONTS[layout.font], size: script ? 24 : layout.fontSize * 2 },
        },
      },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", run: { size: 36, bold: true } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", run: { size: 30, bold: true } },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", run: { size: 26, bold: true } },
      ],
    },
    sections: [
      {
        properties: { page: { margin: { top: 1418, bottom: 1418, left: 1418, right: 1418 } }, titlePage: runningHeader && titlePage },
        ...(runningHeader
          ? {
              headers: {
                default: new Header({
                  children: [
                    new Paragraph({
                      tabStops: [{ type: TabStopType.RIGHT, position: 9070 }],
                      children: [new TextRun({ text: headerLeft, size: 20 }), new TextRun({ children: [new Tab(), PageNumber.CURRENT], size: 20 })],
                    }),
                  ],
                }),
                // Pas d'en-tête sur la page de titre.
                first: new Header({ children: [new Paragraph({ children: [] })] }),
              },
            }
          : {}),
        // Numéro de page en bas, sauf quand l'en-tête l'affiche déjà.
        footers: runningHeader
          ? { default: new Footer({ children: [new Paragraph({ children: [] })] }), first: new Footer({ children: [new Paragraph({ children: [] })] }) }
          : {
              default: new Footer({
                children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT] })] })],
              }),
            },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(file);
  return new Uint8Array(await blob.arrayBuffer());
}

// ----------------------------------------------------------------------------
// PDF
// ----------------------------------------------------------------------------

/** Caractères hors du codage des polices standard du PDF (Times, Courier). */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** Texte écrivable avec Times ou Courier : les lettres accentuées rares perdent leur accent. */
export function toWinAnsi(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\u202f/g, "\u00a0")
    .replace(/\u2009/g, " ")
    .replace(/[^\u0000-\u00ff]/gu, (c) => {
      if (WIN_ANSI_EXTRA.includes(c)) return c;
      const bare = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return bare && /^[\u0000-\u00ff]+$/.test(bare) ? bare : "?";
    });
}

/** Métriques de Times (police standard du PDF, rien n'est embarqué). */
async function timesFiles(): Promise<Record<string, string>> {
  const [regular, bold, italic, boldItalic] = await Promise.all([
    import("@/assets/fonts/times/Times-Roman.afm?raw"),
    import("@/assets/fonts/times/Times-Bold.afm?raw"),
    import("@/assets/fonts/times/Times-Italic.afm?raw"),
    import("@/assets/fonts/times/Times-BoldItalic.afm?raw"),
  ]);
  return {
    "data/Times-Roman.afm": regular.default,
    "data/Times-Bold.afm": bold.default,
    "data/Times-Italic.afm": italic.default,
    "data/Times-BoldItalic.afm": boldItalic.default,
  };
}

/** Interligne du PDF pour chaque réglage (pdfmake compte en hauteurs de ligne). */
const PDF_LINE_HEIGHT: Record<ExportLayout["lineSpacing"], number> = { 1: 1.15, 1.5: 1.5, 2: 2 };

/**
 * PDF du document. Sans `projectLayout` (dossiers, bible, scénario de
 * manga…), la mise en page d'origine : Roboto 11,5, interligne 1,35.
 */
export async function documentToPdf(document: ExportDocument, projectLayout?: ExportLayout): Promise<Uint8Array> {
  const layout = projectLayout ?? BOOK_LAYOUT;
  const pdfMakeModule = await import("pdfmake/build/pdfmake");
  const fontsModule = await import("pdfmake/build/vfs_fonts");
  const pdfMake = (pdfMakeModule.default ?? pdfMakeModule) as typeof import("pdfmake/build/pdfmake");
  const fonts = (fontsModule.default ?? fontsModule) as unknown as { vfs?: Record<string, string>; pdfMake?: { vfs: Record<string, string> } };
  const script = document.layout === "script";
  const titlePage = document.titlePage && (script || layout.titlePage);

  // Police : Roboto (fournie avec pdfmake) ou une police standard du PDF.
  const font = script || !projectLayout ? "sans" : layout.font;
  const standard = font === "times" ? await timesFiles() : font === "courier" ? await (await import("@/lib/screenplayLayout")).courierFiles() : {};
  // Polices et fichiers passés à chaque PDF (voir `pagesToPdf`) : le module
  // des polices exporte directement ses fichiers (Roboto).
  const roboto = fonts.pdfMake?.vfs ?? fonts.vfs ?? (fonts as unknown as Record<string, string>);
  const vfs = { ...roboto, ...standard };
  const pdfFonts = {
    Roboto: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" },
    Times: { normal: "Times-Roman", bold: "Times-Bold", italics: "Times-Italic", bolditalics: "Times-BoldItalic" },
    Courier: { normal: "Courier", bold: "Courier-Bold", italics: "Courier-Oblique", bolditalics: "Courier-BoldOblique" },
  };
  const fontName = font === "times" ? "Times" : font === "courier" ? "Courier" : "Roboto";
  // Roboto n'a pas l'espace fine insécable : l'espace insécable la remplace.
  const txt = (text: string) => (fontName === "Roboto" ? text.replace(/\u202f/g, "\u00a0") : toWinAnsi(text));
  const lineHeight = script ? 1.2 : projectLayout ? PDF_LINE_HEIGHT[layout.lineSpacing] : 1.35;

  type Content = Record<string, unknown>;
  const content: Content[] = [];

  const pdfRuns = (runs: ExportRun[]) =>
    runs.map((run) => ({
      text: txt(run.text),
      bold: run.bold,
      italics: run.italics,
      decoration: run.underline && run.strike ? ["underline", "lineThrough"] : run.underline ? "underline" : run.strike ? "lineThrough" : undefined,
      sup: run.vertical === "sup",
      sub: run.vertical === "sub",
    }));

  /** Paragraphe et ses retraits ; la puce ou le numéro d'une liste a sa propre colonne. */
  const pdfParagraph = (block: ParagraphBlock, style: Content, left: number, bottom: number): Content => {
    const quote = block.quote ? 30 : 0;
    const text = { text: pdfRuns(block.runs), ...style };
    if (!block.list) return { ...text, margin: [left + quote, 0, quote, bottom] };
    const { first, level } = block.list;
    const step = 20;
    const margin = [left + quote + level * step, 0, quote, bottom];
    if (!first) return { ...text, margin: [margin[0] + step, 0, quote, bottom] };
    const marker = { text: txt(markerOf(block.list)), width: step, lineHeight: style.lineHeight };
    return { columns: [marker, { ...text, width: "*" }], margin };
  };

  if (titlePage) {
    content.push({ text: txt(document.title), style: "bookTitle", margin: [0, 220, 0, 20] });
    for (const line of document.subtitle) content.push({ text: txt(line), alignment: "center", margin: [0, 6, 0, 0] });
  } else {
    content.push({ text: txt(document.title), style: "docTitle" });
    for (const line of document.subtitle) content.push({ text: txt(line), italics: true, margin: [0, 0, 0, 4] });
    content.push({ text: "", margin: [0, 0, 0, 10] });
  }

  document.blocks.forEach((block, index) => {
    if (block.type === "heading" && script) {
      content.push({
        text: txt(block.text),
        style: `s${block.level}`,
        pageBreak: block.pageBreakBefore ? "before" : undefined,
        headlineLevel: block.level,
      });
    } else if (block.type === "paragraph" && script) {
      content.push(pdfParagraph(block, { lineHeight: 1.2, alignment: block.align }, 24 * (block.inset ?? 0), 4));
    } else if (block.type === "heading") {
      const breakBefore = (layout.chapterNewPage && block.pageBreakBefore) || (titlePage && index === 0);
      content.push({
        text: txt(block.text),
        style: `h${block.level}`,
        pageBreak: breakBefore ? "before" : undefined,
      });
    } else if (block.type === "sceneBreak") {
      content.push({ text: txt(sceneBreakText(layout.sceneBreak)) || " ", alignment: "center", margin: [0, 10, 0, 10] });
    } else {
      const indent = block.indent && layout.indent;
      const alignment = block.align ?? (layout.justify ? "justify" : "left");
      content.push(pdfParagraph(block, { alignment, leadingIndent: indent ? 20 : 0, lineHeight }, 0, indent ? 2 : 8));
    }
  });

  const runningHeader = !script && layout.runningHeader;
  const headerLeft = [document.author, document.title.toUpperCase()].filter(Boolean).join(" / ");

  const definition = {
    info: { title: document.title, author: document.author, creator: "GANIS" },
    pageSize: "A4",
    pageMargins: [72, 72, 72, 72],
    defaultStyle: { font: fontName, fontSize: script || !projectLayout ? 11.5 : layout.fontSize },
    styles: {
      bookTitle: { fontSize: 26, bold: true, alignment: "center" },
      docTitle: { fontSize: 18, bold: true, margin: [0, 0, 0, 6] },
      h1: { fontSize: 20, bold: true, alignment: "center", margin: [0, 120, 0, 30] },
      h2: { fontSize: 16, bold: true, alignment: "center", margin: [0, 60, 0, 24] },
      h3: { fontSize: 13, bold: true, alignment: "center", margin: [0, 24, 0, 12] },
      s1: { fontSize: 18, bold: true, margin: [0, 6, 0, 8] },
      s2: { fontSize: 14, bold: true, margin: [0, 16, 0, 4] },
      s3: { fontSize: 11.5, bold: true, margin: [0, 10, 0, 3] },
    },
    // En-tête courant (manuscrit pour éditeur) ou numéro de page en bas ; rien sur la page de titre.
    header: (current: number) =>
      runningHeader && !(titlePage && current === 1)
        ? {
            columns: [{ text: txt(headerLeft) }, { text: String(current), alignment: "right" }],
            fontSize: 9,
            margin: [72, 36, 72, 0],
          }
        : null,
    footer: (current: number, total: number) =>
      runningHeader || (titlePage && current === 1) ? null : { text: `${current} / ${total}`, alignment: "center", fontSize: 9, margin: [0, 20, 0, 0] },
    content,
  };

  return new Promise((resolve, reject) => {
    try {
      (pdfMake as unknown as { createPdf: (...args: unknown[]) => ReturnType<typeof pdfMake.createPdf> })
        .createPdf(definition, undefined, pdfFonts, vfs)
        .getBuffer((buffer: ArrayBuffer | Uint8Array) => resolve(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)));
    } catch (error) {
      reject(error);
    }
  });
}

/** Fichier final dans le format demandé, avec la mise en page du projet. */
export async function renderDocument(document: ExportDocument, format: ExportFormat, layout?: ExportLayout): Promise<Uint8Array> {
  if (format === "docx") return documentToDocx(document, layout);
  if (format === "pdf") return documentToPdf(document, layout);
  if (format === "epub") return (await import("@/lib/epubExport")).documentToEpub(document, layout);
  return new TextEncoder().encode(documentToText(document, layout));
}
