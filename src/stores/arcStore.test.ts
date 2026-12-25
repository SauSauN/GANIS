// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
let failure: Error | null = null;

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    listCharacterArcs: vi.fn(async () => [...stored].map(([characterId, data]) => ({ characterId, data }))),
    saveCharacterArc: vi.fn(async (_projectId: string, characterId: string, data: string) => {
      if (failure) throw failure;
      stored.set(characterId, data);
    }),
  },
}));

import { ApiError } from "@/lib/api";
import { useArcStore } from "@/stores/arcStore";
import { useToastStore } from "@/stores/toastStore";
import { discardEntries, useUnsavedStore } from "@/lib/unsavedChanges";

const store = () => useArcStore.getState();
const waiting = () => Object.keys(useUnsavedStore.getState().entries);
const write = (characterId: string, lie: string) =>
  store().update("p1", characterId, (arc) => {
    arc.lie = lie;
  });
const savedLie = (characterId: string) => (stored.has(characterId) ? JSON.parse(stored.get(characterId)!).lie : null);

describe("arcs : aucun texte n'est perdu", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    stored.clear();
    failure = null;
    useToastStore.getState().clear();
    useUnsavedStore.setState({ entries: {}, pending: null });
    useArcStore.setState(useArcStore.getInitialState(), true);
    await store().load("p1");
  });

  afterEach(async () => {
    discardEntries(waiting());
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it("signale chaque personnage, jusqu'à l'écriture de son arc", async () => {
    write("lina", "Je suis seule");
    write("tom", "Tout s'achète");
    expect(waiting()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(700);
    expect(waiting()).toEqual([]);
    expect([savedLie("lina"), savedLie("tom")]).toEqual(["Je suis seule", "Tout s'achète"]);
  });

  it("garde un texte refusé, le montre au retour et réessaie seul", async () => {
    failure = new Error("stockage indisponible");
    write("lina", "Je suis seule");
    await vi.advanceTimersByTimeAsync(700);
    expect(waiting()).toHaveLength(1);

    // Autre projet, puis retour : le texte pas encore écrit est toujours là.
    await store().load("p2");
    await store().load("p1");
    expect(store().arcs.lina?.lie).toBe("Je suis seule");

    failure = null;
    await vi.advanceTimersByTimeAsync(5100);
    expect(waiting()).toEqual([]);
    expect(savedLie("lina")).toBe("Je suis seule");
  });

  it("un personnage supprimé entre-temps n'est pas réessayé sans fin", async () => {
    failure = new ApiError("NOT_FOUND", "Personnage introuvable.");
    write("lina", "Je suis seule");
    await vi.advanceTimersByTimeAsync(700);
    expect(waiting()).toEqual([]);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });
});
