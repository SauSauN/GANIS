/**
 * Un roman tapé dans GANIS se retrouve en entier dans ses exports : du texte
 * enregistré par le moteur jusqu'au fichier produit par le menu « Exporter ».
 *
 * La fenêtre « Enregistrer sous » du système n'est pas ouverte : le fichier
 * est pris au moment où GANIS l'envoie au moteur.
 */
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { launchGanis, type GanisApp } from "./ganis-app";

/** Premier affichage après un lancement : long sur un ordinateur chargé. */
const FIRST_DISPLAY = 60_000;
const USER = { username: "exports_e2e", password: "plume-gardee-3" };
const NB = "\u00a0";

const TEXT = [
  `<p>«${NB}Viens${NB}!${NB}» dit-elle.</p>`,
  '<p style="text-align: center">Trois ans plus tard</p>',
  "<ul><li><p>Pomme</p></li><li><p>Poire</p></li></ul>",
  "<blockquote><p>Une citation</p></blockquote>",
  "<p>Le <s>vieux</s> 1<sup>er</sup></p>",
].join("");

let app: GanisApp;
let page: Page;

async function engine<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  return page.evaluate(
    ([name, input]) =>
      (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(
        name,
        input,
      ) as Promise<never>,
    [command, args] as const,
  );
}

async function closeHelp() {
  for (const name of ["Fermer le guide", "Fermer le tutoriel"]) {
    const button = page.getByRole("button", { name });
    if (await button.isVisible().catch(() => false)) await button.click();
  }
}

/** Garde le fichier envoyé au moteur, comme si la fenêtre du système était annulée. */
async function catchExports() {
  await page.evaluate(() => {
    const w = window as unknown as { exported?: number[]; fetch: typeof fetch };
    const real = w.fetch.bind(window);
    w.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("ipc") || !url.endsWith("save_export_file")) return real(input, init);
      w.exported = Array.from(new Uint8Array(await new Response(init?.body).arrayBuffer()));
      return new Response("null", { status: 200, headers: { "Tauri-Response": "ok", "content-type": "application/json" } });
    };
  });
}

/** Fichier produit par un choix du menu « Exporter ». */
async function exported(choice: string): Promise<Buffer> {
  await page.evaluate(() => delete (window as unknown as { exported?: number[] }).exported);
  await page.getByRole("tabpanel").first().getByRole("button", { name: "Exporter", exact: true }).click();
  await page.getByRole("menuitem", { name: choice }).click();
  const take = () => page.evaluate(() => (window as unknown as { exported?: number[] }).exported ?? null);
  await expect.poll(async () => (await take()) !== null, { timeout: 30_000 }).toBe(true);
  return Buffer.from((await take())!);
}

test.afterAll(async () => {
  await app?.close();
});

test("le roman exporté garde sa mise en forme, ses chapitres et le nom de plume", async () => {
  app = await launchGanis();
  page = app.page;
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: USER });
  await engine("login", { input: USER });
  await engine("update_author_profile", { profile: { penName: "Nora Plume", fullName: "", website: "", bio: "" } });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.evaluate(() => {
    window.location.hash = "/login";
  });
  await page.getByLabel("Nom d'utilisateur").fill(USER.username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(USER.password);
  await page
    .locator("form")
    .getByRole("button", { name: /Se connecter/ })
    .click();
  await page.waitForURL(/#\/dashboard/);

  const projectId = (await engine<{ id: string }>("create_project", { input: { name: "Le Sel", description: "", projectType: "novel" } })).id;
  const node = async (parentId: string | null, level: number, title: string) =>
    (await engine<{ id: string }>("create_structure_node", { projectId, input: { parentId, level, title } })).id;
  const part = await node(null, 0, "La mer");
  for (const title of ["Le départ", "Le retour"]) {
    const scene = await node(await node(part, 1, title), 2, "Scène");
    await engine("set_structure_node_content", { projectId, nodeId: scene, content: TEXT });
  }

  await engine("open_project", { projectId });
  await page.evaluate((id) => {
    window.location.hash = `/workspace/${id}`;
  }, projectId);
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  const features = page.getByRole("complementary", { name: "Fonctionnalités du module" });
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.waitForTimeout(500);
  await closeHelp();
  await modules.getByRole("button", { name: "Manuscrit", exact: true }).click();
  await page.waitForTimeout(300);
  await closeHelp();
  await features.getByRole("button", { name: "Manuscrit" }).first().click();
  await closeHelp();

  // À l'écran, avant tout export.
  const manuscript = page.getByRole("article");
  await expect(manuscript.getByText("Nora Plume")).toBeVisible();
  await expect(manuscript.getByText("Trois ans plus tard").first()).toHaveCSS("text-align", "center");
  await catchExports();

  const epub = await JSZip.loadAsync(await exported("EPUB (liseuse)"));
  const chapter = await epub.file("OEBPS/chapter-001.xhtml")!.async("string");
  expect(chapter).toContain(`«${NB}Viens${NB}!${NB}»`);
  expect(chapter).toContain('<p class="center">Trois ans plus tard</p>');
  expect(chapter).toContain("<li><p>Pomme</p></li>");
  expect(chapter).toContain("<blockquote>");
  expect(chapter).toContain("<s>vieux</s> 1<sup>er</sup>");
  const toc = await epub.file("OEBPS/nav.xhtml")!.async("string");
  expect(toc).toMatch(/La mer[\s\S]*Le départ[\s\S]*Le retour/);
  expect(await epub.file("OEBPS/content.opf")!.async("string")).toContain("<dc:creator>Nora Plume</dc:creator>");

  const word = await JSZip.loadAsync(await exported("Word (.docx)"));
  const xml = await word.file("word/document.xml")!.async("string");
  expect(xml).toContain("Nora Plume");
  expect(xml).toContain(`«${NB}Viens${NB}!${NB}»`);
  expect(xml).toContain("<w:numPr>");
  expect(xml).toContain('<w:vertAlign w:val="superscript"/>');

  expect((await exported("PDF")).subarray(0, 5).toString()).toBe("%PDF-");
});
