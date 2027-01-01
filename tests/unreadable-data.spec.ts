/**
 * Données illisibles : le projet reste au tableau de bord avec un
 * avertissement, et une trame, un arc ou une planche illisible n'est jamais
 * remplacé par un document vide.
 *
 * Les bases sont chiffrées et le moteur refuse d'y écrire un document
 * abîmé : ici, on abîme donc ses réponses entre le moteur et l'écran. Les
 * vraies lignes abîmées sont testées dans `encryption_tests.rs`.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const BROKEN = '{"lanes":[{"id":"a","name":"Vengeance"';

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

/** Capture facultative, pour regarder l'écran après coup. */
async function shot(name: string) {
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, `${name}.png`) });
}

const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });
const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
async function closeHelp() {
  for (const name of ["Fermer le guide", "Fermer le tutoriel"]) {
    const button = page.getByRole("button", { name });
    if (await button.isVisible().catch(() => false)) await button.click();
  }
}
async function openModule(name: string) {
  const button = modules().getByRole("button", { name, exact: true });
  const shown = async () => (await button.getAttribute("aria-pressed")) === "true" && (await features().isVisible());
  for (let attempt = 0; attempt < 3 && !(await shown()); attempt++) {
    await button.click();
    await page.waitForTimeout(300);
    await closeHelp();
  }
  await expect(features()).toBeVisible();
}

async function openFeature(module: string, feature: string | RegExp) {
  await openModule(module);
  await features().getByRole("button", { name: feature }).first().click();
  await closeHelp();
}

const written = () => page.evaluate(() => (window as unknown as { ganisWrites: string[] }).ganisWrites);

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: { username: "illisible_e2e", password: "plume-abimee-1" } });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.evaluate(() => {
    window.location.hash = "/login";
  });
  await page.getByLabel("Nom d'utilisateur").fill("illisible_e2e");
  await page.getByLabel("Mot de passe", { exact: true }).fill("plume-abimee-1");
  await page
    .locator("form")
    .getByRole("button", { name: /Se connecter/ })
    .click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();

  // Réponses abîmées, et relevé des écritures qui les remplaceraient.
  await page.evaluate((broken) => {
    const writes: string[] = [];
    (window as unknown as { ganisWrites: string[] }).ganisWrites = writes;
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const command = url.startsWith("http://ipc.localhost/") ? decodeURIComponent(url.split("/").pop() ?? "") : "";
      if (["update_plot", "save_character_arc", "save_board_items"].includes(command)) writes.push(command);
      const response = await real(input, init);
      if (!["list_projects", "get_plot", "list_boards", "list_character_arcs"].includes(command) || !response.ok) return response;
      const value = await response.json();
      const damaged =
        command === "list_projects"
          ? value.map((p: { name: string }) => (p.name === "Clé perdue" ? { ...p, damage: "key" } : { ...p, damage: "details" }))
          : command === "get_plot"
            ? { ...value, data: broken }
            : value.map((b: object) => ({ ...b, data: broken }));
      return new Response(JSON.stringify(damaged), { status: response.status, headers: response.headers });
    };
  }, BROKEN);
});

test.afterAll(async () => {
  await app?.close();
});

test("le projet abîmé reste visible, et sa trame et sa planche illisibles ne sont pas réécrites", async () => {
  const { id } = await engine<{ id: string }>("create_project", { input: { name: "Projet 1a2b3c4d", description: "", projectType: "novel" } });
  await engine("create_project", { input: { name: "Clé perdue", description: "", projectType: "novel" } });
  const lina = await engine<{ id: string }>("create_character", {
    projectId: id,
    input: { firstName: "Lina", lastName: "", role: "protagonist", status: "alive", fields: {} },
  });
  await engine("save_character_arc", { projectId: id, characterId: lina.id, data: "{}" });
  await engine("create_board", { projectId: id, name: "Ambiances" });
  await page.evaluate(() => {
    window.location.hash = "/settings";
  });
  await page.evaluate(() => {
    window.location.hash = "/dashboard";
  });

  await expect(page.getByText("Son contenu s'ouvre normalement", { exact: false })).toBeVisible();
  await expect(page.getByText("La clé de ce projet est illisible", { exact: false })).toBeVisible();
  await shot("abime-tableau");

  await clickInView(page.getByRole("button", { name: "Projet 1a2b3c4d", exact: true }).first());
  await expect(page.getByRole("complementary", { name: "Modules du projet" })).toBeVisible({ timeout: FIRST_DISPLAY });
  const prepared = await written();
  // Guide de la première ouverture d'un projet.
  await page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ }).click();
  await openFeature("Trame", "Plateau des trames");
  // Au milieu de l'écran et dans le panneau : jamais un plateau vide.
  await expect(page.locator("main").getByText(/La trame de ce projet est illisible/)).toBeVisible();
  await expect(features().getByText(/La trame de ce projet est illisible/)).toBeVisible();
  await shot("abime-trame");

  await openFeature("Notes", "Planches d'inspiration");
  await clickInView(page.locator("main").getByRole("button", { name: /Ambiances/ }));
  await expect(page.getByRole("alert").filter({ hasText: "La planche « Ambiances » est illisible" })).toBeVisible();
  await shot("abime-planche");

  await openFeature("Personnages", /Arcs/);
  await expect(page.getByRole("alert").filter({ hasText: "L'arc de Lina est illisible" })).toBeVisible();
  await shot("abime-arc");

  await page.waitForTimeout(1500);
  expect(await written()).toEqual(prepared);
});

