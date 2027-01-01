/**
 * Plateau des trames : double clic sur un événement, repère du début de
 * l'histoire et aide de la courbe de tension.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const event = (id: string, row: number, title: string) => ({
  id,
  laneId: "l1",
  row,
  title,
  note: "",
  status: "idea",
  pivot: false,
  characterIds: [],
  povId: null,
  locationId: null,
  nodeId: null,
  noteIds: [],
});
const PLOT = JSON.stringify({
  version: 1,
  lanes: [
    { id: "l1", name: "L'inventaire", color: "#dc2626", main: true },
    ...Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, name: `Secondaire ${i}`, color: "#4a90d9", main: false, hidden: i === 12 })),
  ],
  events: [event("e0", -1, "Avant tout"), event("e1", 0, "Le carnet d'Émile"), event("e2", 8, "La fin"), { ...event("e3", 40, "Très loin"), laneId: "s11" }],
  links: [],
  rowLabels: { "-1": "1913 - 1931" },
  acts: { 0: "I. Le relevé" },
  tension: { "-1": 6, 0: 2, 1: 3 },
});

let app: GanisApp;
let page: Page;

const main = () => page.getByRole("main");
const card = () => page.locator('[data-event="e1"]');
const panel = () => page.getByRole("complementary", { name: "Détails de la trame" });

async function closeHelp() {
  await page.waitForTimeout(300);
  const help = page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ });
  if (await help.isVisible().catch(() => false)) await help.click();
}

async function shot(name: string) {
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, `${name}.png`) });
}

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  await page.evaluate(async (data) => {
    const invoke = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<{ id: string }> } }).__TAURI_INTERNALS__.invoke;
    const { id } = await invoke("create_project", { input: { name: "Roman", description: "", projectType: "novel" } });
    await invoke("update_plot", { projectId: id, data });
    window.location.hash = `/workspace/${id}`;
  }, PLOT);
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  await closeHelp();
  await modules.getByRole("button", { name: "Trame", exact: true }).click();
  await closeHelp();
  await clickInView(page.getByRole("complementary", { name: "Fonctionnalités du module" }).getByRole("button", { name: "Plateau des trames" }));
  await closeHelp();
  await expect(card()).toBeVisible();
});

test.afterAll(async () => {
  await app?.close();
});

test("double clic sur un événement : le panneau s'ouvre, même masqué, prêt à modifier", async () => {
  await card().click();
  await panel()
    .getByRole("button", { name: /Fermer/ })
    .click();
  await expect(panel()).toHaveCount(0);

  await card().dblclick();
  const title = panel().getByLabel("Titre", { exact: true });
  await expect(title).toHaveValue("Le carnet d'Émile");
  await expect(title).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type(" retrouvé");
  await expect(card()).toContainText("Le carnet d'Émile retrouvé");
  await shot("plateau-double-clic");

  // F2 renomme toujours sur la carte.
  await card().focus();
  await page.keyboard.press("F2");
  await expect(card().getByRole("textbox")).toBeFocused();
  await page.keyboard.press("Escape");
});

test("le repère du début de l'histoire reste du côté du temps", async () => {
  const arrow = (await main().getByRole("img", { name: "Début de l'histoire" }).boundingBox())!;
  const curve = main().getByRole("img", { name: /Courbe de tension/ });
  if (!(await curve.isVisible())) await main().getByRole("button", { name: "Tension", exact: true }).click();
  expect(arrow.x + arrow.width).toBeLessThanOrEqual((await curve.boundingBox())!.x);
});

test("l'aide de la courbe de tension s'affiche près de la souris", async () => {
  const curve = main().getByRole("img", { name: /Courbe de tension/ });
  const box = (await curve.boundingBox())!;
  const y = 420;
  await page.mouse.move(box.x + 30, y - 30);
  await page.mouse.move(box.x + 30, y, { steps: 3 });
  const bubble = page.getByRole("tooltip");
  await expect(bubble).toContainText("dessiner la tension");
  const tip = (await bubble.boundingBox())!;
  await shot("plateau-tension");
  expect(Math.abs(tip.y + tip.height - y)).toBeLessThan(40);
});

test("un clic sur une trame de la liste fait défiler le plateau jusqu'à elle", async () => {
  const list = page.getByRole("region", { name: /^Trames/ });
  const header = (name: string) => main().getByRole("group", { name: new RegExp(name) });

  // Trame hors de l'écran, dont le seul événement est loin dans le temps.
  await expect(page.locator('[data-event="e3"]')).not.toBeInViewport();
  await list.getByRole("button", { name: /^Secondaire 11/ }).click();
  await expect(header("Secondaire 11")).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-event="e3"]')).toBeInViewport({ ratio: 1 });
  await shot("plateau-trame-choisie");

  await list.getByRole("button", { name: /^L'inventaire/ }).click();
  await expect(header("L'inventaire")).toBeInViewport({ ratio: 1 });
  await expect(header("Secondaire 11")).not.toBeInViewport();

  // Trame masquée : réaffichée, puis montrée.
  await expect(header("Secondaire 12")).toHaveCount(0);
  await list.getByRole("button", { name: /^Secondaire 12/ }).click();
  await expect(header("Secondaire 12")).toBeInViewport({ ratio: 1 });
});
