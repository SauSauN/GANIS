import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast, useToastStore } from "@/stores/toastStore";

const shown = () => useToastStore.getState().toasts;
const retry = (run: () => void) => ({ label: "Réessayer", run });

beforeEach(() => useToastStore.getState().clear());

describe("erreurs identiques", () => {
  it("un échec répété ne s'empile pas, même sans clé", () => {
    for (let i = 0; i < 3; i++) toast({ tone: "error", message: "Disque plein." });
    expect(shown()).toHaveLength(1);
  });

  it("deux sources, même échec : un message, « Réessayer » relance les deux, une fois chacune", async () => {
    const plot = vi.fn();
    const arcs = vi.fn();
    toast({ tone: "error", message: "Disque plein.", key: "plot", action: retry(plot) });
    toast({ tone: "error", message: "Disque plein.", key: "arcs", action: retry(arcs) });
    toast({ tone: "error", message: "Disque plein.", key: "plot", action: retry(plot) });
    expect(shown()).toHaveLength(1);

    await shown()[0].action?.run();
    expect(plot).toHaveBeenCalledTimes(1);
    expect(arcs).toHaveBeenCalledTimes(1);
  });

  it("le même échec garde le « Réessayer » d'une autre source", async () => {
    const plot = vi.fn();
    toast({ tone: "error", message: "Disque plein.", key: "plot", action: retry(plot) });
    toast({ tone: "error", message: "Disque plein." });
    expect(shown()).toHaveLength(1);
    await shown()[0].action?.run();
    expect(plot).toHaveBeenCalledTimes(1);
  });
});

describe("messages différents", () => {
  it("restent séparés ; la même source remplace le sien", () => {
    toast({ tone: "error", message: "Disque plein.", key: "a" });
    toast({ tone: "error", message: "Nom déjà pris.", key: "b" });
    toast({ tone: "success", message: "Enregistré.", key: "a" });
    expect(shown().map((item) => item.message)).toEqual(["Enregistré.", "Nom déjà pris."]);
  });

  it("deux réussites identiques ne sont pas réunies", () => {
    toast({ tone: "success", message: "Copie faite." });
    toast({ tone: "success", message: "Copie faite." });
    expect(shown()).toHaveLength(2);
  });
});
