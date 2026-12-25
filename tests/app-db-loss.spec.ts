/**
 * La base des comptes et des clés (`app.db`) disparaît ou s'abîme : GANIS
 * le dit, ne crée rien à sa place, et la restaure depuis ses copies.
 *
 * Tout se passe dans un dossier de données temporaire (voir `ganis-app.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EXE, clickInView, launchGanis, removeDir, type GanisApp } from "./ganis-app";

/** Premier affichage après un lancement : long sur un ordinateur chargé. */
const FIRST_DISPLAY = 60_000;
const USER = { username: "cles_e2e", password: "plume-gardee-2" };
const PROJECT = "Roman aux clés gardées";
const TEXT = "Le texte à retrouver";

const root = mkdtempSync(path.join(tmpdir(), "ganis-e2e-"));
const data = path.join(root, "data");
const db = path.join(data, "app.db");
const copies = path.join(data, "copies-de-securite", "application");

let app: GanisApp;
let page: Page;
let projectId = "";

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

async function launch() {
  app = await launchGanis(root);
  page = app.page;
}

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

/** Processus GANIS de cette compilation (jamais un GANIS installé). */
function running(): number[] {
  const script = `Get-CimInstance Win32_Process -Filter "Name='ganis.exe'" | Where-Object { $_.ExecutablePath -eq '${EXE}' } | ForEach-Object ProcessId`;
  return execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).split(/\s+/).filter(Boolean).map(Number);
}

/**
 * GANIS se relance lui-même : on vérifie que ce nouveau GANIS démarre, on
 * l'arrête, puis on en lance un que Playwright peut piloter.
 */
async function relaunchedAfter(action: () => Promise<void>) {
  const before = running();
  await action();
  let next: number[] = [];
  await expect.poll(() => (next = running().filter((pid) => !before.includes(pid))).length, { timeout: 30_000, message: "GANIS doit se relancer" }).toBe(1);
  await app.close();
  execFileSync("taskkill", ["/PID", String(next[0]), "/T", "/F"], { stdio: "ignore" });
  await expect.poll(() => running().includes(next[0])).toBe(false);
  await launch();
}

const alertScreen = () => page.getByRole("heading", { name: "Vos comptes et vos clés sont introuvables" });

/** Le compte s'ouvre et le projet privé se lit. */
async function expectEverythingBack() {
  await expect(page.getByRole("button", { name: "Se connecter" }).first()).toBeVisible({ timeout: FIRST_DISPLAY });
  await login();
  await clickInView(page.getByRole("button", { name: PROJECT, exact: true }).first());
  await expect(page.getByRole("complementary", { name: "Modules du projet" })).toBeVisible({ timeout: FIRST_DISPLAY });
  expect((await engine<{ content: string }>("get_synopsis", { projectId })).content).toBe(TEXT);
}

const restoreLatest = () =>
  page.getByRole("list", { name: "Copies de sécurité" }).getByRole("button", { name: "Restaurer" }).first().click({ noWaitAfter: true });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await launch();
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: USER });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await login();
  projectId = (await engine<{ id: string }>("create_project", { input: { name: PROJECT, description: "", projectType: "novel" } })).id;
  await engine("update_synopsis", { projectId, input: { content: TEXT, genres: [], subgenres: [], tone: [] } });
  // Le compte et le projet sont copiés d'eux-mêmes, en une minute au plus.
  const first = readdirSync(copies).length;
  await expect.poll(() => readdirSync(copies).filter((name) => name.endsWith(".db")).length, { timeout: 80_000 }).toBeGreaterThan(first);
  await app.close();
});

test.afterAll(async () => {
  await app?.close();
  await removeDir(root);
});

test("app.db disparue : alerte, restauration, projet privé retrouvé", async () => {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(db + suffix, { force: true });
  await launch();
  await expect(alertScreen()).toBeVisible({ timeout: FIRST_DISPLAY });
  await expect(page.getByText(/a disparu/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Commencer" })).toHaveCount(0);
  expect(existsSync(db)).toBe(false);

  await relaunchedAfter(restoreLatest);
  await expectEverythingBack();
  await app.close();
});

test("app.db abîmée : la clé de l'ordinateur n'est pas accusée, la base est mise de côté", async () => {
  for (const suffix of ["-wal", "-shm"]) rmSync(db + suffix, { force: true });
  writeFileSync(db, Buffer.alloc(16_384, 0xa5));
  await launch();
  await expect(alertScreen()).toBeVisible({ timeout: FIRST_DISPLAY });
  await expect(page.getByText(/est abîmé/)).toBeVisible();

  await relaunchedAfter(restoreLatest);
  await expectEverythingBack();
  expect(readdirSync(data).filter((name) => /^app\.db\.illisible-.*Z$/.test(name))).toHaveLength(1);
  await app.close();
});

test("repartir de zéro : après confirmation, sans effacer les projets", async () => {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(db + suffix, { force: true });
  await launch();
  await page.getByRole("button", { name: "Repartir de zéro…" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();
  expect(existsSync(db)).toBe(false);

  await page.getByRole("button", { name: "Repartir de zéro…" }).click();
  await relaunchedAfter(() => page.getByRole("alertdialog").getByRole("button", { name: "Repartir de zéro" }).click({ noWaitAfter: true }));
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  expect(existsSync(path.join(data, "projets", projectId, "project.db"))).toBe(true);
  expect(readdirSync(path.join(data, "copies-de-securite")).some((name) => name.startsWith("application-ancienne-"))).toBe(true);
});
