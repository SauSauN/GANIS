// @vitest-environment jsdom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { documentToEpub, epubCss, escapeXml, splitChapters } from "@/lib/epubExport";
import { documentToText, toWinAnsi, type ExportDocument } from "@/lib/novelExport";
import { BOOK_LAYOUT, SUBMISSION_LAYOUT } from "@/lib/publishing";

const book: ExportDocument = {
  title: "Les Plaques & le verre",
  author: "Nelly",
  language: "fr",
  subtitle: ["Nelly", "environ 1 000 mots"],
  titlePage: true,
  blocks: [
    { type: "heading", level: 1, text: "Partie 1" },
    { type: "heading", level: 2, text: "Chapitre 1" },
    { type: "paragraph", indent: true, runs: [{ text: "Il " }, { text: "savait", italics: true }, { text: " <tout>." }] },
    { type: "sceneBreak" },
    { type: "paragraph", indent: true, runs: [{ text: "Suite." }] },
    { type: "heading", level: 1, text: "Partie 2", pageBreakBefore: true },
    { type: "paragraph", indent: true, runs: [{ text: "Fin." }] },
  ],
};

describe("export EPUB", () => {
  it("échappe le texte pour le XML", () => {
    expect(escapeXml(`a & b < c > "d"\u0001`)).toBe("a &amp; b &lt; c &gt; &quot;d&quot;");
  });

  it("coupe le livre à chaque titre du plus haut niveau", () => {
    const chapters = splitChapters(book);
    expect(chapters.map((c) => c.title)).toEqual(["Partie 1", "Partie 2"]);
    expect(splitChapters({ ...book, blocks: [{ type: "paragraph", runs: [{ text: "Seul." }] }] }).map((c) => c.title)).toEqual(["Les Plaques & le verre"]);
  });

  it("reprend la mise en page dans la feuille de style", () => {
    expect(epubCss(BOOK_LAYOUT)).toContain("text-align: justify");
    expect(epubCss(SUBMISSION_LAYOUT)).toContain("text-align: left");
  });

  it("fabrique un EPUB lisible : type MIME en premier, sommaire, chapitres", async () => {
    const bytes = await documentToEpub(book, SUBMISSION_LAYOUT);
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files)[0]).toBe("mimetype");
    expect(await zip.file("mimetype")!.async("string")).toBe("application/epub+zip");
    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    expect(opf).toContain("<dc:title>Les Plaques &amp; le verre</dc:title>");
    expect(opf).toContain("<dc:creator>Nelly</dc:creator>");
    expect(opf).toContain('idref="c2"');
    const first = await zip.file("OEBPS/chapter-001.xhtml")!.async("string");
    expect(first).toContain("<em>savait</em> &lt;tout&gt;.");
    expect(first).toContain('<p class="break">#</p>');
    expect(await zip.file("OEBPS/nav.xhtml")!.async("string")).toContain('<a href="chapter-002.xhtml">Partie 2</a>');
  });
});

describe("mise en page du texte", () => {
  it("écrit le séparateur de scène choisi dans le texte brut", () => {
    expect(documentToText(book, SUBMISSION_LAYOUT)).toContain("\n#\n");
    expect(documentToText(book, BOOK_LAYOUT)).toContain("\n* * *\n");
  });

  it("garde les caractères des polices standard du PDF", () => {
    expect(toWinAnsi("« Œuvre » – “oui”…")).toBe("« Œuvre » – “oui”…");
    // Les espaces insécables le restent ; les polices standard n'ont pas la fine.
    expect(toWinAnsi("Ăle\u202f!")).toBe("Ale\u00a0!");
    expect(toWinAnsi("東京")).toBe("??");
  });
});

describe("Word et PDF avec la mise en page du projet", () => {
  it("fabrique un Word avec en-tête courant", async () => {
    const { documentToDocx } = await import("@/lib/novelExport");
    const zip = await JSZip.loadAsync(await documentToDocx(book, SUBMISSION_LAYOUT));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('w:line="480"');
    expect(Object.keys(zip.files).some((name) => name.startsWith("word/header"))).toBe(true);
  });

  it("fabrique un PDF en Times", async () => {
    const { documentToPdf } = await import("@/lib/novelExport");
    const bytes = await documentToPdf(book, SUBMISSION_LAYOUT);
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF")).toBe(true);
    expect(text).toContain("Times-Roman");
  }, 30_000);
});
