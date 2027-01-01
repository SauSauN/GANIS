import { describe, expect, it } from "vitest";
import { alreadyInProject, groupSheets, linkedButUnselected, selectedRefs, sheetKey, type SheetCatalog, type SheetChoice } from "./ganixpkgData";

const lea: SheetChoice = { kind: "character", id: "c1", name: "Léa MARTIN" };
const kai: SheetChoice = { kind: "character", id: "c2", name: "Kai" };
const tower: SheetChoice = { kind: "location", id: "l1", name: "Tour" };
const sword: SheetChoice = { kind: "item", id: "i1", name: "Épée" };
const catalog: SheetCatalog = {
  sheets: [lea, kai, tower, sword],
  links: [
    { from: lea, to: kai },
    { from: tower, to: lea },
    { from: lea, to: kai },
  ],
};

describe("paquets de données .ganixpkg", () => {
  it("range les fiches par module et cherche sans accents", () => {
    expect(groupSheets(catalog.sheets).map((group) => [group.kind, group.sheets.length])).toEqual([
      ["character", 2],
      ["location", 1],
      ["item", 1],
    ]);
    expect(groupSheets(catalog.sheets, "epee")).toEqual([{ kind: "item", sheets: [sword] }]);
    expect(groupSheets(catalog.sheets, "zzz")).toEqual([]);
  });

  it("signale une fois chaque fiche liée mais non cochée, dans les deux sens", () => {
    expect(linkedButUnselected(catalog, new Set([sheetKey(lea)]))).toEqual([kai, tower]);
    expect(linkedButUnselected(catalog, new Set([lea, kai, tower].map(sheetKey)))).toEqual([]);
    expect(linkedButUnselected(catalog, new Set())).toEqual([]);
  });

  it("reconnaît un nom déjà présent dans le même module seulement", () => {
    const project: SheetChoice[] = [
      { kind: "character", id: "x", name: "lea martin" },
      { kind: "location", id: "y", name: "Kai" },
    ];
    expect([...alreadyInProject(catalog.sheets, project)]).toEqual(["character:c1"]);
  });

  it("n'envoie que la sorte et l'identifiant des fiches cochées", () => {
    expect(selectedRefs(catalog, new Set([sheetKey(sword), sheetKey(lea)]))).toEqual([
      { kind: "character", id: "c1" },
      { kind: "item", id: "i1" },
    ]);
  });
});
