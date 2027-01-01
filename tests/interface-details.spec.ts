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

test("tableau de bord : quatre grands filtres, recherche sans tenir compte des accents", async () => {
  const filtre = page.getByRole("button", { name: /Projets actifs 2/ });
  await expect(filtre).toHaveAttribute("aria-pressed", "true");
  await shot("tableau-de-bord");
  // Quatre grands boutons, de même taille, sur toute la largeur de la recherche.
  const groupe = page.getByRole("group", { name: "Projets à afficher" });
  const barre = (await page.getByRole("textbox", { name: "Rechercher un projet" }).boundingBox())!;
  const cadre = (await groupe.boundingBox())!;
  expect.soft(Math.abs(cadre.width - barre.width), "écart de largeur avec la recherche").toBeLessThan(4);
  const tailles = await groupe.getByRole("button").evaluateAll((all) => all.map((one) => [Math.round(one.clientWidth / 4), one.clientHeight].join("x")));
  expect.soft(new Set(tailles).size, tailles.join(" ")).toBe(1);
  expect.soft((await filtre.boundingBox())!.height, "hauteur d'un filtre").toBeGreaterThan(70);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await shot("tableau-de-bord-sombre");
  await page.evaluate(() => document.documentElement.classList.remove("dark"));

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

test("corbeille des projets : ⓘ à côté du nombre, on sélectionne avant de supprimer", async () => {
  const input = { name: "À jeter", description: "", projectType: "novel" };
  const { id } = await engine<{ id: string }>("create_project", { input });
  await engine("delete_project", { projectId: id, confirmName: "À jeter" });
  const autre = await engine<{ id: string }>("create_project", { input: { ...input, name: "Brouillon" } });
  await engine("delete_project", { projectId: autre.id, confirmName: "Brouillon" });
  await go("/settings");
  await go("/dashboard");
  await page.getByRole("button", { name: /^Corbeille 2/ }).click();
  await expect(page.getByText("À jeter")).toBeVisible();
  await shot("corbeille");
  await expect.soft(page.getByText(/Suppression définitive/)).toHaveCount(0);

  const main = page.getByRole("main");
  const titre = (await main.getByRole("heading", { name: "Corbeille (2)" }).boundingBox())!;
  const info = (await main.locator("section").getByRole("button", { name: "Plus d'informations" }).boundingBox())!;
  expect.soft(info.x - (titre.x + titre.width), "écart entre le nombre et le ⓘ").toBeLessThan(16);
  expect.soft(Math.abs(info.y + info.height / 2 - (titre.y + titre.height / 2)), "même ligne").toBeLessThan(4);

  // Plus de « Vider la corbeille » : rien à supprimer tant que rien n'est coché.
  const supprimer = main.getByRole("button", { name: "Supprimer définitivement" });
  await expect.soft(main.getByRole("button", { name: "Vider la corbeille" })).toHaveCount(0);
  await expect.soft(supprimer).toHaveCount(0);

  await expect.soft(main.getByText("Tout sélectionner")).toHaveCount(0);

  // Cocher un projet montre les actions entre le titre et la liste, sans faire bouger la liste.
  const nom = page.getByText("À jeter");
  const avant = (await nom.boundingBox())!.y;
  await main.getByRole("checkbox", { name: "Sélectionner « À jeter »" }).click();
  await expect(supprimer).toBeVisible();
  const barre = (await main.getByRole("group", { name: "Sélection" }).boundingBox())!;
  expect.soft(barre.y, "sous le titre").toBeGreaterThanOrEqual(titre.y + titre.height);
  expect.soft(barre.y + barre.height, "au-dessus de la liste").toBeLessThan(avant);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await shot("corbeille-sombre");
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.setViewportSize({ width: 640, height: 800 });
  await shot("corbeille-etroite");
  await page.setViewportSize({ width: 1280, height: 800 });
  await shot("corbeille-selection");
  expect.soft((await nom.boundingBox())!.y).toBe(avant);

  // « Tout sélectionner » est écrit en clair ; grisé quand tout est coché.
  const tout = main.getByRole("button", { name: "Tout sélectionner" });
  await tout.click();
  await expect(main.getByText("2 éléments sélectionnés")).toBeVisible();
  await expect.soft(main.getByRole("checkbox", { name: "Sélectionner « Brouillon »" })).toBeChecked();
  await expect.soft(tout).toBeDisabled();
  await shot("corbeille-tout");
  await main.getByRole("button", { name: "Désélectionner" }).click();
  await expect(supprimer).toHaveCount(0);
  await main.getByRole("checkbox", { name: "Sélectionner « À jeter »" }).click();
  await supprimer.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();
  await main.getByRole("checkbox", { name: "Sélectionner « À jeter »" }).click();
  await expect(supprimer).toHaveCount(0);

  // Restaurer et supprimer sont rangés dans le menu « ⋯ » de la ligne.
  await expect.soft(main.getByRole("button", { name: /Restaurer|Supprimer/ })).toHaveCount(0);
  const actions = page.getByRole("button", { name: "Actions pour « À jeter »" });
  await actions.click();
  await shot("corbeille-menu");
  await page.getByRole("menuitem", { name: "Restaurer" }).click();
  await expect(page.getByRole("button", { name: /^Projets actifs 3/ })).toBeVisible();

  await engine("delete_project", { projectId: id, confirmName: "À jeter" });
  await go("/settings");
  await go("/dashboard");
  await page.getByRole("button", { name: /^Corbeille 2/ }).click();
  await actions.click();
  await page.getByRole("menuitem", { name: "Supprimer définitivement" }).click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("textbox").fill("À jeter");
  await question.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(page.getByRole("button", { name: /^Corbeille 1/ })).toBeVisible();
  await page.getByRole("button", { name: /^Projets actifs 2/ }).click();
});

test("synopsis : éditeur nommé ; échecs répétés, un seul message, « Réessayer » enregistre le dernier texte", async () => {
  await openProject();
  await openFeature("Détails", "Synopsis du projet");
  await expect.soft(view().getByRole("textbox", { name: "Contenu" })).toBeVisible({ timeout: 3_000 });
  await expect.soft(view().getByText("Résumé, genres, ton et informations générales")).toHaveCount(0);
  await shot("synopsis");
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
  await openFeature("Notes", "Créer une note");
  await expect(view().getByText("Nouvelle note")).toBeVisible();
  await expect.soft(view().getByText("Idées, références et documentation libre.")).toHaveCount(0);
  await shot("note-creation");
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

test("liste des notes : « Tout sélectionner » en clair, la barre tient dans l'en-tête sur une page étroite", async () => {
  for (const title of ["Première", "Seconde"]) await engine("create_note", { projectId, folderId: null, title });
  await openProject();
  await openFeature("Notes", /Liste des notes/);
  await page.setViewportSize({ width: 1024, height: 800 });
  const premiere = view().getByRole("checkbox", { name: "Sélectionner « Première »" });
  const avant = (await premiere.boundingBox())!.y;
  await premiere.click();
  const barre = view().getByRole("group", { name: "Sélection multiple" });
  await expect(barre.getByText("1 élément sélectionné")).toBeVisible();
  await shot("notes-selection");
  const cadre = (await barre.boundingBox())!;
  const fiche = (await view().boundingBox())!;
  expect.soft(cadre.x, "rien de coupé à gauche").toBeGreaterThanOrEqual(fiche.x);
  expect.soft((await premiere.boundingBox())!.y, "la liste ne bouge pas").toBe(avant);

  await barre.getByRole("button", { name: "Tout sélectionner" }).click();
  await expect.soft(view().getByRole("checkbox", { name: "Sélectionner « Seconde »" })).toBeChecked();
  // Page étroite : la croix seule, mais toujours nommée.
  await barre.getByRole("button", { name: "Désélectionner" }).click();
  await expect(barre).toHaveCount(0);
  await expect(view().getByRole("button", { name: "Nouvelle note" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
});
