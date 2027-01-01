// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original<typeof import("@/lib/api")>()));

import { ApiError } from "@/lib/api";
import { useCharacterStore } from "@/stores/characterStore";
import { useGlossaryStore } from "@/stores/glossaryStore";
import { useLocationStore } from "@/stores/locationStore";
import { useMangaStore } from "@/stores/mangaStore";
import { useNoteStore } from "@/stores/noteStore";
import { usePlaceLinkStore } from "@/stores/placeLinkStore";
import { useRelationStore } from "@/stores/relationStore";
import { useToastStore } from "@/stores/toastStore";
import { useTrashStore } from "@/stores/trashStore";
import { useWorldLinkStore } from "@/stores/worldLinkStore";
import { useWorldStore } from "@/stores/worldStore";
import { command, commands, held, resetFakeApi, settle } from "@/test/fakeApi";
import type { WorldModule } from "@/types";

/*
 * Règles communes à tous les magasins qui gardent une liste du projet :
 * ce qui vient d'être enregistré n'est jamais remplacé par une lecture plus
 * ancienne, et rien ne passe d'un projet à un autre. Une fiche rouverte
 * repart de ce que contient le magasin : une valeur périmée y serait
 * réenregistrée par-dessus la bonne.
 */

interface Row {
  id: string;
  text: string;
}

interface ListStore {
  name: string;
  /** Commandes de lecture : la liste, et ce qui se lit avec elle. */
  list: string;
  beside?: Record<string, unknown>;
  create: string;
  update: string;
  remove: string;
  /** Élément tel que Rust l'envoie, avec `text` dans son champ principal. */
  row: (id: string, text: string) => object;
  textOf: (row: never) => string;
  rows: () => object[];
  projectId: () => string | null;
  /** Dernière erreur de lecture. */
  error: () => string | null;
  fetch: (projectId: string) => Promise<unknown>;
  add: (projectId: string) => Promise<unknown>;
  save: (projectId: string, id: string) => Promise<unknown>;
  drop: (projectId: string, id: string) => Promise<unknown>;
  reset: () => void;
}

const DATE = "2026-01-01T00:00:00Z";
const any = {} as never;
const named = {
  row: (id: string, text: string) => ({ id, name: text, createdAt: DATE, parentId: null, galleryCount: 0, portraitUpdatedAt: null }),
  textOf: (row: { name: string }) => row.name,
};

const world = (module: WorldModule): ListStore => ({
  name: `monde (${module})`,
  list: "listWorldEntries",
  beside: { getWorldSettings: { enabled: true, categories: [], detailLevel: null, customTypes: [], lists: {} } },
  create: "createWorldEntry",
  update: "updateWorldEntry",
  remove: "deleteWorldEntry",
  ...named,
  rows: () => useWorldStore.getState()[module].entries,
  projectId: () => useWorldStore.getState()[module].projectId,
  error: () => useWorldStore.getState()[module].error,
  fetch: (projectId) => useWorldStore.getState().fetchEntries(projectId, module),
  add: (projectId) => useWorldStore.getState().createEntry(projectId, module, any),
  save: (projectId, id) => useWorldStore.getState().updateEntry(projectId, module, id, any),
  drop: (projectId, id) => useWorldStore.getState().deleteEntry(projectId, module, id),
  reset: () => useWorldStore.getState().reset(),
});

