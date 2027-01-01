// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original<typeof import("@/lib/api")>()));

import { useCoherenceStore } from "@/stores/coherenceStore";
import { useImageFrameStore } from "@/stores/imageFrameStore";
import { usePendingVisibility } from "@/stores/pendingVisibilityStore";
import { useProjectLogoStore } from "@/stores/projectLogoStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSheetDisplayStore } from "@/stores/sheetDisplayStore";
import { useToastStore } from "@/stores/toastStore";
import { useTrashStore } from "@/stores/trashStore";
import { commands, held, resetFakeApi, settle } from "@/test/fakeApi";
import type { Project } from "@/types";

/** Réglages, cadrages, corbeille, logo et liste des projets. */

const refuse = () => {
  throw new Error("refusé");
};

beforeEach(() => {
  useProjectStore.getState().reset();
  useCoherenceStore.setState(useCoherenceStore.getInitialState(), true);
  useImageFrameStore.setState(useImageFrameStore.getInitialState(), true);
  resetFakeApi();
});

describe("règles de cohérence", () => {
  const store = () => useCoherenceStore.getState();
  let disk: string;

  beforeEach(async () => {
    disk = "";
    commands.getCoherenceSettings = () => ({ data: disk });
    commands.saveCoherenceSettings = (_: string, data: string) => void (disk = data);
    await store().load("p1");
  });

  it("un refus remet le réglage précédent et le dit", async () => {
    const before = store().settings;
    commands.saveCoherenceSettings = refuse;
    store().change("p1", (settings) => ({ ...settings }));
    await settle();
    expect(store().settings).toBe(before);
    expect(useToastStore.getState().toasts.map((toast) => toast.tone)).toEqual(["error"]);
  });

  it("deux changements rapides sont écrits dans l'ordre, même si le premier est lent", async () => {
    const slow = held<void>();
    let first = true;
    commands.saveCoherenceSettings = async (_: string, data: string) => {
      if (first) {
        first = false;
        await slow.promise;
      }
      disk = data;
    };
    store().change("p1", (settings) => ({ ...settings, marque: 1 }) as never);
    store().change("p1", (settings) => ({ ...settings, marque: 2 }) as never);
    await settle();
    slow.resolve();
    await settle();
    expect(JSON.parse(disk)).toMatchObject({ marque: 2 });
  });

  it("deux refus de suite reviennent au dernier réglage vraiment enregistré", async () => {
    const before = store().settings;
    commands.saveCoherenceSettings = refuse;
    store().change("p1", (settings) => ({ ...settings }));
    store().change("p1", (settings) => ({ ...settings }));
    await settle();
    expect(store().settings).toBe(before);
  });

  it("ne change rien pour un autre projet", () => {
    const before = store().settings;
    store().change("p2", (settings) => ({ ...settings }));
    expect(store().settings).toBe(before);
  });
});

describe("cadrages d'images", () => {
  const store = () => useImageFrameStore.getState();
  const frame = { x: 20, y: 30, zoom: 2 } as never;

  it("une lecture lente ne ramène pas l'ancien cadrage", async () => {
    commands.listImageFrames = () => [];
    await store().fetchFrames("p1");
    const slow = held<object[]>();
    commands.listImageFrames = () => slow.promise;
    const reading = store().fetchFrames("p1", true);
    await settle();
    commands.setImageFrame = () => undefined;
    await store().setFrame("p1", "a", frame);
    const saved = store().frames?.a;
    commands.listImageFrames = () => [{ key: "a", ...saved }];
    slow.resolve([]);
    await reading;
    expect(saved).toBeDefined();
    expect(store().frames?.a).toEqual(saved);
  });

  it("un refus garde l'ancien cadrage ; un cadrage neutre est retiré", async () => {
    commands.listImageFrames = () => [];
    await store().fetchFrames("p1");
    commands.setImageFrame = refuse;
    await expect(store().setFrame("p1", "a", frame)).rejects.toThrow("refusé");
    expect(store().frames).toEqual({});
    commands.setImageFrame = () => undefined;
    await store().setFrame("p1", "a", frame);
    await store().setFrame("p1", "a", null);
    expect(store().frames).toEqual({});
  });
});

describe("affichage des fiches", () => {
  const store = () => useSheetDisplayStore.getState();
  const item = (showStory: boolean) => ({ module: "character", showStory, showPlot: false, panelTree: true });

  it("une lecture lente ne ramène pas l'ancien choix", async () => {
    commands.getSheetDisplay = () => [item(false)];
    await store().fetch("p1");
    const slow = held<object[]>();
    commands.getSheetDisplay = () => slow.promise;
    const reading = store().fetch("p1");
    await settle();
    commands.setSheetDisplay = () => item(true);
    await store().save("p1", "character", true, false);
    commands.getSheetDisplay = () => [item(true)];
    slow.resolve([item(false)]);
    await reading;
    expect(store().items).toEqual([item(true)]);
  });
});

