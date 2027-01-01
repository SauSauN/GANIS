// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
let failing = false;
let trashed: string | undefined;

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    listBoards: vi.fn(async () => [{ id: "b1", name: "Ambiances", data: stored.get("b1") ?? "", updatedAt: "2026-01-01T00:00:00Z" }]),
    saveBoardItems: vi.fn(async (_projectId: string, id: string, data: string) => {
      if (failing) throw new Error("stockage indisponible");
      stored.set(id, data);
      return "2026-01-01T00:00:01Z";
    }),
    deleteBoard: vi.fn(async (_projectId: string, id: string) => {
      // La corbeille garde ce qui est enregistré à cet instant.
      trashed = stored.get(id);
      return "t1";
    }),
    restoreTrash: vi.fn(async () => ({ id: "t1", kind: "board", itemId: "b1", label: "Ambiances", deletedAt: "2026-01-01T00:00:02Z" })),
  },
}));

import { useBoardStore, unsentBoards } from "@/stores/boardStore";
import { useUnsavedStore } from "@/lib/unsavedChanges";
import { useToastStore } from "@/stores/toastStore";

const board = () => useBoardStore.getState().boards.find((b) => b.id === "b1");
const cardCount = (data: string | undefined) => (data ? (JSON.parse(data).items?.length ?? 0) : 0);

describe("planches : une écriture échouée n'est pas oubliée", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    stored.clear();
    failing = false;
    useBoardStore.setState(useBoardStore.getInitialState(), true);
    await useBoardStore.getState().load("p1");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("garde la modification, la signale et la réécrit une fois le stockage revenu", async () => {
    useBoardStore.getState().update("p1", "b1", (data) => {
      data.items.push({ id: "c1", kind: "note", x: 40, y: 40, w: 200, z: 1, rot: 0, imageId: null, text: "idée", by: "", colors: [] });
    });
    expect(useUnsavedStore.getState().entries["board:p1\u0000b1"]).toBeDefined();

    failing = true;
    await vi.advanceTimersByTimeAsync(700);
    expect(unsentBoards("p1")).toEqual(["b1"]);
    expect(await useBoardStore.getState().flush()).toBe(false);
    expect(cardCount(stored.get("b1"))).toBe(0);

    // Stockage rétabli : la nouvelle tentative envoie bien la carte.
    failing = false;
    expect(await useBoardStore.getState().flush()).toBe(true);
    expect(unsentBoards("p1")).toEqual([]);
    expect(useUnsavedStore.getState().entries["board:p1\u0000b1"]).toBeUndefined();
    expect(cardCount(stored.get("b1"))).toBe(1);

    // Réouverture du projet : la carte est là.
    useBoardStore.setState(useBoardStore.getInitialState(), true);
    await useBoardStore.getState().load("p1");
    expect(board()?.data.items.length).toBe(1);
  });

  it("réessaie tout seul après un échec", async () => {
    useBoardStore.getState().update("p1", "b1", (data) => {
      data.items.push({ id: "c2", kind: "note", x: 40, y: 40, w: 200, z: 1, rot: 0, imageId: null, text: "autre", by: "", colors: [] });
    });
    failing = true;
    await vi.advanceTimersByTimeAsync(700);
    failing = false;
    await vi.advanceTimersByTimeAsync(5100);
    expect(unsentBoards("p1")).toEqual([]);
    expect(cardCount(stored.get("b1"))).toBe(1);
  });
});

describe("planche supprimée", () => {
  beforeEach(async () => {
    stored.clear();
    failing = false;
    trashed = undefined;
    useBoardStore.setState(useBoardStore.getInitialState(), true);
    useToastStore.getState().clear();
    await useBoardStore.getState().load("p1");
  });

  it("part à la corbeille avec le dernier geste, et « Annuler » la ramène", async () => {
    useBoardStore.getState().update("p1", "b1", (data) => {
      data.items.push({ id: "c1", kind: "note", x: 40, y: 40, w: 200, z: 1, rot: 0, imageId: null, text: "idée", by: "", colors: [] });
    });
    await useBoardStore.getState().remove("p1", "b1");

    expect(cardCount(trashed)).toBe(1);
    expect(board()).toBeUndefined();
    expect(unsentBoards("p1")).toEqual([]);
    const [notice] = useToastStore.getState().toasts;
    expect(notice.message).toBe("Planche « Ambiances » supprimée.");

    await notice.action!.run();
    expect(board()?.data.items).toHaveLength(1);
  });
});
