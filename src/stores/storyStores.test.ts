// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original<typeof import("@/lib/api")>()));

import { discardEntries, useUnsavedStore } from "@/lib/unsavedChanges";
import { useMangaStore } from "@/stores/mangaStore";
import { saveNovelFields } from "@/stores/nodeFields";
import { useStructureStore } from "@/stores/structureStore";
import { useSynopsisStore } from "@/stores/synopsisStore";
import { useToastStore } from "@/stores/toastStore";
import { sessionWords, useWritingStore } from "@/stores/writingStore";
import { command, commands, held, resetFakeApi, settle } from "@/test/fakeApi";
import type { Structure, StructureNode, WritingStats } from "@/types";

/** Récit, synopsis, manga et suivi : ce qui est enregistré reste, chaque projet garde le sien. */

const any = {} as never;

beforeEach(() => {
  resetFakeApi();
  useStructureStore.getState().reset();
  useSynopsisStore.getState().reset();
  useMangaStore.setState(useMangaStore.getInitialState(), true);
  useWritingStore.setState(useWritingStore.getInitialState(), true);
  useToastStore.getState().clear();
});

describe("découpage", () => {
  const store = () => useStructureStore.getState();
  const node = (id: string, title: string) =>
    ({ id, title, wordGoal: null, writingStatus: null, narrativePerson: null, narrativeTense: null }) as StructureNode;
  const structure = (...titles: string[]) => ({ manuscriptGoal: null, nodes: titles.map((title, i) => node(String(i + 1), title)) }) as unknown as Structure;
  const titles = () => store().structure?.nodes.map((item) => item.title);

  it("une relecture demandée après un changement le montre, même si une lecture était en cours", async () => {
    const slow = held<Structure>();
    commands.getStructure = () => slow.promise;
    const first = store().fetchStructure("p1");
    await settle();
    // Une scène est ajoutée, puis l'écran demande à relire.
    commands.getStructure = () => structure("Scène 1", "Scène ajoutée");
    const second = store().fetchStructure("p1");
    slow.resolve(structure("Scène 1"));
    await Promise.all([first, second]);
    expect(titles()).toEqual(["Scène 1", "Scène ajoutée"]);
  });

  it("une lecture lente ne ramène pas l'ancienne fiche", async () => {
    commands.getStructure = () => structure("Avant");
    await store().fetchStructure("p1");
    const slow = held<Structure>();
    commands.getStructure = () => slow.promise;
    const reading = store().fetchStructure("p1");
    await settle();
    store().applyNode("p1", node("1", "Après"));
    commands.getStructure = () => structure("Après");
    slow.resolve(structure("Avant"));
    await reading;
    expect(titles()).toEqual(["Après"]);
  });

  it.each(["resolve", "reject"] as const)("la réponse tardive du projet quitté est ignorée (%s)", async (end) => {
    const slow = held<Structure>();
    commands.getStructure = (projectId: string) => (projectId === "p1" ? slow.promise : structure("Autre projet"));
    const reading = store().fetchStructure("p1");
    await settle();
    store().reset();
    await store().fetchStructure("p2");
    if (end === "resolve") slow.resolve(structure("Projet quitté"));
    else slow.reject(new Error("trop tard"));
    await reading;
    expect(store().projectId).toBe("p2");
    expect(titles()).toEqual(["Autre projet"]);
    expect(store().error).toBeNull();
  });

  it("rien ne revient en mémoire après la fermeture", async () => {
    const slow = held<Structure>();
    commands.getStructure = () => slow.promise;
    const reading = store().fetchStructure("p1");
    await settle();
    store().reset();
    slow.resolve(structure("Projet quitté"));
    await reading;
    expect(store().projectId).toBeNull();
    expect(store().structure).toBeNull();
  });

  it("une relecture en échec garde le découpage affiché", async () => {
    commands.getStructure = () => structure("Scène 1");
    await store().fetchStructure("p1");
    commands.getStructure = () => {
      throw new Error("illisible");
    };
    expect(await store().fetchStructure("p1")).toBeNull();
    expect(titles()).toEqual(["Scène 1"]);
    expect(store().error).toBeTruthy();
  });

  it("un lien refusé est relancé ; accepté, il est relu", async () => {
    commands.getStructure = () => structure("Scène 1");
    await store().fetchStructure("p1");
    const linked = { characters: [{ nodeId: "1", characterId: "c", state: "" }], locations: [], entries: [] };
    commands.listStructureLinks = () => linked;
    commands.linkStructureCharacter = () => {
      throw new Error("refusé");
    };
    await expect(store().linkCharacter("p1", "1", "c", any)).rejects.toThrow("refusé");
    expect(store().links).toBeNull();
    commands.linkStructureCharacter = () => undefined;
    await store().linkCharacter("p1", "1", "c", any);
    expect(store().links).toEqual(linked);

    commands.setStructureCharacterState = () => undefined;
    await store().setCharacterState("p1", "1", "c", "  blessé ");
    expect(store().links?.characters[0]).toMatchObject({ state: "blessé" });
  });

  it("deux champs d'une fiche changés à la suite sont enregistrés tous les deux", async () => {
    commands.getStructure = () => structure("Scène 1");
    await store().fetchStructure("p1");
    let disk = node("1", "Scène 1");
    commands.setStructureNodeNovel = (_project: string, _id: string, fields: Partial<StructureNode>) => (disk = { ...disk, ...fields });
    const opened = store().structure!.nodes[0];
    saveNovelFields("p1", opened, { wordGoal: 1200 });
    // La fiche n'a pas encore reçu la première réponse.
    saveNovelFields("p1", opened, { writingStatus: "draft" });
    await vi.waitFor(() => expect(Object.keys(useUnsavedStore.getState().entries)).toEqual([]));
    expect(disk).toMatchObject({ wordGoal: 1200, writingStatus: "draft" });
    expect(store().structure!.nodes[0]).toMatchObject({ wordGoal: 1200, writingStatus: "draft" });
  });

  it("un champ refusé reste signalé comme non enregistré", async () => {
    commands.getStructure = () => structure("Scène 1");
    await store().fetchStructure("p1");
    commands.setStructureNodeNovel = () => {
      throw new Error("base occupée");
    };
    saveNovelFields("p1", store().structure!.nodes[0], { wordGoal: 1200 });
    await vi.waitFor(() => expect(command("setStructureNodeNovel")).toHaveBeenCalled());
    await settle();
    const waiting = Object.keys(useUnsavedStore.getState().entries);
    expect(waiting).toHaveLength(1);
    discardEntries(waiting);
  });
});

