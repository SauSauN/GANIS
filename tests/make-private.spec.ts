/**
 * « Rendre privé » donne une nouvelle clé au projet : ses anciennes copies de
 * sécurité ne se restaurent plus. GANIS prévient et en refait une aussitôt.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const USER = { username: "prive_e2e", password: "plume-reservee-1" };
const NAME = "Récit partagé";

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

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
});

test.afterAll(async () => {
  await app?.close();
});

test("rendre privé : avertissement, puis une copie qui se restaure", async () => {
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  // Sans compte connecté : le projet est public.
  const { id } = await engine<{ id: string }>("create_project", { input: { name: NAME, description: "", projectType: "novel" } });
  const write = (content: string) => engine("update_synopsis", { projectId: id, input: { content, genres: [], subgenres: [], tone: [] } });
  const copies = () => engine<{ fileName: string }[]>("list_project_backups", { projectId: id });
  await write("Le texte à garder");
  await engine("create_project_backup", { projectId: id });
  const [old] = await copies();

  await engine("setup_first_account", { input: USER });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" }).first()).toBeVisible({ timeout: FIRST_DISPLAY });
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
  await page.getByRole("button", { name: "Fermer le guide" }).click();

  await page.evaluate((projectId) => {
    window.location.hash = `/workspace/${projectId}`;
  }, id);
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ }).click();
  await modules.getByRole("button", { name: "Paramètres du projet", exact: true }).click();
  await page.getByRole("button", { name: "Statut et organisation" }).first().click();
  await clickInView(page.getByRole("button", { name: "Rendre privé" }));

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Ses copies de sécurité actuelles ne pourront plus être restaurées");
  await dialog.getByRole("textbox").fill(NAME);
  if (process.env.GANIS_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.GANIS_E2E_SHOTS, "rendre-prive.png") });
  await dialog.getByRole("button", { name: "Rendre privé" }).click();
  await expect(page.getByText(`« ${NAME} » est maintenant privé.`)).toBeVisible();

  const after = await copies();
  expect(after).toHaveLength(2);
  expect(after[1].fileName).toBe(old.fileName);
  await expect(engine("restore_project_backup", { projectId: id, fileName: old.fileName })).rejects.toThrow();

  await write("Un texte abîmé ensuite");
  await engine("restore_project_backup", { projectId: id, fileName: after[0].fileName });
  expect((await engine<{ content: string }>("get_synopsis", { projectId: id })).content).toBe("Le texte à garder");
});
