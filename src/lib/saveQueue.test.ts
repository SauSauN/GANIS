// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { createFieldQueue, createSaveQueue, forgetProjectSaves } from "@/lib/saveQueue";
import { useUnsavedStore } from "@/lib/unsavedChanges";

const signalled = () => Object.keys(useUnsavedStore.getState().entries);
const full = () => new ApiError("DATABASE", "disque plein");

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  forgetProjectSaves("p1");
  forgetProjectSaves("p2");
  vi.useRealTimers();
});

describe("file d'écriture", () => {
  it("une valeur changée pendant l'écriture est écrite à son tour", async () => {
    const written: string[] = [];
    let release!: () => void;
    const write = vi.fn(async (_p: string, _i: string, value: string) => {
      if (written.length === 0) await new Promise<void>((done) => (release = done));
      written.push(value);
    });
    const queue = createSaveQueue<string>({ prefix: "t1", delay: 600, write, failed: String });

    queue.push("p1", "a", "un", "A");
    await vi.advanceTimersByTimeAsync(600);
    queue.push("p1", "a", "deux", "A");
    release();
    await vi.advanceTimersByTimeAsync(0);
    // La première est écrite, la seconde reste signalée.
    expect(written).toEqual(["un"]);
    expect(signalled()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(written).toEqual(["un", "deux"]);
    expect(signalled()).toEqual([]);
  });

  it("projet restauré : ce qui attendait n'est plus jamais écrit, les autres projets si", async () => {
    let refused = true;
    const write = vi.fn(async () => {
      if (refused) throw full();
    });
    const queue = createSaveQueue<string>({ prefix: "t2", delay: 600, write, failed: String });
    queue.push("p1", "", "ancien", "Trame");
    queue.push("p2", "", "autre projet", "Trame");
    expect(await queue.flush()).toBe(false);

    forgetProjectSaves("p1");
    refused = false;
    write.mockClear();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(write.mock.calls).toEqual([["p2", "", "autre projet"]]);
    expect(signalled()).toEqual([]);
  });
});

interface Sheet {
  goal: number | null;
  status: string;
}

describe("fiche enregistrée champ par champ", () => {
  function setup() {
    const state = { sheet: { goal: null, status: "plan" } as Sheet, error: null as unknown };
    const write = vi.fn(async (_p: string, _i: string, next: Sheet) => {
      await new Promise((done) => setTimeout(done, 250));
      if (state.error) throw state.error;
      state.sheet = next;
    });
    const save = createFieldQueue<Sheet>({ prefix: "t3", current: () => state.sheet, write });
    return { state, write, save };
  }

  it("deux changements enchaînés, faits depuis la même fiche affichée, sont gardés tous les deux", async () => {
    const { state, save } = setup();
    const displayed = state.sheet;
    save("p1", "e1", displayed, { goal: 40 }, "Fiche");
    save("p1", "e1", displayed, { status: "écrit" }, "Fiche");
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.sheet).toEqual({ goal: 40, status: "écrit" });
    expect(signalled()).toEqual([]);
  });

  it("une valeur hors limites est abandonnée et ne bloque pas les autres champs", async () => {
    const { state, save } = setup();
    state.error = new ApiError("VALIDATION", "Durée invalide.");
    save("p1", "e1", state.sheet, { goal: -1 }, "Fiche");
    await vi.advanceTimersByTimeAsync(1000);
    expect(signalled()).toEqual([]);

    state.error = null;
    save("p1", "e1", state.sheet, { status: "écrit" }, "Fiche");
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.sheet).toEqual({ goal: null, status: "écrit" });
  });

  it("écriture refusée : le changement est gardé et réessayé", async () => {
    const { state, save } = setup();
    state.error = full();
    save("p1", "e1", state.sheet, { goal: 40 }, "Fiche");
    await vi.advanceTimersByTimeAsync(1000);
    expect(signalled()).toHaveLength(1);
    state.error = null;
    await vi.advanceTimersByTimeAsync(6000);
    expect(state.sheet.goal).toBe(40);
    expect(signalled()).toEqual([]);
  });
});
