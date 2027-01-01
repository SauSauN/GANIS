// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StickyNote, StickyUpdate } from "@/types";

const updateStickyNote = vi.fn<(projectId: string, id: string, input: StickyUpdate) => Promise<StickyNote>>();
const raiseStickyNote = vi.fn<(projectId: string, id: string) => Promise<StickyNote>>();

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: {
    updateStickyNote: (projectId: string, id: string, input: StickyUpdate) => updateStickyNote(projectId, id, input),
    raiseStickyNote: (projectId: string, id: string) => raiseStickyNote(projectId, id),
  },
}));

import { ApiError } from "@/lib/api";
import { useUnsavedStore } from "@/lib/unsavedChanges";
import { useNoteStore } from "@/stores/noteStore";

const sticky = (over: Partial<StickyNote> = {}): StickyNote => ({
  id: "s1",
  text: "",
  color: "yellow",
  x: 0,
  y: 0,
  width: 200,
  height: 180,
  z: 1,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

const shown = () => useNoteStore.getState().stickies.find((item) => item.id === "s1")!;
const signalled = () => Object.values(useUnsavedStore.getState().entries).map((entry) => entry.label);

describe("post-it", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    updateStickyNote.mockReset();
    raiseStickyNote.mockReset();
    useNoteStore.setState({ projectId: "p1", stickies: [sticky(), sticky({ id: "s2", z: 2 })], stickiesLoaded: true });
  });

  afterEach(async () => {
    updateStickyNote.mockImplementation(async (_p, id, input) => sticky({ id, ...input }));
    await useNoteStore.getState().flushStickies();
    useNoteStore.getState().reset();
    vi.useRealTimers();
  });

  it("le texte tapé est signalé, puis enregistré 600 ms après la dernière frappe", async () => {
    updateStickyNote.mockImplementation(async (_p, id, input) => sticky({ id, ...input }));
    useNoteStore.getState().typeSticky("p1", "s1", "Une i");
    useNoteStore.getState().typeSticky("p1", "s1", "Une idée");
    expect(signalled()).toEqual(["Post-it"]);
    await vi.advanceTimersByTimeAsync(600);
    expect(updateStickyNote.mock.calls).toEqual([["p1", "s1", { text: "Une idée" }]]);
    expect(signalled()).toEqual([]);
    expect(shown().text).toBe("Une idée");
  });

  it("un texte refusé reste en attente, même mur quitté, et repart tout seul", async () => {
    updateStickyNote.mockRejectedValueOnce(new ApiError("DATABASE", "disque plein"));
    useNoteStore.getState().typeSticky("p1", "s1", "Une idée");
    expect(await useNoteStore.getState().flushStickies()).toBe(false);
    useNoteStore.getState().reset();
    expect(useNoteStore.getState().typedText("p1", "s1")).toBe("Une idée");
    updateStickyNote.mockImplementation(async (_p, id, input) => sticky({ id, ...input }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(updateStickyNote).toHaveBeenLastCalledWith("p1", "s1", { text: "Une idée" });
    expect(useNoteStore.getState().typedText("p1", "s1")).toBeUndefined();
  });

  it("la réponse tardive d'une mise au premier plan ne ramène pas l'ancien texte", async () => {
    let answerRaise!: (note: StickyNote) => void;
    raiseStickyNote.mockReturnValue(new Promise((resolve) => (answerRaise = resolve)));
    updateStickyNote.mockImplementation(async (_p, id, input) => sticky({ id, ...input }));

    useNoteStore.getState().typeSticky("p1", "s1", "Une idée");
    const raised = useNoteStore.getState().raiseSticky("p1", "s1");
    await useNoteStore.getState().flushStickies();
    // Lue par le moteur avant l'écriture du texte, reçue après.
    answerRaise(sticky({ text: "", z: 3 }));
    await raised;

    expect(shown()).toMatchObject({ text: "Une idée", z: 3 });
  });
});
