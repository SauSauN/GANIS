/**
 * L'ordinateur est perdu : les projets se retrouvent dans un GANIS vide,
 * depuis les copies du dossier externe ou un `.ganix` protégé.
 *
 * Deux dossiers de données temporaires jouent les deux ordinateurs, un
 * troisième la clé USB (voir `ganis-app.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { launchGanis, removeDir, type GanisApp, type LaunchOptions } from "./ganis-app";

/** Premier affichage après un lancement : long sur un ordinateur chargé. */
const FIRST_DISPLAY = 60_000;
const PASSWORD = "lanterne-bleue-7";
const PROJECT = "Le Phare perdu";
const TEXT = "Le texte à retrouver, « en entier »";

const temp = (name: string) => mkdtempSync(path.join(tmpdir(), `ganis-${name}-`));
let usb = "";
let computers: string[] = [];
let folder = "";
let exported = "";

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

/** Nouvel ordinateur : GANIS vide, un compte créé puis connecté. */
async function start(computer: string, username: string, options: LaunchOptions) {
  const user = { username, password: "plume-gardee-4" };
  app = await launchGanis(computer, options);
  page = app.page;
  // Guides du premier lancement : fermés dès qu'ils apparaissent. Avec un
  // fichier ouvert, ils restent derrière sa fenêtre, qui doit s'utiliser telle quelle.
  for (const name of options.file ? [] : ["Fermer le guide", "Fermer le tutoriel"]) {
    const close = page.getByRole("button", { name });
    await page.addLocatorHandler(close, () => close.click());
  }
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: user });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.evaluate(() => {
    window.location.hash = "/login";
  });
  await page.getByLabel("Nom d'utilisateur").fill(user.username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(user.password);
  await page
    .locator("form")
    .getByRole("button", { name: /Se connecter/ })
    .click();
  await page.waitForURL(/#\/dashboard/);
}

async function choosePassword(dialog: ReturnType<Page["getByRole"]>) {
  await dialog.getByLabel("Mot de passe du fichier").fill(PASSWORD);
  await dialog.getByLabel("Confirmer le mot de passe").fill(PASSWORD);
}

/** Double-clic sur le fichier : mot de passe, aperçu, import, texte retrouvé. */
async function importAndRead() {
  const unlock = page.getByRole("dialog", { name: "Fichier protégé" });
  await expect(unlock).toBeVisible({ timeout: FIRST_DISPLAY });
  await unlock.getByLabel("Mot de passe du fichier").fill("lanterne-bleue-8");
  await unlock.getByRole("button", { name: "Ouvrir" }).click();
  await expect(unlock.getByRole("alert")).toContainText("Mot de passe incorrect");
  expect(await engine("list_projects")).toEqual([]);

  await unlock.getByLabel("Mot de passe du fichier").fill(PASSWORD);
  await unlock.getByRole("button", { name: "Ouvrir" }).click();
  const preview = page.getByRole("dialog", { name: "Importer ce projet ?" });
  await expect(preview).toContainText(PROJECT, { timeout: 30_000 });
  await preview.getByRole("button", { name: "Importer" }).click();
  await expect(preview).toBeHidden({ timeout: 30_000 });

  const projects = await engine<{ id: string; name: string; visibility: string }[]>("list_projects");
  expect(projects).toMatchObject([{ name: PROJECT, visibility: "private" }]);
  const synopsis = await engine<{ content: string }>("get_synopsis", { projectId: projects[0].id });
  expect(synopsis.content).toContain(TEXT);
}

// Ici et non au chargement du fichier, que Playwright lit plusieurs fois.
test.beforeAll(() => {
  usb = temp("usb");
  computers = ["pc1", "pc2", "pc3"].map(temp);
  folder = path.join(usb, "Copies GANIS");
  exported = path.join(usb, "Export protégé.ganix");
});
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus && app) {
    const shot = await app.page.screenshot().catch(() => null);
    if (shot) await testInfo.attach("page.png", { body: shot, contentType: "image/png" });
  }
  await app?.close();
});
test.afterAll(async () => {
  for (const dir of [usb, ...computers]) await removeDir(dir);
});

test.describe.serial("copies hors de l'ordinateur", () => {
  test("choisir la clé USB et un mot de passe, puis exporter un fichier protégé", async () => {
    await start(computers[0], "copies_e2e", { dialogs: { folder: usb, saveAs: exported } });
    const project = await engine<{ id: string }>("create_project", { input: { name: PROJECT, description: "", projectType: "novel" } });
    await engine("update_synopsis", { projectId: project.id, input: { content: `<p>${TEXT}</p>`, genres: [], subgenres: [], tone: [] } });

    await page.evaluate(() => {
      window.location.hash = "/settings?section=saving";
    });
    await page.getByRole("button", { name: "Choisir un dossier…" }).click();
    const setting = page.getByRole("dialog", { name: "Mot de passe des copies" });
    await expect(setting).toContainText(usb);
    await expect(setting).toContainText("si vous l'oubliez");
    await choosePassword(setting);
    await setting.getByRole("button", { name: "Activer les copies" }).click();
    await expect(page.getByText("1 projet copié dans le dossier externe.")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Dernière copie :/)).toBeVisible();

    const copies = readdirSync(folder);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatch(/^Le Phare perdu \([0-9a-f]{8}\) .*\.ganix$/);
    expect(readFileSync(path.join(folder, copies[0])).includes("project.xml")).toBe(false);

    // Clé débranchée : dit clairement, sans rien bloquer.
    renameSync(folder, `${folder}-debranchee`);
    await page.evaluate(() => {
      window.location.hash = "/dashboard";
    });
    await expect(page.getByText(PROJECT).first()).toBeVisible();
    await page.evaluate(() => {
      window.location.hash = "/settings?section=saving";
    });
    await expect(page.getByText(/Dossier introuvable/)).toBeVisible({ timeout: FIRST_DISPLAY });
    await expect(page.getByRole("button", { name: "Copier maintenant" })).toBeDisabled();
    if (process.env.GANIS_E2E_SHOTS) {
      await page.getByRole("button", { name: "Copier maintenant" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, "carte.png") });
    }
    renameSync(`${folder}-debranchee`, folder);

    // Export demandé depuis le projet, protégé lui aussi.
    await page.evaluate((id) => {
      window.location.hash = `/workspace/${id}`;
    }, project.id);
    await expect(page.getByRole("menuitem", { name: "Fichier", exact: true })).toBeVisible({ timeout: FIRST_DISPLAY });
    await page.getByRole("menuitem", { name: "Fichier", exact: true }).click();
    await page.getByRole("menuitem", { name: /Exporter le projet/ }).click();
    const asking = page.getByRole("dialog", { name: `Exporter « ${PROJECT} »` });
    await expect(asking).toContainText("Ce projet est privé");
    await asking.getByRole("switch", { name: "Protéger par un mot de passe" }).click();
    await choosePassword(asking);
    if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, "export.png") });
    await asking.getByRole("button", { name: "Exporter", exact: true }).click();
    await expect(page.getByText(/Fichier protégé : son mot de passe/)).toBeVisible({ timeout: 60_000 });
    expect(readFileSync(exported).includes("project.xml")).toBe(false);
  });

  test("ordinateur perdu : la copie s'ouvre dans un GANIS vide", async () => {
    await removeDir(computers[0]);
    await start(computers[1], "nouveau_e2e", { file: path.join(folder, readdirSync(folder)[0]) });
    await importAndRead();
  });

  test("l'export protégé s'ouvre aussi dans un GANIS vide", async () => {
    await start(computers[2], "autre_e2e", { file: exported });
    await importAndRead();
  });
});
