// @vitest-environment jsdom
/** Ce que l'auteur a écrit se retrouve dans les quatre formats d'export. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { documentToEpub } from "@/lib/epubExport";
import { authorName, documentToDocx, documentToPdf, documentToText, htmlToBlocks, toWinAnsi, type ExportDocument } from "@/lib/novelExport";
import { BOOK_LAYOUT } from "@/lib/publishing";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

const NB = "\u00a0";
const THIN = "\u202f";

const HTML = [
  `<p>«${NB}Viens${THIN}!${NB}» dit-elle.</p>`,
  '<p style="text-align: center">Centré</p>',
  '<p style="text-align: right">À droite</p>',
  "<ul><li><p>Pomme</p><ul><li><p>Verte</p></li></ul></li><li><p>Poire</p></li></ul>",
  '<ol start="3"><li><p>Trois</p></li><li><p>Quatre</p><p>Suite du quatre</p></li></ol>',
  "<blockquote><p>Une citation</p><p>sur deux lignes</p></blockquote>",
  "<p>Le <s>vieux</s> 1<sup>er</sup> et H<sub>2</sub>O</p>",
  "<h2>Intertitre</h2>",
].join("");

/** Le même chemin que le manuscrit : texte nettoyé, puis converti. */
const book: ExportDocument = {
  title: "Le Sel",
  author: "N. Plume",
  language: "fr",
  subtitle: ["N. Plume"],
  titlePage: true,
  blocks: [
    { type: "heading", level: 1, text: "Partie 1" },
    { type: "heading", level: 2, text: "Chapitre 1" },
    ...htmlToBlocks(sanitizeHtml(HTML)),
    { type: "heading", level: 2, text: "Chapitre 2", pageBreakBefore: true },
    ...htmlToBlocks("<p>Texte.</p>"),
    { type: "heading", level: 1, text: "Partie 2", pageBreakBefore: true },
    { type: "heading", level: 2, text: "Chapitre 3" },
    { type: "heading", level: 3, text: "Scène 1" },
    ...htmlToBlocks("<p>Fin.</p>"),
  ],
};

const read = async (bytes: Uint8Array, name: string) => (await JSZip.loadAsync(bytes)).file(name)!.async("string");
const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, "application/xhtml+xml");
  expect(doc.querySelector("parsererror")?.textContent ?? null).toBeNull();
  return doc;
};

describe("nettoyage du texte", () => {
  it("garde le centrage et le début d'une liste, aucun autre style", () => {
    expect(sanitizeHtml('<p style="text-align: center; color: red">a</p>')).toBe('<p style="text-align: center">a</p>');
    expect(sanitizeHtml('<p style="text-align: right">a</p>')).toBe('<p style="text-align: right">a</p>');
    expect(sanitizeHtml('<p style="position: fixed; background: url(http://x)">a</p>')).toBe("<p>a</p>");
    expect(sanitizeHtml('<div style="text-align: center">a</div>')).toBe("<div>a</div>");
    expect(sanitizeHtml('<ol start="3"><li>a</li></ol>')).toBe('<ol start="3"><li>a</li></ol>');
  });
});

describe("conversion", () => {
  const texts = (html: string) => htmlToBlocks(html).map((block) => (block.type === "paragraph" ? block.runs.map((run) => run.text).join("") : block.type));

  it("garde les espaces insécables, retire les espaces en trop", () => {
    expect(texts(`<p>  «${NB}Oui${THIN}!${NB}»  \n dit-il </p>`)).toEqual([`«${NB}Oui${THIN}!${NB}» dit-il`]);
    expect(texts(`<p>${NB}</p><p>a</p>`)).toEqual(["a"]);
  });

  it("numérote les éléments, y compris dans une liste imbriquée", () => {
    const lists = htmlToBlocks(sanitizeHtml(HTML)).flatMap((block) => (block.type === "paragraph" && block.list ? [block] : []));
    expect(lists.map((block) => [block.runs[0].text, block.list!.level, block.list!.ordered, block.list!.first && block.list!.number])).toEqual([
      ["Pomme", 0, false, 1],
      ["Verte", 1, false, 1],
      ["Poire", 0, false, 2],
      ["Trois", 0, true, 3],
      ["Quatre", 0, true, 4],
      ["Suite du quatre", 0, true, false],
    ]);
  });

  it("signe du nom de plume, sinon du nom du compte", () => {
    expect(authorName({ username: "nelly", profile: { penName: " N. Plume " } })).toBe("N. Plume");
    expect(authorName({ username: "nelly", profile: { penName: "  " } })).toBe("nelly");
    expect(authorName({ username: "nelly", profile: null })).toBe("nelly");
    expect(authorName(null)).toBeNull();
  });
});

describe("texte brut", () => {
  it("garde les espaces, les listes et les citations", () => {
    const text = documentToText(book);
    expect(text).toContain(`«${NB}Viens${THIN}!${NB}» dit-elle.`);
    expect(text).toContain("• Pomme\n    • Verte\n• Poire\n\n3. Trois\n4. Quatre\n   Suite du quatre\n\n");
    expect(text).toContain("    Une citation");
  });
});

