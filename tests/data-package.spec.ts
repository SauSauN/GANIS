/**
 * Paquet de données `.ganixpkg` dans la vraie application : fenêtre
 * d'export, puis import par double-clic dans un autre projet. Les fenêtres
 * « Enregistrer » de Windows ne se pilotent pas : le paquet importé est
 * fabriqué ici, d'après la description du format (`data_package.rs`).
 */
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { launchGanis, removeDir, type GanisApp } from "./ganis-app";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

const invoke = <T>(page: Page, command: string, args: Record<string, unknown>) =>
  page.evaluate(
    ([name, input]) =>
      (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(name, input),
    [command, args] as const,
  ) as Promise<T>;

async function writePackage(target: string) {
  const image = `assets/${sha256(PNG).slice(0, 2)}/${sha256(PNG)}.png`;
  const data = JSON.stringify({
    sheets: [
      { kind: "character", id: "a", firstName: "Léa", lastName: "MARTIN", role: "main", status: "alive", fields: {} },
      {
        kind: "character",
        id: "b",
        firstName: "Kai",
        role: "main",
        status: "alive",
        fields: { occupation: "Pilote", notes: "Deux\nlignes" },
        portrait: { file: image },
      },
      { kind: "item", id: "c", name: "Sabre", type: "sword", status: "intact", fields: {} },
    ],
    relations: [
      { sourceId: "a", targetId: "b", type: "friendship", label: "", description: "", directed: false, intensity: 3, sentiment: "positive", familyLink: null },
    ],
  });
  const zip = new JSZip();
  zip.file(
    "manifest.xml",
    '<?xml version="1.0" encoding="UTF-8"?><manifest format="ganixpkg" formatVersion="2" minAppVersion="0.1.0" createdWith="1.0.0">' +
      '<package id="p" name="Mon manga — données" createdAt="2026-01-01T00:00:00Z" sourceProjectType="manga"/><description/></manifest>',
  );
  zip.file("checksums.xml", CHECKSUMS.replace("HASH", sha256(data)));
  zip.file("data.json", data);
  zip.file(image, PNG, { createFolders: false });
  writeFileSync(target, await zip.generateAsync({ type: "nodebuffer" }));
}

const CHECKSUMS = '<?xml version="1.0" encoding="UTF-8"?><checksums algorithm="sha256"><file path="data.json" sha256="HASH"/></checksums>';

let app: GanisApp;
let folder: string;

test.beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), "ganis-pkg-"));
});
// En cas d'échec : capture d'écran et arbre d'accessibilité de la fenêtre.
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus || !app) return;
  const snapshot = await app.page
    .locator("body")
    .ariaSnapshot()
    .catch(() => "");
  await testInfo.attach("page.aria.yml", { body: snapshot, contentType: "text/yaml" });
  if (process.env.GANIS_E2E_DUMP) console.log(app.page.url(), snapshot);
});
test.afterAll(async () => {
  await app?.close();
  await removeDir(folder);
});

test("des fiches passent d'un projet à un autre", async () => {
  const file = path.join(folder, "Mon manga — données.ganixpkg");
  await writePackage(file);

  app = await launchGanis(path.join(folder, "app"), { file });
  const page = app.page;
  const shot = async (name: string) => {
    if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: `${process.env.GANIS_E2E_SHOTS}/${name}.png` });
  };

  // Premier compte (données de test, dans un dossier temporaire).
  // Le premier affichage peut être lent : attendre l'accueil avant de naviguer.
  await page.getByRole("button", { name: "Se connecter" }).click({ timeout: 90_000 });
  await page.waitForURL(/#\/setup/);
  await page.getByLabel("Nom d'utilisateur").fill("auteur_e2e");
  await page.getByLabel("Mot de passe", { exact: true }).fill("plume-violette-1");
  await page.getByLabel("Confirmer le mot de passe").fill("plume-violette-1");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();

  const project = await invoke<{ id: string }>(page, "create_project", {
    input: { name: "Série", description: "", projectType: "series" },
  });
  // « Léa » existe déjà : elle doit être signalée, pas remplacée.
  await invoke(page, "create_character", {
    projectId: project.id,
    input: { firstName: "Léa", lastName: "Martin", role: "main", status: "alive", fields: { occupation: "Actrice" } },
  });
  await page.evaluate((id) => {
    window.location.hash = `/workspace/${id}`;
  }, project.id);

  const dialog = page.getByRole("dialog", { name: "Importer des données" });
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  // Le tutoriel du premier projet s'ouvre par-dessus.
  await page.getByRole("button", { name: "Fermer le tutoriel" }).click();
  await expect(dialog.getByText("Ce nom existe déjà dans le projet")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /Léa/ })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /Kai/ })).toBeChecked();
  await shot("import-donnees");
  await dialog.getByRole("button", { name: "Ajouter au projet" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/2 fiches ajoutées à « Série »/)).toBeVisible();
  await shot("import-donnees-fait");

  type Character = { firstName: string; fields: Record<string, string>; portraitUpdatedAt: string | null };
  const characters = await invoke<Character[]>(page, "list_characters", { projectId: project.id });
  expect(characters.map((c) => [c.firstName, c.fields.occupation, Boolean(c.portraitUpdatedAt)])).toEqual([
    ["Kai", "Pilote", true],
    ["Léa", "Actrice", false],
  ]);
  // Le module Objets, désactivé, apparaît avec l'objet ajouté.
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  await expect(modules.getByRole("button", { name: "Objets", exact: true })).toBeVisible();

  // Export : menu Projet, rien de coché au départ.
  await page.getByRole("menuitem", { name: "Projet", exact: true }).click();
  await shot("menu-projet");
  await page.getByRole("menuitem", { name: "Exporter des données" }).click();
  const exporting = page.getByRole("dialog", { name: "Exporter des données" });
  await expect(exporting.getByRole("button", { name: /Enregistrer le paquet/ })).toBeDisabled();
  await exporting.getByRole("checkbox", { name: /Kai/ }).check();
  await expect(exporting.getByRole("button", { name: /Enregistrer le paquet/ })).toBeEnabled();
  await shot("export-donnees");
});
