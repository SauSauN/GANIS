import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock("@tauri-apps/api/core", async (original) => ({ ...(await original<object>()), invoke }));
vi.mock("@tauri-apps/api/event", async (original) => ({ ...(await original<object>()), listen }));

import { useUnsavedStore } from "@/lib/unsavedChanges";
import { useUpdateStore } from "@/stores/updateStore";

const state = () => useUpdateStore.getState();
const installs = () => invoke.mock.calls.filter(([command]) => command === "install_update").length;
const settle = async () => {};
let progress: (payload: unknown) => void;
const stop = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  invoke.mockResolvedValue(false);
  listen.mockImplementation(async (_event: string, handler: (event: { payload: unknown }) => void) => {
    progress = (payload) => handler({ payload });
    return stop;
  });
  useUnsavedStore.setState({ entries: {}, pending: null });
  useUpdateStore.setState({ phase: "idle", error: null, percent: null });
});

describe("installation d'une mise à jour", () => {
  it("n'installe rien sans confirmation", async () => {
    await state().start(settle);
    expect(installs()).toBe(0);
    state().propose("1.1.0", "https://example.test");
    expect(state()).toMatchObject({ phase: "confirm", version: "1.1.0" });
    expect(installs()).toBe(0);
  });

  it("écrit la saisie en cours avant de demander l'installation", async () => {
    const order: string[] = [];
    invoke.mockImplementation(async (command: string) => (order.push(command), false));
    state().propose("1.1.0", "u");
    await state().start(async () => void order.push("saisie"));
    await vi.waitFor(() => expect(order).toEqual(["saisie", "install_update"]));
    await vi.waitFor(() => expect(state().phase).toBe("idle"));
    expect(stop).toHaveBeenCalledOnce();
  });

  it("attend la réponse pour un texte non enregistré, et « Annuler » n'installe rien", async () => {
    useUnsavedStore.getState().register("a", { label: "Synopsis", save: async () => false });
    state().propose("1.1.0", "u");
    await state().start(settle);
    expect(useUnsavedStore.getState().pending?.kind).toBe("quit");
    useUnsavedStore.getState().clearPending();
    expect(installs()).toBe(0);
    expect(state().phase).toBe("idle");
  });

  it("suit l'avancement, puis affiche l'échec du moteur", async () => {
    let refuse: (reason: unknown) => void = () => {};
    invoke.mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
    state().propose("1.1.0", "u");
    await state().start(settle);
    await vi.waitFor(() => expect(installs()).toBe(1));
    progress({ step: "download", percent: 42 });
    expect(state()).toMatchObject({ phase: "download", percent: 42 });
    refuse({ code: "IO", message: "secours", key: "update.projectBackup", params: { name: "Roman du phare" } });
    await vi.waitFor(() => expect(state().phase).toBe("failed"));
    expect(state().error).toContain("Roman du phare");
  });
});