describe("Word", () => {
  it("garde les espaces, l'alignement, les listes, les citations et les styles de caractères", async () => {
    const bytes = await documentToDocx(book);
    const xml = await read(bytes, "word/document.xml");
    const paragraph = (text: string) => (xml.match(/<w:p>.*?<\/w:p>/gs) ?? []).find((part) => part.includes(`>${text}<`)) ?? "";
    expect(xml).toContain(`«${NB}Viens${THIN}!${NB}»`);
    expect(paragraph("Centré")).toContain('<w:jc w:val="center"/>');
    expect(paragraph("Centré")).not.toContain("w:firstLine");
    expect(paragraph("À droite")).toContain('<w:jc w:val="right"/>');
    expect(paragraph("Pomme")).toContain("<w:numPr>");
    expect(paragraph("Verte")).toContain('<w:ilvl w:val="1"/>');
    expect(paragraph("Suite du quatre")).not.toContain("<w:numPr>");
    expect(paragraph("Une citation")).toMatch(/w:ind [^>]*w:left="\d+"/);
    expect(paragraph("vieux")).toContain("<w:strike/>");
    expect(paragraph("er")).toContain('<w:vertAlign w:val="superscript"/>');
    expect(paragraph("2")).toContain('<w:vertAlign w:val="subscript"/>');
    expect(await read(bytes, "word/numbering.xml")).toContain('<w:start w:val="3"/>');
    expect(await read(bytes, "docProps/core.xml")).toContain("<dc:creator>N. Plume</dc:creator>");
  });
});

describe("EPUB", () => {
  it("garde les espaces, l'alignement, les listes, les citations et les styles de caractères", async () => {
    const page = parse(await read(await documentToEpub(book), "OEBPS/chapter-001.xhtml"));
    const html = page.body.innerHTML.replace(/ xmlns="[^"]*"/g, "").replace(/\n/g, "");
    expect(html).toContain(`«${NB}Viens${THIN}!${NB}»`);
    expect(html).toContain('<p class="center">Centré</p>');
    expect(html).toContain('<p class="right">À droite</p>');
    expect(html).toContain("<ul><li><p>Pomme</p><ul><li><p>Verte</p></li></ul></li><li><p>Poire</p></li></ul>");
    expect(html).toContain('<ol start="3"><li><p>Trois</p></li><li><p>Quatre</p><p>Suite du quatre</p></li></ol>');
    expect(html).toMatch(/<blockquote><p[^>]*>Une citation<\/p><p[^>]*>sur deux lignes<\/p><\/blockquote>/);
    expect(html).toContain("Le <s>vieux</s> 1<sup>er</sup> et H<sub>2</sub>O");
  });

  it("met les chapitres dans le sommaire, sous leur partie, et chaque lien mène à son titre", async () => {
    const bytes = await documentToEpub(book);
    const nav = parse(await read(bytes, "OEBPS/nav.xhtml"));
    const outline = (list: Element | null): unknown[] =>
      Array.from(list?.children ?? []).map((item) => {
        const children = outline(item.querySelector(":scope > ol"));
        const title = item.querySelector(":scope > a")!.textContent;
        return children.length ? [title, children] : title;
      });
    expect(outline(nav.querySelector("nav > ol"))).toEqual(["Le Sel", ["Partie 1", ["Chapitre 1", "Chapitre 2"]], ["Partie 2", [["Chapitre 3", ["Scène 1"]]]]]);

    for (const link of Array.from(nav.querySelectorAll("a")).slice(1)) {
      const [file, id] = link.getAttribute("href")!.split("#");
      const page = parse(await read(bytes, `OEBPS/${file}`));
      const target = id ? page.getElementById(id) : page.querySelector("h1, h2, h3");
      expect(target?.textContent).toBe(link.textContent);
    }
  });

  it("commence chaque chapitre sur une nouvelle page, si le projet le demande", async () => {
    const page = async (chapterNewPage: boolean) => read(await documentToEpub(book, { ...BOOK_LAYOUT, chapterNewPage }), "OEBPS/chapter-001.xhtml");
    expect(await page(true)).toMatch(/<h2[^>]*class="newpage"[^>]*>Chapitre 2/);
    expect(await page(true)).not.toMatch(/<h2[^>]*class="newpage"[^>]*>Chapitre 1/);
    expect(await page(false)).not.toContain("newpage");
  });
});

describe("PDF", () => {
  it("garde l'espace insécable avec les polices standard", () => {
    expect(toWinAnsi(`«${NB}Oui${THIN}!`)).toBe(`«${NB}Oui${NB}!`);
  });

  it("se fabrique avec toutes les mises en forme, dans chaque police", async () => {
    for (const font of ["times", "sans", "courier"] as const) {
      const bytes = await documentToPdf(book, { ...BOOK_LAYOUT, font });
      expect(new TextDecoder("latin1").decode(bytes.slice(0, 5))).toBe("%PDF-");
    }
  }, 60_000);
});