const STORES: ListStore[] = [
  {
    name: "personnages",
    list: "listCharacters",
    beside: { getCharacterSettings: { detailLevel: "medium", lists: {}, powersEnabled: false } },
    create: "createCharacter",
    update: "updateCharacter",
    remove: "deleteCharacter",
    row: (id, text) => ({ id, firstName: text, lastName: "", createdAt: DATE, galleryCount: 0, portraitUpdatedAt: null }),
    textOf: (row: { firstName: string }) => row.firstName,
    rows: () => useCharacterStore.getState().characters,
    projectId: () => useCharacterStore.getState().projectId,
    error: () => useCharacterStore.getState().error,
    fetch: (projectId) => useCharacterStore.getState().fetchCharacters(projectId),
    add: (projectId) => useCharacterStore.getState().createCharacter(projectId, any),
    save: (projectId, id) => useCharacterStore.getState().updateCharacter(projectId, id, any),
    drop: (projectId, id) => useCharacterStore.getState().deleteCharacter(projectId, id),
    reset: () => useCharacterStore.getState().reset(),
  },
  {
    name: "lieux",
    list: "listLocations",
    beside: { getLocationSettings: { detailLevel: null, customTypes: [], lists: {} } },
    create: "createLocation",
    update: "updateLocation",
    remove: "deleteLocation",
    ...named,
    rows: () => useLocationStore.getState().locations,
    projectId: () => useLocationStore.getState().projectId,
    error: () => useLocationStore.getState().error,
    fetch: (projectId) => useLocationStore.getState().fetchLocations(projectId),
    add: (projectId) => useLocationStore.getState().createLocation(projectId, any),
    save: (projectId, id) => useLocationStore.getState().updateLocation(projectId, id, any),
    drop: (projectId, id) => useLocationStore.getState().deleteLocation(projectId, id),
    reset: () => useLocationStore.getState().reset(),
  },
  world("item"),
  world("magic"),
  {
    name: "relations",
    list: "listRelations",
    beside: { getGraphPositions: [] },
    create: "createRelation",
    update: "updateRelation",
    remove: "deleteRelation",
    row: (id, text) => ({ id, label: text, sourceId: "a", targetId: "b" }),
    textOf: (row: { label: string }) => row.label,
    rows: () => useRelationStore.getState().relations,
    projectId: () => useRelationStore.getState().projectId,
    error: () => useRelationStore.getState().error,
    fetch: (projectId) => useRelationStore.getState().fetchRelations(projectId),
    add: (projectId) => useRelationStore.getState().createRelation(projectId, any),
    save: (projectId, id) => useRelationStore.getState().updateRelation(projectId, id, any),
    drop: (projectId, id) => useRelationStore.getState().deleteRelation(projectId, id),
    reset: () => useRelationStore.getState().reset(),
  },
  {
    name: "liens personnage et lieu",
    list: "listCharacterLocations",
    create: "createCharacterLocation",
    update: "updateCharacterLocation",
    remove: "deleteCharacterLocation",
    row: (id, text) => ({ id, note: text, characterId: "a", locationId: "b" }),
    textOf: (row: { note: string }) => row.note,
    rows: () => usePlaceLinkStore.getState().links,
    projectId: () => usePlaceLinkStore.getState().projectId,
    error: () => usePlaceLinkStore.getState().error,
    fetch: (projectId) => usePlaceLinkStore.getState().fetchLinks(projectId),
    add: (projectId) => usePlaceLinkStore.getState().createLink(projectId, any),
    save: (projectId, id) => usePlaceLinkStore.getState().updateLink(projectId, id, any),
    drop: (projectId, id) => usePlaceLinkStore.getState().deleteLink(projectId, id),
    reset: () => usePlaceLinkStore.getState().reset(),
  },
  {
    name: "liens du monde",
    list: "listWorldLinks",
    create: "createWorldLink",
    update: "updateWorldLink",
    remove: "deleteWorldLink",
    row: (id, text) => ({ id, note: text, sourceId: "a", sourceKind: "character", targetId: "b", targetKind: "item" }),
    textOf: (row: { note: string }) => row.note,
    rows: () => useWorldLinkStore.getState().links,
    projectId: () => useWorldLinkStore.getState().projectId,
    error: () => useWorldLinkStore.getState().error,
    fetch: (projectId) => useWorldLinkStore.getState().fetchLinks(projectId),
    add: (projectId) => useWorldLinkStore.getState().createLink(projectId, any),
    save: (projectId, id) => useWorldLinkStore.getState().updateLink(projectId, id, any),
    drop: (projectId, id) => useWorldLinkStore.getState().deleteLink(projectId, id),
    reset: () => useWorldLinkStore.getState().reset(),
  },
  {
    name: "glossaire",
    list: "listGlossaryTerms",
    create: "createGlossaryTerm",
    update: "updateGlossaryTerm",
    remove: "deleteGlossaryTerm",
    row: (id, text) => ({ id, term: text }),
    textOf: (row: { term: string }) => row.term,
    rows: () => useGlossaryStore.getState().terms,
    projectId: () => useGlossaryStore.getState().projectId,
    error: () => useGlossaryStore.getState().error,
    fetch: (projectId) => useGlossaryStore.getState().fetchTerms(projectId),
    add: (projectId) => useGlossaryStore.getState().createTerm(projectId, any),
    save: (projectId, id) => useGlossaryStore.getState().updateTerm(projectId, id, any),
    drop: (projectId, id) => useGlossaryStore.getState().deleteTerm(projectId, id),
    reset: () => useGlossaryStore.getState().reset(),
  },
  {
    name: "notes",
    list: "listNotes",
    beside: { listNoteFolders: [], syncSystemNotes: null },
    create: "createNote",
    update: "updateNote",
    remove: "deleteNote",
    row: (id, text) => ({ id, title: text, folderId: null, pinned: false, updatedAt: DATE }),
    textOf: (row: { title: string }) => row.title,
    rows: () => useNoteStore.getState().notes,
    projectId: () => useNoteStore.getState().projectId,
    error: () => useNoteStore.getState().error,
    fetch: (projectId) => useNoteStore.getState().fetchNotes(projectId),
    add: (projectId) => useNoteStore.getState().createNote(projectId, null, "Neuf"),
    save: (projectId, id) => useNoteStore.getState().updateNote(projectId, id, any),
    drop: (projectId, id) => useNoteStore.getState().deleteNote(projectId, id),
    reset: () => useNoteStore.getState().reset(),
  },
  {
    name: "pages hors récit (manga)",
    list: "listMangaExtraPages",
    create: "createMangaExtraPage",
    update: "updateMangaExtraPage",
    remove: "deleteMangaExtraPage",
    row: (id, text) => ({ id, title: text }),
    textOf: (row: { title: string }) => row.title,
    rows: () => useMangaStore.getState().extras ?? [],
    projectId: () => useMangaStore.getState().projectId,
    error: () => useMangaStore.getState().extrasError,
    fetch: (projectId) => useMangaStore.getState().fetchExtras(projectId),
    add: (projectId) => useMangaStore.getState().createExtra(projectId, any),
    save: (projectId, id) => useMangaStore.getState().updateExtra(projectId, id, any),
    drop: (projectId, id) => useMangaStore.getState().deleteExtra(projectId, id, ""),
    reset: () => useMangaStore.setState(useMangaStore.getInitialState(), true),
  },
];

