/**
 * Rechercher et remplacer dans tout le roman : « Annuler » rend l'ancien
 * texte, sauf aux scènes où l'on a écrit entre-temps.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;

let app: GanisApp;
let page: Page;
let id = "";
const scenes: string[] = [];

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

const text = (nodeId: string) => engine<string>("get_structure_node_content", { projectId: id, nodeId });
const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });

async function closeHelp() {
  await page.waitForTimeout(300);
  const help = page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ });
  if (await help.isVisible().catch(() => false)) await help.click();
}

async function open(module: string, feature: string | RegExp) {
  await modules().getByRole("button", { name: module, exact: true }).click();
  await closeHelp();
  await clickInView(
    features()
      .getByRole("button", { name: feature })
      .or(features().getByRole("treeitem", { name: feature }))
      .first(),
  );
  await closeHelp();
}

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  id = (await engine<{ id: string }>("create_project", { input: { name: "Roman", description: "", projectType: "novel" } })).id;
  const make = async (parentId: string | null, level: number, title: string) =>
    (await engine<{ id: string }>("create_structure_node", { projectId: id, input: { parentId, level, title } })).id;
  const part = await make(null, 0, "Partie");
  for (const title of ["Aube", "Brume"]) {
    const scene = await make(part, 1, title);
    await engine("set_structure_node_content", { projectId: id, nodeId: scene, content: "<p>Marc arrive.</p>" });
    scenes.push(scene);
  }
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `/workspace/${id}`);
  await expect(modules()).toBeVisible({ timeout: FIRST_DISPLAY });
  await closeHelp();
});

test.afterAll(async () => {
  await app?.close();
});

test("annuler un remplacement garde la phrase écrite entre-temps", async () => {
  await open("Manuscrit", "Rechercher et remplacer");
  const main = page.getByRole("main");
  await main.getByLabel("Rechercher", { exact: true }).fill("Marc");
  await main.getByLabel("Remplacer par").fill("Martin");
  await main.getByRole("button", { name: "Rechercher", exact: true }).click();
  await main.getByRole("button", { name: "Remplacer 2 occurrences" }).click();
  await expect.poll(() => Promise.all(scenes.map(text))).toEqual(["<p>Martin arrive.</p>", "<p>Martin arrive.</p>"]);

  // Une phrase ajoutée à la première scène, puis enregistrée.
  await engine("set_structure_node_content", { projectId: id, nodeId: scenes[0], content: "<p>Martin arrive.</p><p>Il pleut.</p>" });
  await page.getByRole("button", { name: "Annuler", exact: true }).click();

  await expect.poll(() => text(scenes[1])).toBe("<p>Marc arrive.</p>");
  expect(await text(scenes[0])).toBe("<p>Martin arrive.</p><p>Il pleut.</p>");
  await expect(page.getByText(/Texte modifié depuis, donc gardé : .*Aube/)).toBeVisible();
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, "remplacer-annuler.png") });
});

test("annuler garde aussi une phrase tapée, pas encore enregistrée", async () => {
  const main = page.getByRole("main");
  await main.getByLabel("Rechercher", { exact: true }).fill("arrive");
  await main.getByLabel("Remplacer par").fill("entre");
  await main.getByRole("button", { name: "Rechercher", exact: true }).click();
  await main.getByRole("button", { name: "Remplacer 2 occurrences" }).click();
  await expect.poll(() => text(scenes[1])).toBe("<p>Marc entre.</p>");

  await open("Découpage", /Brume/);
  const editor = main.locator(".ProseMirror[contenteditable=true]").filter({ hasText: "Marc entre." });
  await clickInView(editor);
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Il neige.");
  await page.getByRole("button", { name: "Annuler", exact: true }).click();

  await expect.poll(() => text(scenes[0])).toBe("<p>Martin arrive.</p><p>Il pleut.</p>");
  await expect(page.getByText(/Texte modifié depuis, donc gardé : .*Brume/)).toBeVisible();
  expect(await text(scenes[1])).toBe("<p>Marc entre. Il neige.</p>");
  await expect(editor).toContainText("Marc entre. Il neige.");
});
