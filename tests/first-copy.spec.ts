/**
 * Première copie d'un projet tout neuf, jamais ouvert à l'écran : dupliquer
 * et faire une copie de sécurité réussissent du premier coup.
 */
import { expect, test, type Page } from "@playwright/test";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;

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

const create = async (name: string) => (await engine<{ id: string }>("create_project", { input: { name, description: "", projectType: "novel" } })).id;

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await page.getByRole("button", { name: "Commencer" }).click({ timeout: FIRST_DISPLAY });
  await page.getByRole("dialog", { name: "Espace public" }).getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.getByRole("button", { name: "Fermer le guide" }).click();
});

test.afterAll(async () => {
  await app?.close();
});

test("dupliquer un projet neuf depuis le tableau de bord", async () => {
  await create("Neuf");
  // Passer par une autre page fait relire la liste des projets.
  for (const hash of ["/settings", "/dashboard"]) await page.evaluate((next) => void (window.location.hash = next), hash);
  await clickInView(page.getByRole("button", { name: "Plus d'actions" }).first());
  await page.getByRole("menuitem", { name: /Dupliquer/ }).click();
  await expect.poll(async () => (await engine<{ name: string }[]>("list_projects")).length).toBe(2);
  await expect(page.getByText(/Impossible de dupliquer/)).toHaveCount(0);
});

test("copie de sécurité d'un projet neuf", async () => {
  const projectId = await create("À l'abri");
  await engine("create_project_backup", { projectId });
  expect(await engine<unknown[]>("list_project_backups", { projectId })).toHaveLength(1);
});
