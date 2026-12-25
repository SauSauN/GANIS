// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAutoSave, setAutoSave } from "@/lib/preferences";
import { discardEntries, saveAutomatic, saveEntries, useUnsavedStore } from "@/lib/unsavedChanges";

const store = () => useUnsavedStore.getState();

beforeEach(() => {
  useUnsavedStore.setState({ entries: {}, pending: null });
  localStorage.clear();
});

describe("registre", () => {
  it("enregistre et retire une entrée", () => {
    store().register("synopsis.edit", { label: "Synopsis", save: async () => true });
    expect(Object.keys(store().entries)).toEqual(["synopsis.edit"]);

    store().unregister("synopsis.edit");
    expect(store().entries).toEqual({});
  });

  it("quitte tout de suite quand rien n'est en attente", () => {
    const proceed = vi.fn();
    store().requestLeave("quit", proceed);
    expect(proceed).toHaveBeenCalledOnce();
    expect(store().pending).toBeNull();
  });

  it("met la sortie en attente quand des modifications existent", () => {
    store().register("a", { label: "A", save: async () => true });
    const proceed = vi.fn();
    store().requestLeave("leave", proceed);
    expect(proceed).not.toHaveBeenCalled();
    expect(store().pending?.kind).toBe("leave");
  });
});

describe("enregistrement groupé", () => {
  it("renvoie les éléments en échec (y compris une exception)", async () => {
    store().register("ok", { label: "OK", save: async () => true });
    store().register("ko", { label: "KO", save: async () => false });
    store().register("boom", {
      label: "Boom",
      save: async () => {
        throw new Error("x");
      },
    });

    expect(await saveEntries(["ok", "ko", "boom", "absent"])).toEqual(["ko", "boom"]);
  });

  it("abandonne les modifications", () => {
    store().register("a", { label: "A", save: async () => true });
    store().register("b", { label: "B", save: async () => true });
    discardEntries(["a"]);
    expect(Object.keys(store().entries)).toEqual(["b"]);
  });
});

describe("ce qui s'enregistre tout seul, en quittant", () => {
  afterEach(() => vi.useRealTimers());

  it("est écrit sans toucher à ce qui demande un choix", async () => {
    const manual = vi.fn(async () => true);
    store().register("synopsis", { label: "Synopsis", save: manual });
    store().register("plot:p1", {
      label: "Trame",
      automatic: true,
      save: async () => {
        store().unregister("plot:p1");
        return true;
      },
    });

    await saveAutomatic();
    expect(manual).not.toHaveBeenCalled();
    expect(Object.keys(store().entries)).toEqual(["synopsis"]);
  });

  it("reste signalé si l'écriture échoue ou ne répond pas : la question est alors posée", async () => {
    vi.useFakeTimers();
    store().register("arc:1", { label: "Arc", automatic: true, save: async () => false });
    store().register("plot:p1", { label: "Trame", automatic: true, save: () => new Promise(() => undefined) });

    let finished = false;
    void saveAutomatic().then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(2900);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(finished).toBe(true);
    expect(Object.keys(store().entries)).toEqual(["arc:1", "plot:p1"]);
  });

  it("« Ne pas enregistrer » arrête aussi les nouveaux essais", () => {
    const discard = vi.fn();
    store().register("plot:p1", { label: "Trame", automatic: true, save: async () => false, discard });
    discardEntries(["plot:p1"]);
    expect(discard).toHaveBeenCalledOnce();
    expect(store().entries).toEqual({});
  });
});

describe("préférence d'enregistrement automatique", () => {
  it("activé par défaut, 3 s", () => {
    expect(getAutoSave()).toEqual({ enabled: true, delay: 3 });
  });

  it("mémorise le choix et ignore un délai inconnu", () => {
    setAutoSave({ enabled: true, delay: 10 });
    expect(getAutoSave()).toEqual({ enabled: true, delay: 10 });

    localStorage.setItem("ganis-auto-save", JSON.stringify({ enabled: true, delay: 7 }));
    expect(getAutoSave()).toEqual({ enabled: true, delay: 3 });
  });

  it("renvoie le même objet tant que rien ne change", () => {
    setAutoSave({ enabled: true });
    expect(getAutoSave()).toBe(getAutoSave());
  });
});
