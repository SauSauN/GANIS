// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original<typeof import("@/lib/api")>()));

import { forgetSessionCaches } from "@/lib/sessionCache";
import { useUnsavedStore } from "@/lib/unsavedChanges";
import { useArcStore } from "@/stores/arcStore";
import { useBoardStore } from "@/stores/boardStore";
import { usePlotStore } from "@/stores/plotStore";
import { useBreakdownStore, useSeriesStore } from "@/stores/seriesStore";
import { commands, held, resetFakeApi, settle } from "@/test/fakeApi";

/*
 * Fiches enregistrées en entier (film, dépouillement, arcs, trame, planches) :
 * une lecture périmée y est plus dangereuse qu'ailleurs, car le geste
 * suivant réécrit toute la fiche, donc l'ancien contenu avec lui.
 */

const saved = () => vi.waitFor(() => expect(Object.keys(useUnsavedStore.getState().entries)).toEqual([]), { timeout: 3000 });

/** Retient la prochaine réponse d'une lecture, avec le contenu du moment. */
function slowNext(name: string, projectId = "p1") {
  const usual = commands[name] as (projectId: string) => unknown;
  const snapshot = usual(projectId);
  const answer = held<unknown>();
  commands[name] = () => {
    commands[name] = usual;
    return answer.promise;
  };
  return () => answer.resolve(snapshot);
}

beforeEach(() => {
  forgetSessionCaches();
  usePlotStore.getState().reset();
  resetFakeApi();
});

describe("fiche du film", () => {
  const store = () => useSeriesStore.getState();

  it("une relecture lente n'efface pas, au geste suivant, le champ enregistré entre-temps", async () => {
    let disk: Record<string, unknown> = { logline: "", pitch: "", damaged: false };
    commands.getFilmDetails = () => ({ ...disk });
    commands.setFilmDetails = (_: string, film: object) => (disk = { ...film });
    await store().fetchFilm("p1");
    const arrive = slowNext("getFilmDetails");
    const reading = store().fetchFilm("p1");
    await settle();
    store().saveFilm("p1", { logline: "Première phrase" } as never);
    await saved();
    arrive();
    await reading;
    store().saveFilm("p1", { pitch: "Pitch" } as never);
    await saved();
    expect(disk).toMatchObject({ logline: "Première phrase", pitch: "Pitch" });
  });
});

describe("dépouillement", () => {
  const store = () => useBreakdownStore.getState();

  it("une relecture lente n'efface pas, au geste suivant, le champ enregistré entre-temps", async () => {
    const disk = new Map<string, Record<string, string>>();
    commands.getSceneBreakdowns = () => [...disk].map(([sceneId, breakdown]) => ({ sceneId, breakdown, damaged: false }));
    commands.setSceneBreakdown = (_: string, sceneId: string, breakdown: Record<string, string>) => {
      disk.set(sceneId, breakdown);
      return breakdown;
    };
    await store().fetch("p1");
    const arrive = slowNext("getSceneBreakdowns");
    const reading = store().fetch("p1");
    await settle();
    store().save("p1", "s1", { props: "Lampe" });
    await saved();
    arrive();
    await reading;
    store().save("p1", "s1", { costumes: "Manteau" });
    await saved();
    expect(disk.get("s1")).toMatchObject({ props: "Lampe", costumes: "Manteau" });
  });
});

describe("arcs", () => {
  const store = () => useArcStore.getState();
  let disk: string;

  beforeEach(() => {
    disk = JSON.stringify({ summary: "Déjà écrit" });
    commands.listCharacterArcs = () => [{ characterId: "c", data: disk }];
    commands.saveCharacterArc = (_: string, _id: string, data: string) => void (disk = data);
  });

  it("un geste avant la fin de la lecture ne remplace pas l'arc enregistré par un arc vide", async () => {
    const before = disk;
    const arrive = slowNext("listCharacterArcs");
    const reading = store().load("p1");
    await settle();
    store().update("p1", "c", () => {});
    await store().flush();
    arrive();
    await reading;
    expect(disk).toBe(before);
  });

  it("les arcs d'un compte ne reviennent pas après la déconnexion", async () => {
    const arrive = slowNext("listCharacterArcs");
    const reading = store().load("p1");
    await settle();
    forgetSessionCaches();
    arrive();
    await reading;
    expect(store()).toMatchObject({ arcs: {}, loaded: false });
  });
});

describe("trame", () => {
  const store = () => usePlotStore.getState();

  it("une trame reçue mais inutilisable est signalée, sans attente sans fin", async () => {
    commands.getPlot = () => null;
    await store().load("p1");
    expect(store()).toMatchObject({ data: null, loading: false, error: expect.any(String) });
  });

  it("projet fermé puis rouvert aussitôt : le dernier geste, écrit pendant la lecture, est là", async () => {
    let disk = JSON.stringify({ lanes: [{ id: "l", name: "Avant" }] });
    commands.getPlot = () => ({ data: disk });
    commands.updatePlot = (_: string, data: string) => void (disk = data);
    await store().load("p1");
    const arrive = slowNext("getPlot");
    store().mutate("p1", (data) => void (data.lanes[0].name = "Après"));
    store().reset();
    const reading = store().load("p1");
    await saved();
    arrive();
    await reading;
    expect(store().data?.lanes[0].name).toBe("Après");
  });
});

describe("planches", () => {
  const store = () => useBoardStore.getState();
  const board = (id: string, data = "{}") => ({ id, name: id, data, updatedAt: "" });

  it("un geste écrit pendant une relecture n'est pas remplacé par l'ancienne planche", async () => {
    let disk = "{}";
    commands.listBoards = () => [board("b", disk)];
    commands.saveBoardItems = (_: string, _id: string, data: string) => {
      disk = data;
      return "";
    };
    await store().load("p1");
    const arrive = slowNext("listBoards");
    const reading = store().reload("p1");
    await settle();
    store().update("p1", "b", (data) => void (data.items = [{ id: "i", kind: "note", x: 0, y: 0, w: 100, h: 100, z: 1, text: "Idée" } as never]));
    const shown = store().boards[0].data;
    await store().flush();
    arrive();
    await reading;
    expect(shown.items).toHaveLength(1);
    expect(store().boards[0].data.items).toHaveLength(1);
  });

  it("une planche créée pendant une relecture ne disparaît pas", async () => {
    const disk = [board("b")];
    commands.listBoards = () => [...disk];
    commands.createBoard = () => (disk.push(board("neuve")), board("neuve"));
    await store().load("p1");
    const arrive = slowNext("listBoards");
    const reading = store().reload("p1");
    await settle();
    await store().create("p1", "neuve");
    arrive();
    await reading;
    expect(store().boards.map((item) => item.id)).toEqual(["b", "neuve"]);
  });

  it("les planches d'un compte ne reviennent pas après la déconnexion", async () => {
    commands.listBoards = () => [board("privée")];
    const arrive = slowNext("listBoards");
    const reading = store().load("p1");
    await settle();
    forgetSessionCaches();
    arrive();
    await reading;
    expect(store().boards).toEqual([]);
  });
});
