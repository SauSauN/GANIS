/**
 * Rien de ce qui est saisi ne se perd : la trame, les arcs, les post-it et
 * les fiches s'enregistrent seuls, un instant après le geste. Ces parcours
 * vérifient les deux moments où une saisie pouvait disparaître :
 *
 * - GANIS est fermé juste après le geste, avant l'enregistrement ;
 * - l'écriture est refusée (disque plein, base occupée…).
 *
 * Le refus est simulé dans la page : la commande n'arrive pas au moteur et
 * renvoie la même erreur que lui. Tout se passe dans un dossier de données
 * temporaire (voir `ganis-app.ts`). Chaque parcours ouvre lui-même son
 * projet : ils ne dépendent pas les uns des autres.
 */
import { expect, test, type Page } from "@playwright/test";
import { launchGanis, type GanisApp } from "./ganis-app";

/** Premier affichage après un lancement : long sur un ordinateur chargé. */
const FIRST_DISPLAY = 60_000;

const USER = { username: "saisies_e2e", password: "plume-gardee-1" };

let app: GanisApp;
let page: Page;
let roman = "";
let serie = "";
let chapitre = "";
let episode = "";
let film = "";
let scene = "";
let lina = "";
let manga = "";
let planche = "";

// ---------------------------------------------------------------------------
// Aides
// ---------------------------------------------------------------------------

/** Appelle une commande du moteur (préparer les données, relire la base). */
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

/**
 * Commandes refusées comme par un disque plein, ou ralenties comme par un
 * disque occupé (ms). Sans argument : tout repasse normalement.
 */
async function disturb({ refused = [], slow = {} }: { refused?: string[]; slow?: Record<string, number> } = {}) {
  await page.evaluate(
    (next) => {
      const w = window as unknown as { disturbed?: typeof next; fetch: typeof fetch };
      if (!w.disturbed) {
        const real = w.fetch.bind(window);
        w.fetch = async (input, init) => {
          const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          const command = decodeURIComponent(url.split("/").pop() ?? "");
          if (!url.includes("ipc")) return real(input, init);
          if (w.disturbed?.refused.includes(command)) {
            const body = JSON.stringify({ code: "DATABASE", key: "database", message: "database or disk is full" });
            return new Response(body, { status: 200, headers: { "Tauri-Response": "error", "content-type": "application/json" } });
          }
          const delay = w.disturbed?.slow[command];
          if (delay) await new Promise((done) => setTimeout(done, delay));
          return real(input, init);
        };
      }
      w.disturbed = next;
    },
    { refused, slow },
  );
}

async function closeHelp() {
  for (const name of ["Fermer le guide", "Fermer le tutoriel"]) {
    const button = page.getByRole("button", { name });
    if (await button.isVisible().catch(() => false)) await button.click();
  }
}

async function login() {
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
}

async function openProject(id: string) {
  const go = (route: string) =>
    page.evaluate((next) => {
      window.location.hash = next;
    }, route);
  // Comme dans GANIS : on change de projet depuis le tableau de bord.
  await go("/dashboard");
  await expect(page.getByRole("button", { name: "Nouveau projet" }).first()).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("open_project", { projectId: id });
  await go(`/workspace/${id}`);
  await expect(modules()).toBeVisible({ timeout: FIRST_DISPLAY });
  await page.waitForTimeout(500);
  await closeHelp();
}

const modules = () => page.getByRole("complementary", { name: "Modules du projet" });
const features = () => page.getByRole("complementary", { name: "Fonctionnalités du module" });
const view = () => page.getByRole("tabpanel").first();
const status = () => page.getByRole("contentinfo").getByRole("status");

async function openFeature(module: string, feature: string | RegExp) {
  const button = modules().getByRole("button", { name: module, exact: true });
  const shown = async () => (await button.getAttribute("aria-pressed")) === "true" && (await features().isVisible());
  for (let attempt = 0; attempt < 3 && !(await shown()); attempt++) {
    await button.click();
    await page.waitForTimeout(300);
    await closeHelp();
  }
  await features().getByRole("button", { name: feature }).first().click();
  await closeHelp();
}

