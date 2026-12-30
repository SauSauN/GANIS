/**
 * Détails d'interface vérifiés dans la vraie application :
 * - un seul « œil » dans un champ de mot de passe (WebView2 ajoute le sien) ;
 * - un interrupteur éteint est gris neutre, pas de la couleur du thème.
 */
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const USER = { username: "interface_e2e", password: "plume-claire-1" };

let app: GanisApp;
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
});

test.afterAll(async () => {
  await app?.close();
});

const go = (hash: string) => page.evaluate((next) => void (window.location.hash = next), hash);

async function shot(name: string) {
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, `${name}.png`) });
}

/**
 * Tape un mot de passe court et dit si WebView2 dessine son œil : le bouton
 * n'est pas dans la page, on regarde donc les pixels, `room` px avant le bord
 * droit du champ (la place du bouton de GANIS).
 */
async function hasWindowsEye(field: Locator, room: number): Promise<boolean> {
  await field.click();
  await field.pressSequentially("abc");
  const box = (await field.boundingBox())!;
  const image = await page.screenshot({
    clip: { x: box.x + box.width - room - 32, y: box.y + 6, width: 32, height: box.height - 12 },
    caret: "hide",
  });
  const ink = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if ([0, 1, 2].some((c) => Math.abs(pixels[i + c] - pixels[c]) > 40)) count++;
    }
    return count;
  }, image.toString("base64"));
  await field.fill("");
  return ink > 10;
}

/** Couleur peinte d'un interrupteur, une fois sa transition finie. */
const trackColor = (control: Locator) =>
  control.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    const context = new OffscreenCanvas(1, 1).getContext("2d")!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  });

/** Écart entre les trois composantes : 0 pour un gris pur. */
const tintOf = (color: number[]) => Math.max(...color) - Math.min(...color);

test("création du compte : un seul œil, celui de GANIS, et il fonctionne", async () => {
  await page.getByRole("button", { name: "Se connecter" }).click({ timeout: FIRST_DISPLAY });
  await page.waitForURL(/#\/setup/);
  const password = page.getByLabel("Mot de passe", { exact: true });
  const seen = await hasWindowsEye(password, 36);
  await password.pressSequentially("abc");
  await shot("mot-de-passe");
  expect(seen).toBe(false);

  const eye = page.getByRole("button", { name: "Afficher le mot de passe" }).first();
  await eye.click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Masquer le mot de passe" }).first().click();
  await expect(password).toHaveAttribute("type", "password");
});

test("connexion : sans bouton de GANIS, l'œil de Windows reste", async () => {
  await page.getByLabel("Nom d'utilisateur").fill(USER.username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(USER.password);
  await page.getByLabel("Confirmer le mot de passe").fill(USER.password);
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  await page.getByRole("button", { name: "Menu utilisateur" }).click();
  await page.getByRole("menu").getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible();
  await go("/login");
  expect(await hasWindowsEye(page.getByLabel("Mot de passe", { exact: true }), 4)).toBe(true);
});

test("interrupteur : gris neutre éteint, couleur du thème allumé, en clair et en sombre", async () => {
  await page.getByLabel("Nom d'utilisateur").fill(USER.username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(USER.password);
  await page
    .locator("form")
    .getByRole("button", { name: /Se connecter/ })
    .click();
  await page.waitForURL(/#\/dashboard/);
  await go("/settings");
  await page
    .getByRole("button", { name: /Enregistrement/ })
    .or(page.getByRole("tab", { name: /Enregistrement/ }))
    .first()
    .click();

  const control = page.getByRole("switch", { name: "Enregistrer automatiquement" });
  for (const mode of ["clair", "sombre"]) {
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), mode === "sombre");
    if ((await control.getAttribute("aria-checked")) === "true") await control.click();
    await expect(control).toHaveAttribute("aria-checked", "false");
    await shot(`interrupteur-eteint-${mode}`);
    expect.soft(tintOf(await trackColor(control)), `éteint, ${mode}`).toBeLessThanOrEqual(4);
    await control.click();
    await expect(control).toHaveAttribute("aria-checked", "true");
    expect.soft(tintOf(await trackColor(control)), `allumé, ${mode}`).toBeGreaterThan(60);
  }
});

test("paramètres du projet : mêmes interrupteurs, et ils fonctionnent", async () => {
  const projectId = await page.evaluate(async () => {
    const { invoke } = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<{ id: string }> } }).__TAURI_INTERNALS__;
    return (await invoke("create_project", { input: { name: "Interrupteurs", description: "", projectType: "novel" } })).id;
  });
  await go("/dashboard");
  await go(`/workspace/${projectId}`);
  const help = page.getByRole("button", { name: /Fermer le (guide|tutoriel)/ });
  await page.addLocatorHandler(help, () => help.first().click());
  await page.getByRole("complementary", { name: "Modules du projet" }).getByRole("button", { name: "Paramètres du projet", exact: true }).click();

  for (const [section, name] of [
    ["Découpage", "Mettre à jour les numéros automatiquement"],
    ["Objets", /Activer/],
  ] as const) {
    await page.getByRole("complementary", { name: "Fonctionnalités du module" }).getByRole("button", { name: section, exact: true }).click();
    const control = page.getByRole("switch", { name });
    if ((await control.getAttribute("aria-checked")) === "true") await control.click();
    await expect(control).toHaveAttribute("aria-checked", "false");
    await expect(control).toBeEnabled();
    expect.soft(tintOf(await trackColor(control)), `${section}, éteint`).toBeLessThanOrEqual(4);
    await shot(`interrupteur-${section}`);
    await control.click();
    await expect(control).toHaveAttribute("aria-checked", "true");
    expect.soft(tintOf(await trackColor(control)), `${section}, allumé`).toBeGreaterThan(60);
  }
});