describe("synopsis", () => {
  const store = () => useSynopsisStore.getState();
  const text = (content: string) => ({ content, genres: [], subgenres: [], tone: [] });

  it("une lecture lente ne remplace pas ce qui vient d'être enregistré", async () => {
    const slow = held<object>();
    commands.getSynopsis = () => slow.promise;
    const reading = store().fetchSynopsis("p1");
    commands.updateSynopsis = (_: string, input: object) => input;
    await store().updateSynopsis("p1", text("Nouveau"));
    slow.resolve(text("Ancien"));
    await reading;
    expect(store().synopsis?.content).toBe("Nouveau");
  });

  it.each(["resolve", "reject"] as const)("un enregistrement qui finit après un changement de projet ne touche pas le nouveau (%s)", async (end) => {
    commands.getSynopsis = (projectId: string) => text(projectId);
    await store().fetchSynopsis("p1");
    const slow = held<object>();
    commands.updateSynopsis = () => slow.promise;
    const saving = store().updateSynopsis("p1", text("Corrigé"));
    await store().fetchSynopsis("p2");
    if (end === "resolve") slow.resolve(text("Corrigé"));
    else slow.reject(new Error("trop tard"));
    await saving.catch(() => {});
    expect(store()).toMatchObject({ projectId: "p2", synopsis: { content: "p2" }, saving: false, error: null });
  });

  it("enregistrer un projet déjà quitté ne remplace pas le synopsis ouvert", async () => {
    commands.getSynopsis = (projectId: string) => text(projectId);
    await store().fetchSynopsis("p2");
    commands.updateSynopsis = (_: string, input: object) => input;
    await store().updateSynopsis("p1", text("Projet quitté"));
    expect(store()).toMatchObject({ projectId: "p2", synopsis: { content: "p2" } });
  });

  it("un refus est relancé et garde la dernière version enregistrée", async () => {
    commands.getSynopsis = () => text("Enregistré");
    await store().fetchSynopsis("p1");
    commands.updateSynopsis = () => {
      throw new Error("base occupée");
    };
    await expect(store().updateSynopsis("p1", text("Refusé"))).rejects.toThrow("base occupée");
    expect(store()).toMatchObject({ synopsis: { content: "Enregistré" }, saving: false });
  });
});