describe("corbeille du projet", () => {
  const store = () => useTrashStore.getState();
  const rows = () => store().items.map((item) => item.id);

  beforeEach(async () => {
    commands.listTrash = () => [{ id: "1" }, { id: "2" }];
    await store().fetchTrash("p1");
  });

  it("un élément supprimé pour de bon ne réapparaît pas avec une lecture lente", async () => {
    const slow = held<object[]>();
    commands.listTrash = () => slow.promise;
    const reading = store().fetchTrash("p1");
    await settle();
    commands.purgeTrash = () => undefined;
    await store().purge("p1", "1");
    commands.listTrash = () => [{ id: "2" }];
    slow.resolve([{ id: "1" }, { id: "2" }]);
    await reading;
    expect(rows()).toEqual(["2"]);
  });

  it("un élément jeté pendant la première lecture apparaît", async () => {
    store().reset();
    const slow = held<object[]>();
    commands.listTrash = () => slow.promise;
    const reading = store().fetchTrash("p1");
    await settle();
    commands.listTrash = () => [{ id: "1" }, { id: "jeté" }];
    store().invalidate("p1");
    slow.resolve([{ id: "1" }]);
    await reading;
    await settle();
    expect(rows()).toEqual(["1", "jeté"]);
  });

  it("une suppression ou un vidage refusés ne retirent rien de la liste", async () => {
    commands.purgeTrash = commands.emptyTrash = refuse;
    await expect(store().purge("p1", "1")).rejects.toThrow("refusé");
    await expect(store().empty("p1")).rejects.toThrow("refusé");
    expect(rows()).toEqual(["1", "2"]);
    commands.emptyTrash = () => undefined;
    await store().empty("p2");
    expect(rows()).toEqual(["1", "2"]);
    await store().empty("p1");
    expect(rows()).toEqual([]);
  });
});

describe("logo du projet", () => {
  const store = () => useProjectLogoStore.getState();
  const logo = { mime: "image/png", data: "QQ==" };

  it("une lecture lente ne remplace pas le logo qu'on vient de choisir", async () => {
    const slow = held<object>();
    commands.getProjectLogo = () => slow.promise;
    const reading = store().fetchLogo("p1");
    store().setLogo("p1", "data:nouveau");
    slow.resolve(logo);
    await reading;
    expect(store().logos.p1).toBe("data:nouveau");
  });

  it("un logo déchiffré ne revient pas en mémoire après la déconnexion", async () => {
    const slow = held<object>();
    commands.getProjectLogo = () => slow.promise;
    const reading = store().fetchLogo("p1");
    store().reset();
    slow.resolve(logo);
    await reading;
    expect(store().logos).toEqual({});
  });
});

describe("liste des projets", () => {
  const store = () => useProjectStore.getState();
  const project = (id: string, name = id) => ({ id, name }) as Project;
  const ids = (list: Project[]) => list.map((item) => item.id);

  beforeEach(async () => {
    commands.listProjects = () => [project("a"), project("b")];
    commands.listProjectTrash = () => [project("c"), project("d")];
    await store().fetchProjects();
    await store().fetchTrash();
  });

  it("une liste lente ne ramène pas un projet supprimé, ni n'efface un projet créé", async () => {
    const slow = held<Project[]>();
    commands.listProjects = () => slow.promise;
    const reading = store().fetchProjects();
    await settle();
    commands.deleteProject = () => undefined;
    commands.createProject = () => project("neuf");
    await store().deleteProject("a", "a");
    await store().createProject({ name: "neuf", description: "", projectType: "novel" } as never);
    commands.listProjects = () => [project("neuf"), project("b")];
    slow.resolve([project("a"), project("b")]);
    await reading;
    expect(ids(store().projects)).toEqual(["neuf", "b"]);
    expect(store().loading).toBe(false);
  });

  it("la liste d'un compte ne revient pas après sa déconnexion", async () => {
    const slow = held<Project[]>();
    commands.listProjects = commands.listProjectTrash = () => slow.promise;
    const reading = Promise.all([store().fetchProjects(), store().fetchTrash()]);
    await settle();
    store().reset();
    slow.resolve([project("privé")]);
    await reading;
    expect(store().projects).toEqual([]);
    expect(store().trash).toEqual([]);
  });

  it("une suppression refusée garde le projet et relance l'erreur", async () => {
    commands.deleteProject = refuse;
    await expect(store().deleteProject("a", "a")).rejects.toThrow("refusé");
    expect(ids(store().projects)).toEqual(["a", "b"]);
    expect(store().loading).toBe(false);
  });

  it("restauration ou suppression interrompue : seul ce qui est vraiment fait change", async () => {
    commands.restoreProject = (id: string) => (id === "c" ? project("c") : refuse());
    await expect(store().restoreProjects(["c", "d"])).rejects.toThrow("refusé");
    expect(ids(store().projects)).toContain("c");
    expect(ids(store().trash)).toEqual(["d"]);

    commands.purgeProject = refuse;
    await expect(store().purgeProjects(["d"])).rejects.toThrow("refusé");
    expect(ids(store().trash)).toEqual(["d"]);
  });
});

it("la demande de rendre un projet privé ne sert qu'une fois", () => {
  usePendingVisibility.getState().request("p1", "Roman");
  expect(usePendingVisibility.getState().take()).toEqual({ projectId: "p1", confirmName: "Roman" });
  expect(usePendingVisibility.getState().take()).toBeNull();
});
