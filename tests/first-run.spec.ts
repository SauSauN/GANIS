/**
 * Premier lancement réel : la fenêtre de démarrage (chargement), puis
 * l'assistant (langue, niveau), sur un profil neuf. Contrairement à
 * `ganis.spec.ts`, la fenêtre de démarrage n'est pas sautée.
 *
 *   cd src-tauri && cargo build
 *   npx playwright test tests/first-run.spec.ts
 */
import { expect, test } from "@playwright/test";
import { launchGanis, windowPage, type GanisApp } from "./ganis-app";

let app: GanisApp | null = null;

test.afterEach(async () => {
  await app?.close();
  app = null;
});

test("profil neuf : chargement, assistant, puis fenêtre principale ; l'assistant ne revient pas", async () => {
  app = await launchGanis(undefined, { startup: true });
  const startup = await windowPage(app.browser, "startup");

  // Chargement (3,5 s au moins), puis l'assistant.
  await expect(startup.getByText("Bienvenue dans GANIS")).toBeVisible({ timeout: 30_000 });
  await expect(startup.getByText("Étape 1 sur 3")).toBeVisible();

  // Langue : l'anglais change l'assistant aussitôt, puis retour au français.
  const languages = startup.getByRole("radiogroup", { name: "Langue de l'interface" });
  await languages.getByRole("radio", { name: /English/ }).click();
  await expect(startup.getByRole("button", { name: "Next" })).toBeVisible();
  await startup
    .getByRole("radiogroup")
    .getByRole("radio", { name: /Français/ })
    .click();
  await startup.getByRole("button", { name: "Suivant" }).click();

  // Niveau.
  await expect(startup.getByText("Étape 2 sur 3")).toBeVisible();
  await startup.getByRole("radio", { name: /Je débute/ }).click();
  await startup.getByRole("button", { name: "Suivant" }).click();

  // Récapitulatif, puis la fenêtre principale prend le relais.
  await expect(startup.getByText("Tout est prêt")).toBeVisible();
  await startup.getByRole("button", { name: "Commencer" }).click();

  await expect(app.page.getByRole("heading", { level: 1 })).toContainText("Donnez forme à vos histoires");
  expect(await app.page.evaluate(() => document.documentElement.lang)).toMatch(/^fr/);

  // Second lancement sur le même profil : chargement seulement, pas d'assistant.
  app = await app.restart();
  await expect(app.page.getByRole("heading", { level: 1 })).toContainText("Donnez forme à vos histoires", { timeout: 30_000 });
  const pages = app.browser.contexts().flatMap((context) => context.pages());
  for (const page of pages) {
    await expect(page.getByText("Étape 1 sur 3")).toHaveCount(0);
  }
});