describe("manga", () => {
  const store = () => useMangaStore.getState();

  it("une lecture lente des réglages ne remplace pas ceux qu'on vient de choisir", async () => {
    commands.getMangaSettings = () => ({ readingDirection: "rtl" });
    await store().fetchSettings("p1");
    const slow = held<object>();
    commands.getMangaSettings = () => slow.promise;
    const reading = store().fetchSettings("p1");
    await settle();
    commands.setMangaSettings = (_: string, settings: object) => settings;
    await store().saveSettings("p1", { readingDirection: "ltr" } as never);
    commands.getMangaSettings = () => ({ readingDirection: "ltr" });
    slow.resolve({ readingDirection: "rtl" });
    await reading;
    expect(store().settings).toEqual({ readingDirection: "ltr" });
  });

  it("deux lectures des cases qui se croisent : la dernière demandée gagne", async () => {
    const slow = held<object[]>();
    commands.getScriptPanels = () => slow.promise;
    const first = store().fetchPanels("p1");
    await settle();
    commands.getScriptPanels = () => [{ id: "nouvelle" }];
    await store().fetchPanels("p1");
    slow.resolve([{ id: "ancienne" }]);
    await first;
    expect(store().panels).toEqual([{ id: "nouvelle" }]);
  });

  it("l'étape de fabrication ne change à l'écran que si elle est enregistrée", async () => {
    commands.listMangaExtraPages = () => [{ id: "x", productionStage: null }];
    await store().fetchExtras("p1");
    commands.setMangaProductionStage = () => {
      throw new Error("refusé");
    };
    await expect(store().setStage("p1", [], ["x"], "inking" as never)).rejects.toThrow("refusé");
    expect(store().extras).toEqual([{ id: "x", productionStage: null }]);
    commands.setMangaProductionStage = () => undefined;
    await store().setStage("p1", [], ["x"], "inking" as never);
    expect(store().extras).toEqual([{ id: "x", productionStage: "inking" }]);
  });
});

describe("mots écrits", () => {
  const store = () => useWritingStore.getState();
  const stats = (wordsToday: number, more: Partial<WritingStats> = {}) =>
    ({ today: "2026-01-01", wordsToday, dailyGoal: 100, streak: 1, ...more }) as WritingStats;

  it("compte la séance à partir de son ouverture, et repart à zéro le lendemain", async () => {
    commands.getWritingStats = () => stats(40);
    store().open("p1");
    await settle();
    commands.getWritingStats = () => stats(65);
    await store().refresh("p1");
    expect(sessionWords(store().stats, store().session)).toBe(25);
    commands.getWritingStats = () => stats(10, { today: "2026-01-02" });
    await store().refresh("p1");
    expect(sessionWords(store().stats, store().session)).toBe(10);
  });

  it("fête l'objectif une seule fois, quand il est franchi", async () => {
    for (const words of [90, 105, 120]) {
      commands.getWritingStats = () => stats(words);
      if (words === 90) store().open("p1");
      else await store().refresh("p1");
      await settle();
    }
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("une lecture lente ne ramène pas l'ancien objectif du jour", async () => {
    commands.getWritingStats = () => stats(10);
    store().open("p1");
    await settle();
    const slow = held<WritingStats>();
    commands.getWritingStats = () => slow.promise;
    const reading = store().refresh("p1");
    await settle();
    commands.setDailyGoal = (_: string, goal: number) => stats(10, { dailyGoal: goal });
    await store().setGoal("p1", 500);
    commands.getWritingStats = () => stats(10, { dailyGoal: 500 });
    slow.resolve(stats(10));
    await reading;
    expect(store().stats?.dailyGoal).toBe(500);
  });
});
