import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { fileNameOf, notifySaved, notifySaveFailed } from "@/lib/notify";
import { useToastStore } from "@/stores/toastStore";

describe("fileNameOf", () => {
  it("garde le nom du fichier d'un chemin Windows ou Unix", () => {
    expect(fileNameOf("C:\\Users\\moi\\Documents\\Chapitre 1.docx")).toBe("Chapitre 1.docx");
    expect(fileNameOf("/home/moi/Hanaori.ganix")).toBe("Hanaori.ganix");
    expect(fileNameOf("image.png")).toBe("image.png");
  });
});

describe("notifySaveFailed", () => {
  const shown = () => useToastStore.getState().toasts;
  beforeEach(() => useToastStore.getState().clear());

  it("propose « Réessayer » pour un échec passager, et le message part ensuite", async () => {
    const retry = vi.fn().mockResolvedValue(true);
    notifySaveFailed(new ApiError("DATABASE", "database is locked"), "note:1", retry);
    await shown()[0].action?.run();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(shown()).toHaveLength(0);
  });

  it("nouvel échec ou réussite pendant « Réessayer » : ce message-là reste", async () => {
    const fail = (): void => notifySaveFailed(new ApiError("IO", "disk full"), "note:1", async () => fail());
    fail();
    await shown()[0].action?.run();
    expect(shown().map((item) => item.tone)).toEqual(["error"]);

    notifySaveFailed(new ApiError("IO", "disk full"), "note:1", async () => notifySaved("Enregistré", "note:1"));
    await shown()[0].action?.run();
    expect(shown().map((item) => item.tone)).toEqual(["success"]);
  });

  it("ne propose rien quand la saisie est refusée", () => {
    notifySaveFailed(new ApiError("VALIDATION", "nom vide"), "note:1", vi.fn());
    expect(shown()[0].action).toBeUndefined();
  });
});