test("une fiche illisible n'est ni vidée ni réécrite, et une version précédente la répare", async () => {
  const { id } = await engine<{ id: string }>("create_project", { input: { name: "Fiches", description: "", projectType: "novel" } });
  const input = { firstName: "Lina", lastName: "", role: "main", status: "alive", fields: { description: "Reine du phare" } };
  const lina = await engine<{ id: string }>("create_character", { projectId: id, input });
  await engine("create_version", { projectId: id, kind: "character", itemId: lina.id, name: "Bonne version" });
  await engine("update_character", { projectId: id, characterId: lina.id, input: { ...input, fields: { description: "Texte plus récent" } } });

  // Réponse d'une fiche abîmée, jusqu'à ce qu'une version soit remise.
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    const state = window as unknown as { ganisWrites: string[]; repaired?: boolean };
    state.ganisWrites.length = 0;
    window.fetch = async (request, init) => {
      const url = String(request instanceof Request ? request.url : request);
      const command = url.startsWith("http://ipc.localhost/") ? decodeURIComponent(url.split("/").pop() ?? "") : "";
      if (command === "update_character") state.ganisWrites.push(command);
      const response = await real(request, init);
      if (command === "restore_version" && response.ok) state.repaired = true;
      if (command !== "list_characters" || state.repaired || !response.ok) return response;
      const sheets = (await response.json()).map((sheet: object) => ({ ...sheet, fields: {}, damaged: true }));
      return new Response(JSON.stringify(sheets), { status: response.status, headers: response.headers });
    };
  });

  await page.evaluate(() => {
    window.location.hash = "/settings";
  });
  await page.evaluate(() => {
    window.location.hash = "/dashboard";
  });
  await clickInView(page.getByRole("button", { name: "Fiches", exact: true }).first());
  await expect(modules()).toBeVisible({ timeout: FIRST_DISPLAY });
  await openFeature("Personnages", /Lina/);
  const main = page.getByRole("main");
  await expect(main.getByRole("alert").filter({ hasText: "Cette fiche est illisible" })).toBeVisible();
  await expect(main.getByRole("textbox")).toHaveCount(0);
  await shot("abime-fiche");
  // Au-delà du délai de l'enregistrement automatique.
  await page.waitForTimeout(1500);
  expect(await written()).toEqual([]);

  await main.getByRole("button", { name: "Versions" }).click();
  const versions = page.getByRole("dialog");
  await versions.getByRole("button", { name: /Bonne version/ }).click();
  await versions.getByRole("button", { name: /^Restaurer/ }).click();
  await expect(main.getByText("Reine du phare").first()).toBeVisible();
  expect(await written()).toEqual([]);
});

test("des réglages illisibles sont signalés, et rien ne s'écrit par-dessus", async () => {
  const { id } = await engine<{ id: string }>("create_project", { input: { name: "Réglages", description: "", projectType: "novel" } });
  await engine("set_location_custom_types", { projectId: id, types: [{ name: "Phare", category: "built" }] });
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    (window as unknown as { ganisWrites: string[] }).ganisWrites.length = 0;
    window.fetch = async (request, init) => {
      const url = String(request instanceof Request ? request.url : request);
      const command = url.startsWith("http://ipc.localhost/") ? decodeURIComponent(url.split("/").pop() ?? "") : "";
      if (/^set_(location|character)_(list|custom_types)$|^save_coherence/.test(command)) {
        (window as unknown as { ganisWrites: string[] }).ganisWrites.push(command);
      }
      const response = await real(request, init);
      if (!["get_location_settings", "get_character_settings", "get_coherence_settings"].includes(command) || !response.ok) return response;
      if ((window as unknown as { ganisHealthy?: boolean }).ganisHealthy) return response;
      const value = await response.json();
      const damaged =
        command === "get_coherence_settings"
          ? { ...value, data: '{"facts":{"character:c1":{"bi' }
          : { ...value, lists: {}, ...(command === "get_location_settings" ? { customTypes: [] } : {}), damaged: ["customTypes", "lists"] };
      return new Response(JSON.stringify(damaged), { status: response.status, headers: response.headers });
    };
    window.location.hash = "/settings";
  });
  await page.evaluate(() => {
    window.location.hash = "/dashboard";
  });
  await clickInView(page.getByRole("button", { name: "Réglages", exact: true }).first());
  await expect(modules()).toBeVisible({ timeout: FIRST_DISPLAY });

  const main = page.getByRole("main");
  const notice = main.getByRole("alert").filter({ hasText: "Ces données sont illisibles" });
  await openModule("Paramètres du projet");
  await features().getByRole("button", { name: "Lieux", exact: true }).click();
  await expect(notice).toHaveCount(2);
  await expect(main.getByRole("textbox", { name: "Nom du type" })).toBeDisabled();
  await shot("abime-reglages");
  await features().getByRole("button", { name: "Personnages", exact: true }).click();
  await expect(notice).toHaveCount(1);
  expect(await written()).toEqual([]);

  // Sans les réponses abîmées : les vrais types sont toujours là.
  await page.evaluate(() => {
    (window as unknown as { ganisHealthy: boolean }).ganisHealthy = true;
  });
  const settings = await engine<{ customTypes: { name: string }[] }>("get_location_settings", { projectId: id });
  expect(settings.customTypes.map((type) => type.name)).toEqual(["Phare"]);
});
