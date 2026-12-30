/**
 * Petits défauts d'interface de l'audit (tableau E), vérifiés dans la vraie
 * application : boutons en double, colonne coupée, titres répétés, filtres,
 * erreurs empilées, noms accessibles, recherche sans accents, corbeille.
 */
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;

let app: GanisApp;
let page: Page;
let projectId = "";

const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });
const view = () => page.getByRole("tabpanel").first();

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

/** Commandes refusées, comme par un disque plein ; sans argument, tout repasse. */
async function refuse(...commands: string[]) {
  await page.evaluate((next) => {
    const w = window as unknown as { refused?: string[]; fetch: typeof fetch };
    if (!w.refused) {
      const real = w.fetch.bind(window);
      w.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("ipc") && w.refused?.includes(decodeURIComponent(url.split("/").pop() ?? ""))) {
          const body = JSON.stringify({ code: "DATABASE", key: "database", message: "database or disk is full" });
          return new Response(body, { status: 200, headers: { "Tauri-Response": "error", "content-type": "application/json" } });
        }
        return real(input, init);
      };
    }
    w.refused = next;
  }, commands);
}

async function go(route: string) {
  await page.evaluate((next) => void (window.location.hash = next), route);
}

async function openFeature(module: string, feature: string | RegExp) {
  const button = modules().getByRole("button", { name: module, exact: true });
  const shown = async () => (await button.getAttribute("aria-pressed")) === "true" && (await features().isVisible());
  for (let attempt = 0; attempt < 3 && !(await shown()); attempt++) {
    await button.click();
    await page.waitForTimeout(300);
  }
  await features().getByRole("button", { name: feature }).first().click();
  await page.waitForTimeout(400);
}

async function shot(name: string) {
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, `${name}.png`) });
}

const background = (target: Locator) => target.evaluate((element) => getComputedStyle(element).backgroundColor);

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  const help = page.getByRole("button", { name: /Fermer le (guide|tutoriel)/ });
  await page.addLocatorHandler(help, () => help.first().click());

  const input = { name: "Hélène en été", description: "", projectType: "novel" };
  projectId = (await engine<{ id: string }>("create_project", { input })).id;
  await engine("create_project", { input: { ...input, name: "Autre" } });
  await go("/settings");
  await go("/dashboard");
  await expect(page.getByRole("button", { name: "Hélène en été", exact: true })).toBeVisible();
});

test.afterAll(async () => {
  await app?.close();
});

async function openProject() {
  await go("/dashboard");
  await engine("open_project", { projectId });
  await go(`/workspace/${projectId}`);
  await expect(modules()).toBeVisible({ timeout: FIRST_DISPLAY });
}

test("tableau de bord : filtres compacts, recherche sans tenir compte des accents", async () => {
  const filtre = page.getByRole("button", { name: /Projets actifs 2/ });
  await expect(filtre).toHaveAttribute("aria-pressed", "true");
  await shot("tableau-de-bord");
  expect.soft((await filtre.boundingBox())!.height, "hauteur d'un filtre").toBeLessThan(48);

  const recherche = page.getByRole("textbox", { name: "Rechercher un projet" });
  await recherche.fill("helene");
  await expect.soft(page.getByRole("button", { name: "Hélène en été", exact: true })).toBeVisible({ timeout: 3_000 });
  await expect.soft(page.getByRole("button", { name: "Autre", exact: true })).toHaveCount(0);
  await recherche.fill("");

  // Listes vides : même cadre en petits traits partout, icône et texte, sans bouton.
  const vide = page.getByTestId("projects-empty");
  const verifier = async (titre: string, nom: string) => {
    await expect(vide.getByRole("heading", { name: titre })).toBeVisible();
    await expect.soft(vide).toHaveCSS("border-top-style", "dashed");
    await expect.soft(vide.getByRole("button")).toHaveCount(0);
    await shot(nom);
  };
  await recherche.fill("introuvable-xyz");
  await verifier("Aucun projet ne correspond", "vide-recherche");
  await recherche.fill("");
  await page.getByRole("button", { name: /^Favoris 0/ }).click();
  await verifier("Aucun projet favori", "vide-favoris");
  await page.getByRole("button", { name: /^Corbeille 0/ }).click();
  await verifier("La corbeille est vide", "vide-corbeille");
  await page.getByRole("button", { name: /^Projets actifs 2/ }).click();
});

