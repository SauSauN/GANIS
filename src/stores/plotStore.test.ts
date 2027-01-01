// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
let failing = false;
/** Écritures retenues : chacune finit quand le test le décide. */
let held: Array<() => void> | null = null;

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    getPlot: vi.fn(async (projectId: string) => ({ data: stored.get(projectId) ?? "" })),
    updatePlot: vi.fn(async (projectId: string, data: string) => {
      if (held) await new Promise<void>((done) => held?.push(done));
      if (failing) throw new Error("stockage indisponible");
      stored.set(projectId, data);
    }),
  },
}));

import { usePlotStore } from "@/stores/plotStore";
import { discardEntries, useUnsavedStore } from "@/lib/unsavedChanges";

const store = () => usePlotStore.getState();
const waiting = (projectId = "p1") => useUnsavedStore.getState().entries[`plot:${projectId}`];
const laneNames = (projectId = "p1"): string[] => JSON.parse(stored.get(projectId) ?? '{"lanes":[]}').lanes.map((lane: { name: string }) => lane.name);
const rename = (name: string, projectId = "p1") =>
  store().mutate(projectId, (draft) => {
    draft.lanes[0].name = name;
  });

describe("trame : aucun geste n'est perdu", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    stored.clear();
    failing = false;
    held = null;
    useUnsavedStore.setState({ entries: {}, pending: null });
    await store().load("p1");
  });

  afterEach(async () => {
    failing = false;
    held = null;
    discardEntries(Object.keys(useUnsavedStore.getState().entries));
    store().reset();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it("signale le geste dès qu'il est fait, jusqu'à son écriture", async () => {
    rename("Fuite");
    expect(waiting()).toBeDefined();
    await vi.advanceTimersByTimeAsync(700);
    expect(waiting()).toBeUndefined();
    expect(laneNames()).toEqual(["Fuite"]);
  });

  it("garde un geste refusé et réessaie seul", async () => {
    failing = true;
    rename("Fuite");
    await vi.advanceTimersByTimeAsync(700);
    expect(waiting()).toBeDefined();
    expect(await waiting().save()).toBe(false);

    failing = false;
    await vi.advanceTimersByTimeAsync(5100);
    expect(waiting()).toBeUndefined();
    expect(laneNames()).toEqual(["Fuite"]);
  });

  it("signale aussi Annuler et Rétablir", async () => {
    rename("Fuite");
    await vi.advanceTimersByTimeAsync(700);
    store().undo();
    expect(waiting()).toBeDefined();
    await vi.advanceTimersByTimeAsync(700);
    expect(laneNames()).not.toEqual(["Fuite"]);
    store().redo();
    expect(waiting()).toBeDefined();
    await vi.advanceTimersByTimeAsync(700);
    expect(laneNames()).toEqual(["Fuite"]);
  });

  it("quitter le projet ne perd pas un geste refusé", async () => {
    failing = true;
    rename("Fuite");
    store().reset();
    await vi.advanceTimersByTimeAsync(100);
    expect(waiting()).toBeDefined();

    // De retour dans le projet avant l'écriture : c'est bien la trame modifiée qui s'affiche.
    await store().load("p1");
    expect(store().data?.lanes[0].name).toBe("Fuite");

    failing = false;
    await vi.advanceTimersByTimeAsync(5100);
    expect(laneNames()).toEqual(["Fuite"]);
  });

  it("un geste fait pendant une écriture part ensuite, dans l'ordre", async () => {
    held = [];
    rename("Premier");
    await vi.advanceTimersByTimeAsync(700);
    rename("Second");
    await vi.advanceTimersByTimeAsync(700);
    // Une seule écriture à la fois : la seconde attend la première.
    expect(held).toHaveLength(1);

    const release = held;
    held = null;
    release.forEach((done) => done());
    await vi.advanceTimersByTimeAsync(700);
    expect(laneNames()).toEqual(["Second"]);
    expect(waiting()).toBeUndefined();
  });

  it("« Ne pas enregistrer » abandonne vraiment le geste", async () => {
    failing = true;
    rename("Fuite");
    await vi.advanceTimersByTimeAsync(700);
    discardEntries(["plot:p1"]);
    failing = false;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(stored.has("p1")).toBe(false);
  });

  it("relire la trame après la restauration d'une version oublie le geste en attente", async () => {
    failing = true;
    rename("Fuite");
    await vi.advanceTimersByTimeAsync(700);
    stored.set("p1", JSON.stringify({ lanes: [{ id: "l1", name: "Restaurée" }] }));
    failing = false;
    await store().reload("p1");
    expect(store().data?.lanes[0].name).toBe("Restaurée");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(laneNames()).toEqual(["Restaurée"]);
  });
});
