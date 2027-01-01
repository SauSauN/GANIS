// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Un document illisible (JSON abîmé, ou autre chose qu'un objet) ne devient
 * jamais un document vide : il est signalé, et rien n'est écrit par-dessus.
 */

const api = vi.hoisted(() => ({
  getPlot: vi.fn(),
  updatePlot: vi.fn(),
  listCharacterArcs: vi.fn(),
  saveCharacterArc: vi.fn(),
  listBoards: vi.fn(),
  createBoard: vi.fn(),
  saveBoardItems: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api }));

import { useArcStore } from "@/stores/arcStore";
import { useBoardStore } from "@/stores/boardStore";
import { usePlotStore } from "@/stores/plotStore";

const BROKEN = ['{"lanes":[{"id":"a","name":"Vengeance"', "null", "[]", '"texte"'];

beforeEach(() => {
  vi.clearAllMocks();
  usePlotStore.getState().reset();
  useArcStore.setState(useArcStore.getInitialState(), true);
  useBoardStore.setState(useBoardStore.getInitialState(), true);
});

describe("documents illisibles", () => {
  it.each([...BROKEN, '{"lanes":"Vengeance"}'])("trame %s : signalée, jamais remplacée", async (data) => {
    api.getPlot.mockResolvedValue({ data });
    await usePlotStore.getState().load("p1");
    expect(usePlotStore.getState().data).toBeNull();
    expect(usePlotStore.getState().error).toContain("illisible");

    usePlotStore.getState().mutate("p1", (draft) => void (draft.lanes = []));
    await usePlotStore.getState().flush();
    expect(api.updatePlot).not.toHaveBeenCalled();
  });

  it("trame jamais enregistrée : trame neuve, comme avant", async () => {
    api.getPlot.mockResolvedValue({ data: "" });
    await usePlotStore.getState().load("p1");
    expect(usePlotStore.getState().error).toBeNull();
    expect(usePlotStore.getState().data?.lanes).toHaveLength(1);
  });

  it.each(BROKEN)("arc %s : signalé, les autres restent modifiables", async (data) => {
    api.listCharacterArcs.mockResolvedValue([
      { characterId: "lina", data },
      { characterId: "tom", data: '{"lie":"Tout s\'achète"}' },
    ]);
    await useArcStore.getState().load("p1");
    expect(useArcStore.getState().unreadable).toEqual(["lina"]);

    useArcStore.getState().update("p1", "lina", (arc) => void (arc.lie = "nouveau"));
    useArcStore.getState().update("p1", "tom", (arc) => void (arc.lie = "Rien ne s'achète"));
    await useArcStore.getState().flush();
    expect(api.saveCharacterArc.mock.calls.map((call) => call[1])).toEqual(["tom"]);
  });

  it.each(BROKEN)("planche %s : signalée, ni modifiée ni dupliquée", async (data) => {
    api.listBoards.mockResolvedValue([{ id: "b1", name: "Ambiances", data, updatedAt: "2026-01-01T00:00:00Z" }]);
    await useBoardStore.getState().load("p1");
    expect(useBoardStore.getState().boards[0].unreadable).toBe(true);

    useBoardStore.getState().update("p1", "b1", (board) => void (board.items = []));
    await useBoardStore.getState().flush();
    await expect(useBoardStore.getState().duplicate("p1", "b1", "Copie")).rejects.toThrow();
    expect(api.saveBoardItems).not.toHaveBeenCalled();
    expect(api.createBoard).not.toHaveBeenCalled();
  });
});