test("synopsis : éditeur nommé ; échecs répétés, un seul message, « Réessayer » enregistre le dernier texte", async () => {
  await openProject();
  await openFeature("Détails", "Synopsis du projet");
  await expect.soft(view().getByRole("textbox", { name: "Contenu" })).toBeVisible({ timeout: 3_000 });
  const editeur = view().locator("[contenteditable=true]").first();

  await refuse("update_synopsis");
  await editeur.click();
  await page.keyboard.type("Premier.");
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(300);
  }
  const erreur = page.getByRole("alert").filter({ hasText: "enregistrement" });
  await expect(page.getByRole("alert")).toHaveCount(1);
  await shot("erreur");
  await page.keyboard.type(" Deuxième.");
  await refuse();
  await erreur.getByRole("button", { name: "Réessayer" }).click({ timeout: 5_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  const enregistre = await engine<{ content: string }>("get_synopsis", { projectId });
  expect(enregistre.content).toContain("Premier. Deuxième.");
});

test("relations, manuscrit vide et trame : chaque bouton une seule fois, à sa place", async () => {
  await openProject();
  for (const firstName of ["Hélène", "Marc"]) {
    await openFeature("Personnages", "Créer un personnage");
    const continuer = view().getByRole("button", { name: "Continuer" });
    if (await continuer.isVisible()) await continuer.click();
    await view().getByRole("textbox", { name: "Prénom", exact: true }).fill(firstName);
    await view().getByRole("button", { name: "Créer le personnage" }).click();
    await page.waitForTimeout(500);
  }
  await openFeature("Personnages", /Relations/);
  await expect(view().getByText("Aucune relation pour l'instant")).toBeVisible();
  await shot("relations");
  await expect.soft(view().getByRole("button", { name: "Nouvelle relation" })).toHaveCount(1, { timeout: 2_000 });
  // Personnage choisi : son panneau ne répète pas le bouton du haut, qui part déjà de ce personnage.
  await view().getByText("Hélène", { exact: true }).first().click();
  await expect(view().getByRole("button", { name: "Ouvrir la fiche" })).toBeVisible();
  await shot("relations-panneau");
  await expect.soft(view().getByRole("button", { name: "Nouvelle relation" })).toHaveCount(1, { timeout: 2_000 });
  await view().getByRole("button", { name: "Nouvelle relation" }).first().click();
  await expect.soft(page.getByRole("dialog")).toContainText("Hélène");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await openFeature("Manuscrit", /Manuscrit/);
  const vide = (await view().getByText("Le manuscrit est vide pour l'instant.").boundingBox())!;
  await shot("manuscrit");
  for (const name of ["Ouvrir le plan", "Importer un manuscrit"]) {
    const box = (await view().getByRole("button", { name }).boundingBox())!;
    expect.soft(box.y + box.height, `${name} : au-dessus du cadre`).toBeLessThan(vide.y);
    expect.soft(box.x, `${name} : à droite`).toBeGreaterThan(vide.x);
  }

  await openFeature("Trame", "Plateau des trames");
  const principal = await background(view().getByRole("button", { name: "Événement", exact: true }).first());
  const trame = view().getByRole("button", { name: "Trame", exact: true }).first();
  await shot("trame");
  expect.soft(await background(trame), "« Trame » n'est pas un second bouton principal").not.toBe(principal);
});

test("suivi de rédaction : tableau entier à 1 280 px, replis nommés", async () => {
  await openProject();
  const chapitre = await engine<{ id: string }>("create_structure_node", {
    projectId,
    input: { parentId: null, level: 0, title: "Une première partie au titre assez long" },
  });
  const second = await engine<{ id: string }>("create_structure_node", { projectId, input: { parentId: chapitre.id, level: 1, title: "Un chapitre" } });
  const troisieme = await engine<{ id: string }>("create_structure_node", { projectId, input: { parentId: second.id, level: 2, title: "Une scène" } });
  // Ligne la plus chargée : objectif, avancement, état le plus long, narration.
  const champs = { wordGoal: 125000, writingStatus: "revision", narrativePerson: "third", narrativeTense: "present" };
  for (const nodeId of [chapitre.id, second.id, troisieme.id]) await engine("set_structure_node_novel", { projectId, nodeId, fields: champs });
  await openProject();
  await openFeature("Manuscrit", /Suivi/);
  const table = view().getByRole("table");
  await expect(table).toBeVisible();
  await table.scrollIntoViewIfNeeded();
  await shot("suivi");
  const hidden = await table.evaluate((element) => element.parentElement!.scrollWidth - element.parentElement!.clientWidth);
  expect.soft(hidden, "largeur cachée du tableau").toBeLessThanOrEqual(0);
  await expect.soft(table.getByRole("button", { name: /^Replier/ }).first()).toBeVisible({ timeout: 2_000 });
});

test("paramètres des modules : un seul titre par page", async () => {
  await openProject();
  for (const section of ["Objets", "Factions", "Copies de sécurité"]) {
    await openFeature("Paramètres du projet", section);
    await expect(view().getByRole("heading", { level: 1 })).toHaveText(section);
    await expect.soft(view().getByText(new RegExp(`^${section}`)), section).toHaveCount(1, { timeout: 2_000 });
    await shot(`parametres-${section}`);
  }
});

test("dossier de notes : la confirmation annonce la corbeille, d'où il revient", async () => {
  await openProject();
  await engine("create_note_folder", { projectId, parentId: null, name: "Recherches" });
  await openProject();
  await openFeature("Notes", "Liste des notes");
  await features().getByText("Recherches").hover();
  await features().getByRole("button", { name: "Actions du dossier" }).click();
  await page.getByRole("menuitem", { name: "Supprimer le dossier" }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("Recherches");
  await shot("dossier");
  await expect.soft(question).toContainText(/corbeille.*30 jours/, { timeout: 2_000 });
  await question.getByRole("button", { name: "Supprimer le dossier" }).click();
  await expect(question).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect.poll(async () => (await engine<{ name: string }[]>("list_note_folders", { projectId })).map((folder) => folder.name)).toContain("Recherches");
});
