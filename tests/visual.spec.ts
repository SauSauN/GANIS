/**
 * Captures de référence de GANIS : quelques écrans clés comparés pixel par
 * pixel à une image enregistrée (`tests/visual.spec.ts-snapshots/`).
 * Une retouche d'interface qui déplace une bordure, un bouton ou un
 * espacement fait échouer le test : on regarde la différence dans le
 * rapport, puis on accepte la nouvelle image si le changement est voulu.
 *
 *   cd src-tauri && cargo build
 *   npx playwright test tests/visual.spec.ts                      (comparer)
 *   npx playwright test tests/visual.spec.ts --update-snapshots   (accepter)
 *
 * Les images dépendent de l'écran (police, mise à l'échelle de Windows) :
 * elles se régénèrent sur chaque nouvel ordinateur.
 */
import { expect, test, type Page } from "@playwright/test";
import { launchGanis, type GanisApp } from "./ganis-app";

const USER = { username: "visuel_e2e", password: "plume-visuelle-1" };
const PROJECT = "Roman visuel";

let app: GanisApp;
let page: Page;

test.describe.configure({ mode: "serial" });

// Les images de référence sont propres à l'ordinateur qui les a produites :
// sur les machines de GitHub (autres polices, autre mise à l'échelle), la
// comparaison échouerait à chaque fois. Ces tests ne tournent donc qu'en local.
test.skip(!!process.env.CI, "Captures de référence : comparées seulement en local");

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  // Même taille de fenêtre partout : des captures comparables d'une fois sur l'autre.
  await page.setViewportSize({ width: 1280, height: 800 });
});

test.afterAll(async () => {
  await app?.close();
});

const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });

async function closeHelp() {
  for (const name of ["Fermer le guide", "Fermer le tutoriel"]) {
    const button = page.getByRole("button", { name });
    if (await button.isVisible().catch(() => false)) await button.click();
  }
}

async function openFeature(module: string, feature: string) {
  const button = modules().getByRole("button", { name: module, exact: true });
  // Un second clic sur le module actif replie son panneau : on vérifie avant de recliquer.
  const shown = async () => (await button.getAttribute("aria-pressed")) === "true" && (await features().isVisible());
  for (let attempt = 0; attempt < 3 && !(await shown()); attempt++) {
    await button.click();
    await page.waitForTimeout(300);
    await closeHelp();
  }
  await features().getByRole("button", { name: feature }).first().click();
  await closeHelp();
  // Laisse finir les chargements et les transitions.
  await page.waitForTimeout(600);
}

/** Capture de la fenêtre, heures et dates masquées (elles changent à chaque passage). */
async function snapshot(name: string) {
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: "disabled",
    caret: "hide",
    mask: [page.locator("time")],
    maxDiffPixelRatio: 0.01,
  });
}

test("compte et projet de départ", async () => {
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/#\/setup/);
  await page.getByLabel("Nom d'utilisateur").fill(USER.username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(USER.password);
  await page.getByLabel("Confirmer le mot de passe").fill(USER.password);
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  // Le guide de démarrage s'ouvre seul, un instant après l'arrivée :
  // on l'attend, sinon il s'ouvrirait après `closeHelp` et cacherait l'écran.
  const guide = page.getByRole("dialog", { name: "Guide de démarrage" });
  await guide.getByRole("button", { name: "Fermer le guide" }).click();
  await expect(guide).toBeHidden();
  await snapshot("tableau-de-bord-vide");

  await page.getByRole("button", { name: "Nouveau projet" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Créer un nouveau projet" });
  await dialog.getByLabel("Nom du projet").fill(PROJECT);
  await dialog.getByLabel("Type de création").selectOption({ label: "Roman" });
  await dialog.getByRole("button", { name: "Créer le projet" }).click();
  await page.waitForURL(/#\/workspace\//);
  await page.waitForTimeout(500);
  await closeHelp();
});

const SCREENS: Array<[module: string, feature: string, name: string]> = [
  ["Détails", "Accueil du projet", "accueil-projet"],
  ["Détails", "Galerie", "galerie"],
  ["Détails", "Historique", "historique"],
  ["Détails", "Corbeille", "corbeille"],
  ["Notes", "Liste des notes", "liste-notes"],
  ["Notes", "Mur de post-it", "mur-post-it"],
  ["Trame", "Plateau des trames", "plateau-trames"],
  ["Personnages", "Liste des personnages", "liste-personnages"],
  ["Manuscrit", "Continuité", "continuite"],
];

for (const [module, feature, name] of SCREENS) {
  test(`écran : ${module} › ${feature}`, async () => {
    await openFeature(module, feature);
    await snapshot(name);
  });
}