/** Croix de la fenêtre. */
const cross = () => page.getByRole("banner").getByRole("button", { name: "Fermer", exact: true });

/** GANIS s'est fermé : la page ne répond plus. */
async function expectClosed() {
  await expect
    .poll(
      () =>
        page
          .evaluate(() => true)
          .then(
            () => "ouvert",
            () => "fermé",
          ),
      { timeout: 10_000 },
    )
    .toBe("fermé");
}

/** Relance GANIS sur les mêmes données, compte connecté. */
async function relaunch() {
  app = await app.restart();
  page = app.page;
  await expect(page.getByRole("button", { name: "Se connecter" }).first()).toBeVisible({ timeout: FIRST_DISPLAY });
  await login();
}

const plotTitles = async (): Promise<string[]> => {
  const plot = await engine<{ data: string }>("get_plot", { projectId: roman });
  return (plot.data ? (JSON.parse(plot.data).events ?? []) : []).map((event: { title: string }) => event.title);
};

const arcText = async (): Promise<string> => {
  const arcs = await engine<Array<{ characterId: string; data: string }>>("list_character_arcs", { projectId: roman });
  return arcs.find((arc) => arc.characterId === lina)?.data ?? "";
};

const stickyTexts = async (): Promise<string[]> =>
  (await engine<Array<{ text: string }>>("list_sticky_notes", { projectId: roman })).map((sticky) => sticky.text);

const node = async (projectId: string, id: string) =>
  (await engine<{ nodes: Array<Record<string, unknown> & { id: string }> }>("get_structure", { projectId })).nodes.find((item) => item.id === id);

// ---------------------------------------------------------------------------

