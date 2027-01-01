/**
 * Plateau des trames sur un grand projet (1 000 événements, 500 liens) : il
 * reste fluide quel que soit le nombre de trames, parce que seul ce qui est
 * près de l'écran est dessiné.
 */
import { expect, test, type Page } from "@playwright/test";
import { clickInView, launchGanis, type GanisApp } from "./ganis-app";

const FIRST_DISPLAY = 60_000;
const EVENTS = 1000;

/** Trame de test : les événements avancent en diagonale d'une trame à l'autre. */
function plot(laneCount: number) {
  return JSON.stringify({
    version: 1,
    lanes: Array.from({ length: laneCount }, (_, i) => ({ id: `l${i}`, name: `Trame ${i}.`, color: i % 2 ? "#4a90d9" : "#dc2626", main: i === 0 })),
    events: Array.from({ length: EVENTS }, (_, i) => ({
      id: `e${i}`,
      laneId: `l${i % laneCount}`,
      row: Math.floor(i / 3),
      title: `Événement ${i}.`,
      note: "",
      status: "idea",
      pivot: false,
      characterIds: [],
      povId: null,
      locationId: null,
      nodeId: null,
      noteIds: [],
    })),
    links: Array.from({ length: EVENTS / 2 }, (_, i) => ({
      id: `k${i}`,
      from: `e${i * 2}`,
      to: `e${Math.min(EVENTS - 1, i * 2 + 7)}`,
      kind: "cause",
      label: `lien ${i}`,
    })),
    rowLabels: {},
    acts: { 0: "I" },
    tension: {},
  });
}

let app: GanisApp;
let page: Page;

async function closeHelp() {
  await page.waitForTimeout(300);
  const help = page.getByRole("button", { name: /^Fermer le (guide|tutoriel)$/ });
  if (await help.isVisible().catch(() => false)) await help.click();
}

async function openBoard(laneCount: number) {
  await page.evaluate(() => (window.location.hash = "/dashboard"));
  await expect(page.getByRole("textbox", { name: "Rechercher un projet" })).toBeVisible();
  await page.evaluate(async (data) => {
    const invoke = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<{ id: string }> } }).__TAURI_INTERNALS__.invoke;
    const { id } = await invoke("create_project", { input: { name: "Grand roman", description: "", projectType: "novel" } });
    await invoke("update_plot", { projectId: id, data });
    window.location.hash = `/workspace/${id}`;
  }, plot(laneCount));
  const modules = page.getByRole("complementary", { name: "Modules du projet" });
  await expect(modules).toBeVisible({ timeout: FIRST_DISPLAY });
  await closeHelp();
  await modules.getByRole("button", { name: "Trame", exact: true }).click();
  await closeHelp();
  await clickInView(page.getByRole("complementary", { name: "Fonctionnalités du module" }).getByRole("button", { name: "Plateau des trames" }));
  await closeHelp();
  await expect(page.locator('[data-event="e0"]')).toBeVisible();
}

/** Durée (ms) d'un clic sur une trame de la liste, d'un clic sur un événement, et des images pendant un défilement. */
const measure = () =>
  page.evaluate(async () => {
    const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
    const scroller = document.querySelector<HTMLElement>("main .overscroll-contain")!;
    // Clic sur une trame : temps jusqu'à l'affichage, et la plus longue image du défilement qui suit.
    const laneButtons = [...document.querySelectorAll<HTMLElement>('section[aria-labelledby="sidebar-plot"] li button')];
    const laneClicks: number[] = [];
    let laneSlowFrame = 0;
    for (const button of [laneButtons.at(-1)!, laneButtons[0], laneButtons.at(-2)!, laneButtons[1], laneButtons.at(-1)!]) {
      const start = performance.now();
      button.click();
      await frame();
      let previous = await frame();
      laneClicks.push(performance.now() - start);
      while (previous - start < 900) {
        const now = await frame();
        laneSlowFrame = Math.max(laneSlowFrame, now - previous);
        previous = now;
      }
    }
    laneClicks.sort((a, b) => a - b);
    const cards = [...document.querySelectorAll<HTMLElement>("[data-event]")].slice(0, 6);
    const clicks: number[] = [];
    for (const card of cards) {
      const start = performance.now();
      card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await frame();
      await frame();
      clicks.push(performance.now() - start);
    }
    await new Promise((r) => setTimeout(r, 600));
    const frames: number[] = [];
    let last = await frame();
    for (let i = 0; i < 90; i++) {
      scroller.scrollTop += 90;
      scroller.scrollLeft += 30;
      const now = await frame();
      frames.push(now - last);
      last = now;
    }
    frames.sort((a, b) => a - b);
    clicks.sort((a, b) => a - b);
    return {
      lane: Math.round(laneClicks[2]),
      laneSlowFrame: Math.round(laneSlowFrame),
      click: Math.round(clicks[3]),
      frame: Math.round(frames[45]),
      slowFrame: Math.round(frames[85]),
      cards: document.querySelectorAll("[data-event]").length,
      nodes: document.querySelectorAll("main *").length,
    };
  });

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

for (const laneCount of [5, 15, 50]) {
  test(`${laneCount} trames : seul ce qui est près de l'écran est dessiné`, async () => {
    await openBoard(laneCount);
    const result = await measure();
    console.log(`${laneCount} trames`, JSON.stringify(result));
    expect(result.cards).toBeLessThan(200);
  });
}