describe.each(STORES)("$name", (store) => {
  /** Ce que Rust a sur le disque, par projet. */
  let disk: Record<string, Row[]>;
  const read = (projectId: string) => (disk[projectId] ?? []).map((row) => store.row(row.id, row.text));
  const shown = () => (store.rows() as never[]).map((row) => store.textOf(row)).sort();

  /** La prochaine lecture prend sa copie maintenant, mais ne répond que plus tard. */
  function slowRead(projectId: string) {
    const answer = held<object[]>();
    const snapshot = read(projectId);
    const usual = commands[store.list];
    commands[store.list] = () => {
      commands[store.list] = usual;
      return answer.promise;
    };
    return { arrive: () => answer.resolve(snapshot), fail: (error: unknown) => answer.reject(error) };
  }

  beforeEach(() => {
    store.reset();
    useTrashStore.getState().reset();
    useToastStore.getState().clear();
    resetFakeApi();
    disk = {
      p1: [
        { id: "1", text: "Un" },
        { id: "2", text: "Deux" },
      ],
      p2: [{ id: "9", text: "Autre projet" }],
    };
    for (const [name, value] of Object.entries(store.beside ?? {})) commands[name] = () => value;
    commands[store.list] = (projectId: string) => read(projectId);
    commands[store.create] = (projectId: string) => {
      disk[projectId].push({ id: "3", text: "Neuf" });
      return store.row("3", "Neuf");
    };
    commands[store.update] = (projectId: string) => {
      disk[projectId].find((row) => row.id === "1")!.text = "Un, corrigé";
      return store.row("1", "Un, corrigé");
    };
    commands[store.remove] = (projectId: string) => {
      disk[projectId] = disk[projectId].filter((row) => row.id !== "2");
      return "trash-1";
    };
  });

  it("ajoute, corrige et retire comme sur le disque", async () => {
    await store.fetch("p1");
    await store.add("p1");
    await store.save("p1", "1");
    await store.drop("p1", "2");
    expect(shown()).toEqual(["Neuf", "Un, corrigé"]);
  });

  it("une lecture lente ne ramène pas ce qui a changé entre-temps", async () => {
    await store.fetch("p1");
    const slow = slowRead("p1");
    const reading = store.fetch("p1");
    await settle();
    await store.save("p1", "1");
    await store.add("p1");
    await store.drop("p1", "2");
    slow.arrive();
    await reading;
    expect(shown()).toEqual(["Neuf", "Un, corrigé"]);
  });

  it("une réponse du projet quitté est ignorée, réussie ou non", async () => {
    for (const end of ["arrive", "fail"] as const) {
      const slow = slowRead("p1");
      const reading = store.fetch("p1");
      await settle();
      await store.fetch("p2");
      slow[end](new Error("trop tard"));
      await reading;
      expect(store.projectId()).toBe("p2");
      expect(shown()).toEqual(["Autre projet"]);
      expect(store.error()).toBeNull();
    }
  });

  it("un enregistrement du projet quitté n'entre pas dans le nouveau", async () => {
    await store.fetch("p1");
    const answer = held<object>();
    commands[store.update] = () => answer.promise;
    const saving = store.save("p1", "1");
    await store.fetch("p2");
    answer.resolve(store.row("1", "Un, corrigé"));
    await saving;
    expect(shown()).toEqual(["Autre projet"]);
  });

  it("rien ne revient en mémoire après la déconnexion", async () => {
    const slow = slowRead("p1");
    const reading = store.fetch("p1");
    await settle();
    store.reset();
    slow.arrive();
    await reading;
    expect(store.projectId()).toBeNull();
    expect(shown()).toEqual([]);
  });

  it("un refus est relancé et ne change rien à la liste", async () => {
    await store.fetch("p1");
    const refused = () => {
      throw new ApiError("DATABASE", "base occupée");
    };
    commands[store.create] = commands[store.update] = commands[store.remove] = refused;
    await expect(store.add("p1")).rejects.toBeInstanceOf(ApiError);
    await expect(store.save("p1", "1")).rejects.toBeInstanceOf(ApiError);
    await expect(store.drop("p1", "2")).rejects.toBeInstanceOf(ApiError);
    expect(shown()).toEqual(["Deux", "Un"]);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("une relecture en échec garde la liste et le dit ; la suivante efface l'erreur", async () => {
    await store.fetch("p1");
    const usual = commands[store.list];
    commands[store.list] = () => {
      throw new Error("illisible");
    };
    await store.fetch("p1");
    expect(shown()).toEqual(["Deux", "Un"]);
    expect(store.error()).toBeTruthy();
    commands[store.list] = usual;
    await store.fetch("p1");
    expect(store.error()).toBeNull();
  });

  it("sans changement, une seule lecture suffit", async () => {
    await store.fetch("p1");
    expect(command(store.list)).toHaveBeenCalledTimes(1);
  });
});
