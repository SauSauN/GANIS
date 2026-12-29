/**
 * Suppressions protégées, sans compte (espace public) :
 * - une planche d'inspiration va dans la corbeille du projet et en revient ;
 * - personnage, lieu, note, post-it et chapitre : la confirmation dit vrai ;
 * - un projet public, partagé avec les autres personnes de l'ordinateur,
 *   demande de retaper son nom, à l'écran comme dans le moteur.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const NAME = "Roman commun";
const ITEMS = JSON.stringify({ items: [{ id: "c1", kind: "note", x: 40, y: 40, w: 200, z: 1, rot: 0, text: "Cloches fêlées" }] });

let app: GanisApp;
let page: Page;
let id = "";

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

const goTo = (hash: string) =>
  page.evaluate((next) => {
    window.location.hash = next;
  }, hash);
const boards = () => engine<{ id: string; data: string }[]>("list_boards", { projectId: id });
const projects = async () => (await engine<{ name: string }[]>("list_projects")).map((project) => project.name);

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
  id = (await engine<{ id: string }>("create_project", { input: { name: NAME, description: "", projectType: "novel" } })).id;
  const board = await engine<{ id: string }>("create_board", { projectId: id, name: "Ambiances" });
  await engine("save_board_items", { projectId: id, boardId: board.id, data: ITEMS });
});

test.afterAll(async () => {
  await app?.close();
});

test("planche supprimée : « Annuler », puis corbeille, avec son contenu", async () => {
  await goTo(`/workspace/${id}`);
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ }).click();
  await modules.getByRole("button", { name: "Notes", exact: true }).click();
  const features = page.getByRole("complementary", { name: "Fonctionnalités du module" });
  await features.getByRole("button", { name: "Planches d'inspiration" }).first().click();
  const [before] = await boards();

  async function deleteBoard() {
    await clickInView(page.getByRole("main").getByRole("button", { name: /Ambiances/ }));
    await clickInView(page.getByRole("main").getByRole("button", { name: "Supprimer la planche" }));
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("corbeille");
    await dialog.getByRole("button", { name: "Supprimer la planche" }).click();
    await expect(page.getByText("Planche « Ambiances » supprimée.")).toBeVisible();
    expect(await boards()).toEqual([]);
  }

  await deleteBoard();
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(boards).toEqual([before]);

  await features.getByRole("button", { name: "Planches d'inspiration" }).first().click();
  await deleteBoard();
  await modules.getByRole("button", { name: "Détails", exact: true }).click();
  await features.getByRole("button", { name: "Corbeille" }).first().click();
  await expect(page.getByRole("main")).toContainText("Ambiances");
  await shot("planche-corbeille");
  await page
    .getByRole("main")
    .getByRole("button", { name: /Restaurer/ })
    .first()
    .click();
  await expect.poll(boards).toEqual([before]);
});

test("personnage, lieu, note, post-it et chapitre : la confirmation annonce la corbeille, d'où tout revient", async () => {
  const image = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const make = async (command: string, args: Record<string, unknown>) => (await engine<{ id: string }>(command, { projectId: id, ...args })).id;
  const characterId = await make("create_character", { input: { firstName: "Lina", lastName: "", role: "main", status: "alive", fields: {} } });
  await engine("add_character_gallery_image", { projectId: id, characterId, data: image });
  const locationId = await make("create_location", { input: { name: "Brume", type: "city", fields: {} } });
  await engine("add_location_gallery_image", { projectId: id, locationId, data: image, caption: null });
  await make("create_note", { folderId: null, title: "Carnet" });
  const stickyId = await make("create_sticky_note", { color: "yellow", x: 40, y: 40 });
  await engine("update_sticky_note", { projectId: id, stickyId, input: { text: "Penser au phare" } });
  const { levels } = await engine<{ levels: unknown[] }>("get_structure", { projectId: id });
  const top = await make("create_structure_node", { input: { parentId: null, level: 0, title: "Départ" } });
  if (levels.length > 1) await make("create_structure_node", { input: { parentId: top, level: 1, title: "Le quai" } });

  /** Tout ce que la suppression emporte, et doit rendre. */
  const everything = async () => ({
    characters: await engine("list_characters", { projectId: id }),
    portraits: await engine("list_character_gallery", { projectId: id, characterId }).catch(() => null),
    locations: await engine("list_locations", { projectId: id }),
    views: await engine("list_location_gallery", { projectId: id, locationId }).catch(() => null),
    notes: await engine("list_notes", { projectId: id }),
    stickies: await engine("list_sticky_notes", { projectId: id }),
    nodes: (await engine<{ nodes: unknown[] }>("get_structure", { projectId: id })).nodes,
  });

  await goTo("/settings");
  await goTo("/dashboard");
  await goTo(`/workspace/${id}`);
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  const features = page.getByRole("complementary", { name: "Fonctionnalités du module" });
  const main = page.getByRole("main");
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  const closeHelp = async () => {
    await page.waitForTimeout(300);
    const help = page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ });
    if (await help.isVisible().catch(() => false)) await help.click();
  };

  for (const [module, item, remove, kind] of [
    ["Personnages", /Lina/, "Supprimer", "character"],
    ["Lieux", /Brume/, "Supprimer le lieu", "location"],
    ["Notes", /Carnet/, "Supprimer la note", "note"],
    ["Notes", /Mur de post-it/, "Supprimer le post-it", "sticky"],
    ["Découpage", /Départ/, "Supprimer", "structureNode"],
  ] as const) {
    await test.step(kind, async () => {
      const before = await everything();
      expect([before.portraits, before.views]).toEqual([[expect.anything()], [expect.anything()]]);
      await modules.getByRole("button", { name: module, exact: true }).click();
      await closeHelp();
      await clickInView(
        features
          .getByRole("button", { name: item })
          .or(features.getByRole("treeitem", { name: item }))
          .first(),
      );
      await closeHelp();
      await clickInView(main.getByRole("button", { name: remove, exact: true }).first());
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("corbeille");
      await expect(dialog).toContainText("30 jours");
      await expect(dialog).not.toContainText("définitiv");
      await shot(`supprimer-${kind}`);
      await dialog.getByRole("button", { name: /^Supprimer/ }).click();
      await expect(dialog).toBeHidden();

      const trash = await engine<{ id: string; kind: string }[]>("list_trash", { projectId: id });
      expect(trash.map((entry) => entry.kind)).toEqual([kind]);
      expect(await everything()).not.toEqual(before);
      await engine("restore_trash", { projectId: id, trashId: trash[0].id });
      expect(await everything()).toEqual(before);
    });
  }
});

test("projet public : refusé sans son nom, à l'écran et dans le moteur", async () => {
  // Une demande sans le nom, ou avec un autre, ne supprime rien.
  for (const confirmName of [undefined, "Autre roman"]) {
    await expect(engine("delete_project", { projectId: id, confirmName })).rejects.toThrow();
    expect(await projects()).toEqual([NAME]);
  }

  // Passer par une autre page fait relire la liste des projets.
  await goTo("/settings");
  await goTo("/dashboard");
  await clickInView(page.getByRole("button", { name: "Plus d'actions" }).first());
  await page.getByRole("menuitem", { name: "Supprimer le projet" }).click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Mettre à la corbeille" });
  await expect(dialog).toContainText("toutes les personnes qui utilisent GANIS sur cet ordinateur");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill(NAME);
  await shot("projet-public-supprimer");
  await confirm.click();
  await expect(page.getByText(`« ${NAME} » est dans la corbeille.`)).toBeVisible();
  expect(await projects()).toEqual([]);

  // « Annuler » le ramène.
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(projects).toEqual([NAME]);
});
