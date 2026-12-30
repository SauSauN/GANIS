/**
 * Tenue sur un très gros projet : ouvre le roman géant et chronomètre les
 * écrans principaux (temps jusqu'à l'affichage du contenu attendu).
 *
 * Manuel, ignoré sans `GANIS_XL_DIR` :
 *
 *   GANIS_DATA_DIR=<dossier>/data npm run seed:roman-geant
 *   GANIS_XL_DIR=<dossier> npx playwright test tests/large.spec.ts
 *
 * Captures d'écran dans `<dossier>/captures`. Avec `GANIS_XL_PROFILE=1`,
 * profil du processeur de chaque écran de plus de 2 s : les fonctions qui
 * ont pris le plus de temps.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { launchGanis, type GanisApp } from "./ganis-app";

const DIR = process.env.GANIS_XL_DIR;
const PROFILE = !!process.env.GANIS_XL_PROFILE;
const PROJECT = "Les Plaques de verre (grand format)";

test.skip(!DIR, "GANIS_XL_DIR absent : essai manuel sur le roman géant");
test.describe.configure({ mode: "serial" });
test.setTimeout(30 * 60_000);

let app: GanisApp;
let page: Page;
const timings: Array<[string, number]> = [];
/** Un écran qui fige GANIS est mesuré jusqu'au bout (5 min au plus), pas abandonné. */
const LONG = 300_000;
const errors: string[] = [];

const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });

async function closeHelp() {
  for (const name of ["Fermer le guide", "Fermer le tutoriel"]) {
    const button = page.getByRole("button", { name });
    if (await button.isVisible().catch(() => false)) await button.click();
  }
}

/** Attend que la page ait fini son travail en cours (un tour de rendu libre). */
const idle = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))));

let cdp: CDPSession | null = null;

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}

