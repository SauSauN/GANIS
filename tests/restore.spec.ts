/**
 * Un projet dont la base est abîmée ou a disparu revient grâce à ses copies
 * de sécurité, depuis le tableau de bord, sans avoir à s'ouvrir.
 *
 * Tout se passe dans un dossier de données temporaire (voir `ganis-app.ts`) :
 * les bases abîmées ici sont celles de projets créés pour ces parcours.
 */
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

/** Premier affichage après un lancement : long sur un ordinateur chargé. */
const FIRST_DISPLAY = 60_000;

const USER = { username: "restauration_e2e", password: "plume-revenue-1" };
const TEXT = "Le texte à retrouver";

let app: GanisApp;
let page: Page;
const ids = { damaged: "", missing: "", healthy: "" };
const NAMES = { damaged: "Base abîmée", missing: "Base disparue", healthy: "Projet sain" };

/** Appelle une commande du moteur (préparer les données, relire la base). */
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

const projectDir = (id: string) => path.join(app.dataDir, "data", "projets", id);
const db = (id: string) => path.join(projectDir(id), "project.db");
const synopsis = async (projectId: string) => (await engine<{ content: string }>("get_synopsis", { projectId })).content;
const write = (projectId: string, content: string) => engine("update_synopsis", { projectId, input: { content, genres: [], subgenres: [], tone: [] } });

async function login() {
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
}

const card = (name: string) => page.getByRole("button", { name, exact: true }).first();
const failure = (name: string) => page.getByRole("alert").filter({ hasText: `« ${name} » ne s'ouvre pas.` });
const copies = (name: string) => page.getByRole("dialog", { name: `Copies de sécurité de « ${name} »` });

/** Restaure la dernière copie, dans la fenêtre des copies. */
async function restoreLatest(name: string) {
  await copies(name).getByRole("listitem").first().getByRole("button", { name: "Restaurer" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restaurer" }).click();
  await expect(page.getByText(/Projet restauré à la copie du/)).toBeVisible();
  await expect(copies(name)).toHaveCount(0);
}

/** Ouvre le projet d'un clic sur sa carte, et vérifie qu'il s'affiche. */
async function expectOpens(name: string) {
  await clickInView(card(name));
  await expect(page.getByRole("complementary", { name: "Modules du projet" })).toBeVisible({ timeout: FIRST_DISPLAY });
}

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: USER });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await login();
  await page.getByRole("button", { name: "Fermer le guide" }).click();

  for (const kind of ["damaged", "missing", "healthy"] as const) {
    ids[kind] = (await engine<{ id: string }>("create_project", { input: { name: NAMES[kind], description: "", projectType: "novel" } })).id;
    await write(ids[kind], TEXT);
    await engine("create_project_backup", { projectId: ids[kind] });
  }
  await write(ids.healthy, "Un texte plus récent");

  // GANIS relancé : aucune base n'est ouverte, on peut les abîmer.
  app = await app.restart();
  page = app.page;
  await expect(page.getByRole("button", { name: "Se connecter" }).first()).toBeVisible({ timeout: FIRST_DISPLAY });
  for (const suffix of ["", "-wal", "-shm"]) {
    if (suffix) rmSync(db(ids.damaged) + suffix, { force: true });
    rmSync(db(ids.missing) + suffix, { force: true });
  }
  writeFileSync(db(ids.damaged), Buffer.alloc(8192, 0xa5));
  await login();
});

test.afterAll(async () => {
  await app?.close();
});

test("base abîmée : le tableau de bord explique l'échec et restaure une copie", async () => {
  await clickInView(card(NAMES.damaged));
  await expect(failure(NAMES.damaged)).toBeVisible();

  await failure(NAMES.damaged).getByRole("button", { name: "Restaurer une copie" }).click();
  await restoreLatest(NAMES.damaged);
  await expect(page.getByText(/mis de côté dans le dossier du projet/)).toBeVisible();
  await expect(failure(NAMES.damaged)).toHaveCount(0);

  await expectOpens(NAMES.damaged);
  expect(await synopsis(ids.damaged)).toBe(TEXT);

  // La base illisible n'est pas effacée.
  const kept = readdirSync(projectDir(ids.damaged)).filter((name) => name.startsWith("project.db.illisible-"));
  expect(kept).toHaveLength(1);
  expect(readFileSync(path.join(projectDir(ids.damaged), kept[0])).equals(Buffer.alloc(8192, 0xa5))).toBe(true);
});

test("base disparue : l'échec reste expliqué en revenant au tableau de bord", async () => {
  const go = (route: string) =>
    page.evaluate((next) => {
      window.location.hash = next;
    }, route);
  await go("/dashboard");
  await clickInView(card(NAMES.missing));
  await expect(failure(NAMES.missing)).toBeVisible();
  await go("/settings");
  await expect(card(NAMES.missing)).toHaveCount(0);
  await go("/dashboard");
  await expect(failure(NAMES.missing)).toContainText("Les données de ce projet sont introuvables.");
  expect(existsSync(db(ids.missing))).toBe(false);

  await failure(NAMES.missing).getByRole("button", { name: "Restaurer une copie" }).click();
  await restoreLatest(NAMES.missing);
  await expectOpens(NAMES.missing);
  expect(await synopsis(ids.missing)).toBe(TEXT);
});

test("projet sain : le menu de sa carte restaure une copie et garde l'état d'avant", async () => {
  await page.evaluate(() => {
    window.location.hash = "/dashboard";
  });
  await expect(card(NAMES.healthy)).toBeVisible();
  const menu = page
    .locator("[data-slot=card]")
    .filter({ has: card(NAMES.healthy) })
    .first()
    .getByRole("button", { name: "Plus d'actions" });
  await clickInView(menu);
  await page.getByRole("menuitem", { name: "Copies de sécurité" }).click();
  await restoreLatest(NAMES.healthy);
  await expect(page.getByText(/mis de côté/)).toHaveCount(0);

  await expectOpens(NAMES.healthy);
  expect(await synopsis(ids.healthy)).toBe(TEXT);
  // L'état d'avant a sa copie, et rien n'a été mis de côté.
  expect(await engine<unknown[]>("list_project_backups", { projectId: ids.healthy })).toHaveLength(2);
  expect(readdirSync(projectDir(ids.healthy)).filter((name) => name.includes("illisible"))).toEqual([]);
});
