import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { artToZip, extensionFor, safeFileName, zipEntryName } from "@/lib/artExport";

describe("export des planches", () => {
  it("nomme les fichiers dans l'ordre, sans caractère interdit", () => {
    expect(safeFileName('p. 12 — Page 3 / "fin"')).toBe("p. 12 — Page 3 fin");
    expect(safeFileName("   ")).toBe("page");
    expect(zipEntryName(0, "Couverture", "png")).toBe("001 - Couverture.png");
    expect(zipEntryName(41, "p. 40 — Page 38", "jpg")).toBe("042 - p. 40 — Page 38.jpg");
  });

  it("garde l'extension du fichier d'origine, sinon celle de son type", () => {
    expect(extensionFor({ fileName: "planche.PSD" }, new Blob([], { type: "image/png" }))).toBe("psd");
    expect(extensionFor({}, new Blob([], { type: "image/webp" }))).toBe("webp");
    expect(extensionFor({}, new Blob([]))).toBe("bin");
  });

  it("range les dessins d'origine sans les modifier et compte les planches sans dessin", async () => {
    const { bytes, missing } = await artToZip([
      { label: "Couverture", fileName: "couv.png", load: async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }) },
      { label: "p. 1 — Page 1", load: null },
      { label: "p. 2 — Page 2", fileName: "p2.clip", load: async () => new Blob([new Uint8Array([9])]) },
    ]);
    expect(missing).toBe(1);
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files)).toEqual(["001 - Couverture.png", "003 - p. 2 — Page 2.clip"]);
    expect([...(await zip.file("001 - Couverture.png")!.async("uint8array"))]).toEqual([1, 2, 3]);
  });
});
