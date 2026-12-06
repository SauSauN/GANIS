import { describe, expect, it } from "vitest";
import { fileNameOf } from "@/lib/notify";

describe("fileNameOf", () => {
  it("garde le nom du fichier d'un chemin Windows ou Unix", () => {
    expect(fileNameOf("C:\\Users\\moi\\Documents\\Chapitre 1.docx")).toBe("Chapitre 1.docx");
    expect(fileNameOf("/home/moi/Hanaori.ganix")).toBe("Hanaori.ganix");
    expect(fileNameOf("image.png")).toBe("image.png");
  });
});