test.beforeAll(async () => {
  app = await launchGanis();
  page = app.page;
  await expect(page.getByRole("button", { name: "Commencer" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await engine("setup_first_account", { input: USER });
  await page.reload();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible({ timeout: FIRST_DISPLAY });
  await login();
  await page.getByRole("button", { name: "Fermer le guide" }).click();

  const create = async (name: string, projectType: string) =>
    (await engine<{ id: string }>("create_project", { input: { name, description: "", projectType } })).id;
  const createNode = async (projectId: string, parentId: string | null, level: number, title: string) =>
    (await engine<{ id: string }>("create_structure_node", { projectId, input: { parentId, level, title } })).id;

  roman = await create("Roman des saisies", "novel");
  chapitre = await createNode(roman, await createNode(roman, null, 0, "Partie A"), 1, "Chapitre A");
  lina = (
    await engine<{ id: string }>("create_character", {
      projectId: roman,
      input: { firstName: "Lina", lastName: "", role: "", status: "", fields: {} },
    })
  ).id;
  await engine("create_sticky_note", { projectId: roman, color: "yellow", x: 40, y: 40 });

  serie = await create("Série des saisies", "series");
  episode = await createNode(serie, await createNode(serie, null, 0, "Saison A"), 1, "Épisode A");

  film = await create("Film des saisies", "film");
  const sequence = await createNode(film, await createNode(film, null, 0, "Acte A"), 1, "Séquence A");
  scene = await createNode(film, sequence, 2, "Scène A");

  manga = await create("Manga des saisies", "manga");
  const tome = await createNode(manga, null, 0, "Tome A");
  planche = await createNode(manga, await createNode(manga, tome, 1, "Chapitre A"), 2, "Page A");
});

test.afterAll(async () => {
  await app?.close();
});

// ---------------------------------------------------------------------------

test.describe("Fermer GANIS juste après un geste", () => {
  test("trame : l'événement ajouté est gardé", async () => {
    await openProject(roman);
    await openFeature("Trame", "Plateau des trames");
    await view().getByRole("button", { name: "Événement", exact: true }).click();
    await cross().click({ noWaitAfter: true });
    await expectClosed();
    await relaunch();
    expect(await plotTitles()).toHaveLength(1);
  });

  test("arc : le texte tapé est gardé", async () => {
    await openProject(roman);
    await openFeature("Personnages", /Arcs/);
    const area = view().locator("textarea").first();
    await area.click();
    await page.keyboard.type("Lina croit fuir");
    await cross().click({ noWaitAfter: true });
    await expectClosed();
    await relaunch();
    expect(await arcText()).toContain("Lina croit fuir");
  });

  test("post-it : le texte tapé est gardé", async () => {
    await openProject(roman);
    await openFeature("Notes", "Mur de post-it");
    await view().locator("textarea").first().click();
    await page.keyboard.type("Acheter une boussole");
    await cross().click({ noWaitAfter: true });
    await expectClosed();
    await relaunch();
    expect(await stickyTexts()).toEqual(["Acheter une boussole"]);
  });

  test("fiche d'épisode : la logline en cours de frappe est gardée, sans quitter le champ", async () => {
    await openProject(serie);
    await openFeature("Découpage", /Épisode A/);
    await view().getByLabel("Logline").click();
    await page.keyboard.type("Le gardien du phare");
    // Alt+F4 ou la barre des tâches : le champ garde le curseur.
    await page
      .evaluate(() => {
        const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
        void internals.invoke("plugin:window|close", { label: "main" });
      })
      .catch(() => {});
    await expectClosed();
    await relaunch();
    await engine("open_project", { projectId: serie });
    expect((await node(serie, episode))?.logline).toBe("Le gardien du phare");
  });
});

test.describe("Écriture refusée", () => {
  /** La modification est signalée, GANIS ne se ferme pas sans demander. */
  async function expectKeptAndAsked(name: RegExp) {
    await expect(status()).toContainText(/non enregistrée|Échec/);
    await expect(status()).not.toContainText("Enregistré à");
    await cross().click({ noWaitAfter: true });
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText(name);
    await question.getByRole("button", { name: "Annuler" }).click();
    await expect(question).toBeHidden();
  }

  test("trame : signalée, puis enregistrée toute seule", async () => {
    await openProject(roman);
    await openFeature("Trame", "Plateau des trames");
    const before = (await plotTitles()).length;
    await disturb({ refused: ["update_plot"] });
    await view().getByRole("button", { name: "Événement", exact: true }).click();
    await page.waitForTimeout(1_500);
    expect(await plotTitles()).toHaveLength(before);
    await expectKeptAndAsked(/Trame/);

    await disturb();
    await expect.poll(async () => (await plotTitles()).length, { timeout: 12_000 }).toBe(before + 1);
    await expect(status()).toContainText("Enregistré");
  });

  test("arc : signalé, puis enregistré tout seul", async () => {
    await openProject(roman);
    await openFeature("Personnages", /Arcs/);
    await disturb({ refused: ["save_character_arc"] });
    await view().locator("textarea").nth(1).click();
    await page.keyboard.type("Elle comprend");
    await page.waitForTimeout(1_500);
    // Un arc refusé est un échec, avec son détail, pas seulement « non enregistré ».
    await expect(status()).toContainText("Échec de l'enregistrement");
    await expect(page.getByRole("contentinfo").getByRole("button", { name: "Détails" })).toBeVisible();
    await expectKeptAndAsked(/Lina/);

    await disturb();
    await expect.poll(arcText, { timeout: 12_000 }).toContain("Elle comprend");
    await expect(status()).toContainText("Enregistré à");
  });

  test("post-it : le texte reste à l'écran, même en changeant d'onglet, puis s'enregistre", async () => {
    await openProject(roman);
    await openFeature("Notes", "Mur de post-it");
    const area = view().getByLabel("Ex. Et si le traître était sa sœur ?").first();
    await disturb({ refused: ["update_sticky_note"] });
    await area.fill("Une idée à ne pas perdre");
    await page.waitForTimeout(1_500);
    await expect(area).toHaveValue("Une idée à ne pas perdre");
    await expectKeptAndAsked(/Post-it/);

    // Fermer l'onglet (Suppr), puis revenir sur le mur.
    await page.getByRole("tablist", { name: "Onglets du projet" }).getByRole("tab", { selected: true }).press("Delete");
    await expect(area).toBeHidden();
    await openFeature("Notes", "Mur de post-it");
    await expect(area).toHaveValue("Une idée à ne pas perdre");

    await disturb();
    await expect.poll(stickyTexts, { timeout: 12_000 }).toEqual(["Une idée à ne pas perdre"]);
    await expect(area).toHaveValue("Une idée à ne pas perdre");
  });
});

test.describe("Deux changements enchaînés sur une fiche", () => {
  test("page de manga : enregistrée deux fois de suite, ses cases ne partent pas à la corbeille", async () => {
    await openProject(manga);
    await openFeature("Découpage", /Page A/);
    await view().getByRole("button", { name: "Ajouter une case" }).first().click();
    await view().getByRole("button", { name: "Case 1", exact: true }).click();
    const action = view().getByPlaceholder("Ex. Kaito saute du toit et atterrit devant le garde.");
    await action.fill("Le train part");
    await disturb({ slow: { save_page_script: 1_000 } });
    // Deux fois Ctrl+S, puis une suite tapée pendant l'enregistrement et un troisième.
    await page.keyboard.press("Control+s");
    await page.keyboard.press("Control+s");
    await action.pressSequentially(" sans elle");
    await page.keyboard.press("Control+s");

    const actions = async () =>
      (await engine<{ panels: Array<{ action: string }> }>("get_page_script", { projectId: manga, pageId: planche })).panels.map((p) => p.action);
    await expect.poll(actions, { timeout: 10_000 }).toEqual(["Le train part sans elle"]);
    await page.waitForTimeout(1_500);
    expect(await actions()).toEqual(["Le train part sans elle"]);
    expect(await engine<unknown[]>("list_trash", { projectId: manga })).toEqual([]);
    await disturb();
  });

  test("fiche d'épisode : la durée et le statut sont gardés tous les deux", async () => {
    await openProject(serie);
    await openFeature("Découpage", /Épisode A/);
    const goal = view().getByLabel("Durée visée (minutes)");
    const select = view().getByRole("combobox", { name: "Statut", exact: true });
    const statuses = ["outline", "draft", "revision", "final"];
    await disturb({ slow: { set_series_episode: 250 } });

    for (let i = 0; i < 4; i++) {
      await goal.fill(String(40 + i));
      await goal.press("Enter");
      await select.selectOption(statuses[i % 4]);
      await page.waitForTimeout(1_000);
      const saved = await node(serie, episode);
      expect([saved?.runtimeGoal, saved?.episodeStatus], `essai ${i + 1}`).toEqual([40 + i, statuses[i % 4]]);
    }
    await disturb();
  });

  test("fiche du chapitre : l'objectif et l'état sont gardés tous les deux", async () => {
    await openProject(roman);
    await openFeature("Découpage", /Chapitre A/);
    const goal = view().getByLabel("Objectif de mots");
    const select = view().getByRole("combobox", { name: "État de rédaction" });
    const statuses = await select.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    await disturb({ slow: { set_structure_node_novel: 250 } });

    for (let i = 0; i < 4; i++) {
      const next = statuses[(i + 1) % statuses.length];
      await goal.fill(String(1000 + i));
      await goal.press("Enter");
      await select.selectOption(next);
      await page.waitForTimeout(1_000);
      const saved = await node(roman, chapitre);
      expect([saved?.wordGoal, saved?.writingStatus ?? statuses[0]], `essai ${i + 1}`).toEqual([1000 + i, next]);
    }
    await disturb();
  });

  test("fiche du film : la durée visée et un repère sont gardés tous les deux", async () => {
    await openProject(film);
    await openFeature("Scénario", "Suivi du film");
    const goal = view().getByLabel("Durée visée (minutes)");
    const inciting = view().getByLabel("Élément déclencheur");
    const tab = (name: string) => view().getByRole("tab", { name }).click();
    await tab("Rythme");
    await expect(inciting).toBeEnabled();
    await tab("Fiche du film");
    await expect(goal).toBeEnabled();
    await disturb({ slow: { set_film_details: 250 } });

    for (let i = 0; i < 4; i++) {
      await goal.fill(String(90 + i));
      await goal.press("Tab");
      await tab("Rythme");
      await inciting.selectOption(i % 2 ? "" : scene);
      await tab("Fiche du film");
      await page.waitForTimeout(1_000);
      const saved = await engine<{ runtimeGoal: number | null; beats: Record<string, string> }>("get_film_details", { projectId: film });
      expect([saved.runtimeGoal, saved.beats.inciting ?? ""], `essai ${i + 1}`).toEqual([90 + i, i % 2 ? "" : scene]);
    }
    await disturb();
  });

  test("dépouillement : deux champs remplis à la suite sont gardés tous les deux", async () => {
    await openProject(film);
    await openFeature("Scénario", "Dépouillement");
    await view().getByTestId("breakdown-scenes").getByRole("button", { expanded: false }).first().click();
    await disturb({ slow: { set_scene_breakdown: 250 } });

    for (let i = 0; i < 4; i++) {
      await view().getByLabel("Figurants").fill(`Figurants ${i}`);
      await view().getByLabel("Accessoires").fill(`Accessoires ${i}`);
      await view().getByLabel("Accessoires").press("Tab");
      await page.waitForTimeout(1_000);
      const rows = await engine<Array<{ breakdown: Record<string, string> }>>("get_scene_breakdowns", { projectId: film });
      expect([rows[0]?.breakdown.extras, rows[0]?.breakdown.props], `essai ${i + 1}`).toEqual([`Figurants ${i}`, `Accessoires ${i}`]);
    }
    await disturb();
  });

  test("note, plan, dossier éditorial et projet : deux enregistrements au même instant sont gardés", async () => {
    await engine("open_project", { projectId: roman });
    const note = await engine<{ id: string }>("create_note", { projectId: roman, folderId: null, title: "Idées" });
    /** Les commandes partent toutes ensemble, dans la même page. */
    const together = (calls: [string, Record<string, unknown>][]) => Promise.all(calls.map(([command, args]) => engine(command, args)));

    const lost: string[] = [];
    for (let i = 0; i < 25; i++) {
      const pinned = i % 2 === 0;
      const change = { pitch: `Accroche ${i}`, summaryLong: `Résumé long ${i}` };
      await together([
        ["update_note", { projectId: roman, noteId: note.id, input: { excerpt: `Texte ${i}` } }],
        ["update_note", { projectId: roman, noteId: note.id, input: { pinned } }],
        ["update_structure_node", { projectId: roman, nodeId: chapitre, input: { title: `Chapitre ${i}` } }],
        ["update_structure_node", { projectId: roman, nodeId: chapitre, input: { summary: `Résumé ${i}` } }],
        ["update_editorial", { projectId: roman, input: { pitch: change.pitch } }],
        ["update_editorial", { projectId: roman, input: { summaryLong: change.summaryLong } }],
        ["update_project", { projectId: roman, input: { description: `Description ${i}` } }],
        ["update_project", { projectId: roman, input: { isFavorite: pinned } }],
      ]);
      const savedNote = await engine<{ excerpt: string; pinned: boolean }>("get_note", { projectId: roman, noteId: note.id });
      const plan = await engine<{ nodes: { id: string; title: string; summary: string }[] }>("get_structure", { projectId: roman });
      const node = plan.nodes.find((item) => item.id === chapitre)!;
      const editorial = await engine<typeof change>("get_editorial", { projectId: roman });
      const project = (await engine<{ id: string; description: string; isFavorite: boolean }[]>("list_projects")).find((item) => item.id === roman)!;
      if (savedNote.excerpt !== `Texte ${i}` || savedNote.pinned !== pinned) lost.push(`note ${i}`);
      if (node.title !== `Chapitre ${i}` || node.summary !== `Résumé ${i}`) lost.push(`plan ${i}`);
      if (editorial.pitch !== change.pitch || editorial.summaryLong !== change.summaryLong) lost.push(`dossier ${i}`);
      if (project.description !== `Description ${i}` || project.isFavorite !== pinned) lost.push(`projet ${i}`);
    }
    expect(lost).toEqual([]);
  });
});
