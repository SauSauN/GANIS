/**
 * Mise à jour intégrée, de bout en bout, sans rien installer : un serveur
 * local joue le rôle de GitHub, les clés sont temporaires et
 * l'« installateur » est un petit programme qui note seulement ses arguments.
 */
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchGanis, removeDir, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = "9.0.0";
const TEXT = "Le phare s'éteint à minuit.";

type Mode = "good" | "tampered" | "wrongKey" | "oldVersion" | "cut" | "slow" | "missing";

let work = "";
let server: Server;
let mode: Mode = "good";
let app: GanisApp;
let page: Page;
let id = "";

const marker = () => path.join(work, "installateur-lance.txt");
const backups = () => path.join(app.dataDir, "data", "copies-de-securite", id);

function signer(...args: string[]) {
  execFileSync(process.execPath, [path.join(ROOT, "node_modules/@tauri-apps/cli/tauri.js"), "signer", ...args], { stdio: "pipe" });
}

/** Signe le faux installateur ; la signature est rendue. */
function sign(file: string, key: string, version: string): string {
  signer("sign", "-f", path.join(work, key), "-p", "", "--app-version", version, file);
  return readFileSync(`${file}.sig`, "utf8").trim();
}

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

async function shot(name: string) {
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, `${name}.png`) });
}

const write = (content: string) => engine("update_synopsis", { projectId: id, input: { content, genres: [], subgenres: [], tone: [] } });

/** « Aide › À propos », vérifier, puis choisir d'installer. */
async function install() {
  await page.getByRole("menubar").getByRole("menuitem", { name: "Aide", exact: true }).click();
  await page.getByRole("menuitem", { name: /À propos de GANIS/ }).click();
  await page.getByRole("button", { name: "Vérifier les mises à jour" }).click();
  await page.getByRole("button", { name: `Installer la version ${VERSION}` }).click();
  await expect(page.getByRole("dialog", { name: `Installer GANIS ${VERSION}` })).toBeVisible();
  await page.getByRole("button", { name: "Installer et redémarrer" }).click();
}

/** L'installation échoue avec ce message, sans rien lancer ni rien perdre. */
async function expectRefused(message: RegExp) {
  await install();
  const failed = page.getByRole("alertdialog", { name: `La version ${VERSION} n'a pas été installée` });
  await expect(failed.getByRole("alert")).toHaveText(message, { timeout: 60_000 });
  await expect(failed.getByRole("button", { name: "Télécharger à la main" })).toBeVisible();
  await shot("mise-a-jour-refusee");
  await failed.getByRole("button", { name: "Fermer" }).click();
  expect(existsSync(marker())).toBe(false);
  expect((await engine<{ content: string }>("get_synopsis", { projectId: id })).content).toContain(TEXT);
}

test.beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), "ganis-update-e2e-"));
  mkdirSync(path.join(work, "temp"));
  for (const key of ["bonne", "autre"]) signer("generate", "--ci", "-p", "", "-w", path.join(work, key));

  const source = path.join(work, "installateur.rs");
  const exe = path.join(work, "installateur.exe");
  writeFileSync(
    source,
    `#![windows_subsystem = "windows"]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::fs::write(std::env::var("GANIS_TEST_MARKER").unwrap(), args.join(" ")).unwrap();
}
`,
  );
  execFileSync("rustc", ["-o", exe, source], { stdio: "pipe" });
  const bytes = readFileSync(exe);
  const signatures = { good: sign(exe, "bonne", VERSION), wrongKey: sign(exe, "autre", VERSION), oldVersion: sign(exe, "bonne", "0.9.0") };

  server = createServer((request, response) => {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    if (request.url === "/latest.json") {
      if (mode === "missing") return void response.writeHead(404).end();
      const signature = mode === "wrongKey" || mode === "oldVersion" ? signatures[mode] : signatures.good;
      return void response.end(JSON.stringify({ version: VERSION, platforms: { "windows-x86_64": { signature, url: `${base}/setup.exe` } } }));
    }
    response.writeHead(200, { "Content-Length": bytes.length });
    if (mode === "cut" || mode === "slow") {
      response.write(bytes.subarray(0, bytes.length / 2));
      if (mode === "cut") setTimeout(() => response.destroy(), 300);
      return;
    }
    const sent = Buffer.from(bytes);
    if (mode === "tampered") sent[sent.length - 1] ^= 1;
    response.end(sent);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));

  app = await launchGanis(undefined, {
    env: {
      GANIS_TEST_UPDATE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/latest.json`,
      GANIS_TEST_UPDATE_KEY: readFileSync(path.join(work, "bonne.pub"), "utf8").trim(),
      GANIS_TEST_MARKER: marker(),
      // L'installateur téléchargé est posé dans le dossier temporaire.
      TEMP: path.join(work, "temp"),
      TMP: path.join(work, "temp"),
    },
  });
  page = app.page;
  await page.route("https://api.github.com/**", (route) =>
    route.fulfill({
      json: { tag_name: `v${VERSION}`, html_url: "https://github.com/SauSauN/GANIS/releases" },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  id = (await engine<{ id: string }>("create_project", { input: { name: "Roman du phare", description: "", projectType: "novel" } })).id;
  await write(TEXT);
});

test.afterAll(async () => {
  await app?.close();
  server?.closeAllConnections();
  server?.close();
  if (work) await removeDir(work);
});

const REFUSED: [string, Mode, RegExp][] = [
  ["fichier modifié en route", "tampered", /pas une version authentique/],
  ["fichier signé avec une autre clé", "wrongKey", /pas une version authentique/],
  ["ancienne version présentée comme nouvelle", "oldVersion", /pas une version authentique/],
  ["connexion coupée pendant le téléchargement", "cut", /connexion interrompue/],
  ["version sans fichier de mise à jour", "missing", /téléchargez-la à la main/],
];

for (const [title, next, message] of REFUSED) {
  test(`${title} : rien n'est installé`, async () => {
    mode = next;
    await expectRefused(message);
  });
}

test("copie de sécurité impossible : rien n'est téléchargé ni installé", async () => {
  mode = "good";
  await write(`${TEXT} Encore.`);
  // Un fichier à la place du dossier des copies : écriture impossible.
  const kept = `${backups()}-de-cote`;
  renameSync(backups(), kept);
  writeFileSync(backups(), "x");
  await expectRefused(/« Roman du phare » a échoué/);
  rmSync(backups());
  renameSync(kept, backups());
});

test("téléchargement annulé : GANIS reste ouvert, rien n'est installé", async () => {
  mode = "slow";
  await install();
  await expect(page.getByRole("status").filter({ hasText: /Téléchargement… \d+ %/ })).toBeVisible();
  await shot("mise-a-jour-telechargement");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(existsSync(marker())).toBe(false);
});

test("version authentique : copie, fermeture propre, puis installateur", async () => {
  mode = "good";
  await write(`${TEXT} Fin.`);
  const before = new Set(readdirSync(backups()));
  await install();

  expect(await app.exited()).toBe(0);
  await expect.poll(() => existsSync(marker()) && readFileSync(marker(), "utf8")).toMatch(/\/P \/UPDATE \/R/);
  expect(readdirSync(backups()).filter((name) => !before.has(name))).toHaveLength(1);
  // Bases fermées proprement : SQLite a rangé son journal.
  const project = path.join(app.dataDir, "data", "projets", id);
  expect(readdirSync(project).filter((name) => name.endsWith("-wal"))).toEqual([]);

  app = await app.restart();
  page = app.page;
  await expect.poll(async () => (await engine<{ content: string }>("get_synopsis", { projectId: id })).content).toContain("Fin.");
});