/** Fonctions qui ont pris le plus de temps propre dans un profil du processeur. */
function topFunctions(profile: { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] }, count = 12): string[] {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map<string, number>();
  profile.samples.forEach((id, i) => {
    const frame = byId.get(id)?.callFrame;
    if (!frame) return;
    const file = frame.url.split("/").pop()?.split("?")[0] ?? "";
    const key = `${frame.functionName || "(anonyme)"}  ${file}:${frame.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  return [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key, us]) => `${(us / 1000).toFixed(0).padStart(8)} ms  ${key}`);
}

async function measure(label: string, action: () => Promise<void>, marker?: string) {
  if (PROFILE && cdp) await cdp.send("Profiler.start");
  const start = Date.now();
  await action();
  // Attente dans la page, sans les sélecteurs de Playwright : sur un très
  // gros écran, leur calcul des noms accessibles coûte plus que GANIS lui-même.
  if (marker) {
    await page.waitForFunction(
      (text) =>
        [...document.querySelectorAll<HTMLElement>("[role=tabpanel]")].some((panel) => panel.offsetParent !== null && (panel.textContent ?? "").includes(text)),
      marker,
      { timeout: LONG, polling: 100 },
    );
  }
  await idle();
  const ms = Date.now() - start;
  timings.push([label, ms]);
  console.log(`${label.padEnd(36)} ${(ms / 1000).toFixed(1).padStart(7)} s`);
  if (PROFILE && cdp) {
    const { profile } = await cdp.send("Profiler.stop");
    if (ms > 2000)
      console.log(
        topFunctions(profile as never)
          .map((line) => `      ${line}`)
          .join("\n"),
      );
  }
  await page.screenshot({
    timeout: LONG,
    path: path.join(DIR!, "captures", `${String(timings.length).padStart(2, "0")}-${label.replace(/[^\p{L}\d]+/gu, "-")}.png`),
  });
  const crash = page.getByText(/Une erreur (est survenue|d'affichage)/);
  if (await crash.count()) errors.push(label);
}

/** Ouvre un module (hors mesure) et ferme son tutoriel du premier passage. */
async function openModule(module: string) {
  const button = modules().getByRole("button", { name: module, exact: true });
  if ((await button.getAttribute("aria-pressed")) !== "true" || !(await features().isVisible())) {
    await button.click({ timeout: LONG });
    await page
      .getByRole("button", { name: "Fermer le tutoriel" })
      .click({ timeout: 2_000 })
      .catch(() => {});
  }
  await closeHelp();
}

/** Clic sur une fonctionnalité du panneau, dans la page (voir `measure`). */
async function openFeature(feature: string) {
  const found = await page.evaluate((name) => {
    const panel = document.querySelector('aside[aria-label="Fonctionnalités du module"]');
    const button = [...(panel?.querySelectorAll("button") ?? [])].find((b) => (b.textContent ?? "").trim() === name);
    button?.click();
    return !!button;
  }, feature);
  if (!found) throw new Error(`Fonctionnalité « ${feature} » introuvable`);
}

test.beforeAll(async () => {
  mkdirSync(path.join(DIR!, "captures"), { recursive: true });
  app = await launchGanis(DIR);
  page = app.page;
  if (PROFILE) {
    cdp = await page.context().newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
  }
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console : ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => errors.push(`page : ${e.message.slice(0, 200)}`));
});

test.afterAll(async () => {
  console.log("\nTemps total :", (timings.reduce((s, [, ms]) => s + ms, 0) / 1000).toFixed(1), "s");
  if (errors.length) console.log("Erreurs :\n  " + errors.join("\n  "));
  await app?.close();
});

test("roman géant : ouverture et écrans principaux", async () => {
  await page.getByRole("button", { name: "Commencer" }).click();
  const warning = page.getByRole("dialog", { name: "Espace public" });
  if (await warning.isVisible().catch(() => false)) await warning.getByRole("button", { name: "Continuer sans compte" }).click();
  await page.waitForURL(/#\/dashboard/);
  await page.waitForTimeout(1500);
  await closeHelp();
  await page.screenshot({ path: path.join(DIR!, "captures", "00-tableau-de-bord.png") });

  // Projet resté dans la corbeille (fenêtre fermée en plein essai…) : on le restaure.
  const restore = page.getByRole("button", { name: `Actions pour « ${PROJECT} »` });
  if (!(await page.getByRole("button", { name: PROJECT, exact: true }).count())) {
    await page
      .getByRole("button", { name: /Corbeille/ })
      .first()
      .click();
    if (await restore.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await restore.click();
      await page.getByRole("menuitem", { name: "Restaurer" }).click();
      console.log("Projet restauré depuis la corbeille.");
    }
    await page
      .getByRole("button", { name: /Projets actifs/ })
      .first()
      .click();
  }

  await measure("Ouverture du projet", async () => {
    await page.getByRole("textbox", { name: "Rechercher un projet" }).fill(PROJECT);
    await page.getByRole("button", { name: PROJECT, exact: true }).first().click();
    await page.waitForURL(/#\/workspace\//);
  });
  // Tutoriel du premier passage : il s'ouvre un peu après le projet.
  await page
    .getByRole("button", { name: "Fermer le tutoriel" })
    .click({ timeout: 10_000 })
    .catch(() => {});
  await closeHelp();

  const screens: Array<[string, string, string?]> = [
    ["Détails", "Accueil du projet", "grand format"],
    ["Personnages", "Liste des personnages", "Arnaudet"],
    ["Personnages", "Relations entre personnages"],
    ["Personnages", "Arcs de personnage"],
    ["Lieux", "Liste des lieux", "Massif de Sorgue"],
    ["Objets", "Liste des objets", "Plaque n° 4417"],
    ["Découpage", "Plan du récit", "Prologue"],
    ["Manuscrit", "Continuité"],
    ["Manuscrit", "Manuscrit"],
    ["Manuscrit", "Suivi de rédaction"],
    ["Trame", "Plateau des trames", "Le grand récit"],
    ["Trame", "Frise chronologique"],
    ["Trame", "Lecture de la trame"],
    ["Trame", "Cohérence"],
    ["Notes", "Liste des notes", "Note de travail 1"],
    ["Notes", "Mur de post-it"],
    ["Notes", "Planches d'inspiration", "Neiges et crêtes (1)"],
    ["Détails", "Galerie", "Le pic en janvier"],
    ["Détails", "Glossaire", "Plaque de verre"],
  ];
  // `GANIS_XL_SCREENS=Plan,Notes` : seulement les écrans dont le nom contient l'un de ces mots.
  const only = process.env.GANIS_XL_SCREENS?.split(",").filter(Boolean) ?? [];

  // Ouverture du module Notes : son arbre de dossiers et de notes, dans le panneau.
  const notesLabel = "Notes : ouverture du module";
  if (!only.length || only.some((word) => notesLabel.includes(word))) {
    await openModule("Détails");
    await measure(notesLabel, async () => {
      await page.evaluate(() => {
        const bar = document.querySelector('aside[aria-label="Modules du projet"]');
        [...(bar?.querySelectorAll("button") ?? [])].find((b) => (b.textContent ?? "").trim() === "Notes")?.click();
      });
      await page.waitForFunction(
        () => (document.querySelector('[role=tree][aria-labelledby="sidebar-notes"]')?.textContent ?? "").includes("Note de travail"),
        null,
        {
          timeout: LONG,
          polling: 100,
        },
      );
    });
    await page
      .getByRole("button", { name: "Fermer le tutoriel" })
      .click({ timeout: 2_000 })
      .catch(() => {});
    await closeHelp();
  }

  for (const [module, feature, marker] of screens) {
    const label = `${module} › ${feature}`;
    if (only.length && !only.some((word) => label.includes(word))) continue;
    try {
      await openModule(module);
      await measure(label, () => openFeature(feature), marker);
      await closeHelp();
    } catch (error) {
      // Un écran en échec ne bloque pas les suivants : il est noté et capturé.
      errors.push(`${label} : ${String(error).split("\n")[0]}`);
      await page.screenshot({ path: path.join(DIR!, "captures", `echec-${label.replace(/[^\p{L}\d]+/gu, "-")}.png`) });
      await page.keyboard.press("Escape");
    }
  }

  // Plan virtualisé : en bas du plan et de l'arborescence, les dernières lignes sont bien là.
  if (!only.length || only.some((word) => "Découpage › Plan du récit".includes(word))) {
    await openModule("Découpage");
    await openFeature("Plan du récit");
    await measure("Plan du récit : défiler jusqu'en bas", async () => {
      await page.evaluate(() => {
        const tree = document.querySelector("[role=tabpanel]:not([hidden]) [role=tree]");
        const scroller = tree?.closest(".screen-scroll");
        scroller?.scrollTo({ top: scroller.scrollHeight });
        const side = document.querySelector('aside[aria-label="Fonctionnalités du module"] ul[role=tree]');
        side?.scrollTo({ top: side.scrollHeight });
      });
      await page.waitForFunction(
        () => {
          const last = (selector: string) => [...document.querySelectorAll(selector)].some((row) => /Chapitre 10\d\d/.test(row.textContent ?? ""));
          return last("[role=tabpanel]:not([hidden]) [role=treeitem]") && last("aside ul[role=tree] [role=treeitem]");
        },
        null,
        { timeout: 30_000, polling: 100 },
      );
    });
  }

  await measure("Recherche globale « arnaudet »", async () => {
    await page.getByRole("button", { name: "Rechercher dans le projet" }).click({ timeout: LONG });
    await features()
      .getByRole("searchbox", { name: /Rechercher dans le projet/ })
      .fill("arnaudet");
    await page.waitForFunction(() => (document.querySelector('aside[aria-label="Fonctionnalités du module"]')?.textContent ?? "").includes("Arnaudet"), null, {
      timeout: LONG,
      polling: 100,
    });
  });

  expect(errors.filter((e) => !e.startsWith("console"))).toEqual([]);
});
