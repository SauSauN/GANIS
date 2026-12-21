// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { api } from "@/lib/api";
import type { OpenedData, SheetCatalog } from "@/lib/ganixpkgData";
import type { Project } from "@/types";
import { GanixDataExportDialog } from "./GanixDataExportDialog";
import { GanixDataImportDialog } from "./GanixDataImportDialog";

const project = { id: "p1", name: "Série", type: "novel" } as unknown as Project;
const catalog: SheetCatalog = {
  sheets: [
    { kind: "character", id: "c1", name: "Léa" },
    { kind: "character", id: "c2", name: "Kai" },
    { kind: "item", id: "i1", name: "Sabre" },
  ],
  links: [{ from: { kind: "character", id: "c1" }, to: { kind: "item", id: "i1" } }],
};
const data: OpenedData = {
  token: "jeton",
  catalog,
  info: {
    id: "x",
    name: "Mon manga — données",
    description: "",
    author: null,
    createdAt: "2026-01-01T00:00:00Z",
    createdWith: "1.0.0",
    sourceProjectType: "manga",
  },
};

const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => vi.spyOn(api, "listPackageSheets").mockResolvedValue(catalog));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("export de données", () => {
  it("rien n'est coché au départ ; une fiche liée oubliée se coche en un clic", async () => {
    const exportSheets = vi.spyOn(api, "exportSheets").mockResolvedValue({
      path: "C:\\x\\Mon manga.ganixpkg",
      report: { sheets: 2, images: 0, linksLeftOut: 0, skipped: 0 },
    });
    const onClose = vi.fn();
    render(<GanixDataExportDialog project={project} onClose={onClose} />);
    await screen.findByRole("checkbox", { name: /Léa/ });

    expect(button(/^Enregistrer le paquet|^Save package/).disabled).toBe(true);
    fireEvent.click(box(/Léa/));
    expect(box(/Sabre/).checked).toBe(false);
    fireEvent.click(button(/La cocher aussi|Tick it too/));
    expect(box(/Sabre/).checked).toBe(true);

    fireEvent.click(button(/^Enregistrer le paquet|^Save package/));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(exportSheets.mock.calls[0][0]).toBe("p1");
    expect(exportSheets.mock.calls[0][1].sheets).toEqual([
      { kind: "character", id: "c1" },
      { kind: "item", id: "i1" },
    ]);
  });
});

describe("import de données", () => {
  it("décoche les noms déjà présents et n'ajoute que les fiches cochées", async () => {
    vi.spyOn(api, "listPackageSheets").mockResolvedValue({ sheets: [{ kind: "character", id: "z", name: "lea" }], links: [] });
    const report = { sheets: catalog.sheets.slice(1), linksLeftOut: 1, modulesEnabled: ["item" as const], powersEnabled: false };
    const importSheets = vi.spyOn(api, "importSheets").mockResolvedValue(report);
    const onImported = vi.fn();
    const onClose = vi.fn();
    render(<GanixDataImportDialog project={project} data={data} onClose={onClose} onImported={onImported} />);
    await screen.findByRole("checkbox", { name: /Léa/ });

    expect(box(/Léa/).checked).toBe(false);
    expect(box(/Kai/).checked && box(/Sabre/).checked).toBe(true);
    fireEvent.click(button(/Ajouter au projet|Add to the project/));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(importSheets).toHaveBeenCalledWith("p1", "jeton", [
      { kind: "character", id: "c2" },
      { kind: "item", id: "i1" },
    ]);
    expect(onImported).toHaveBeenCalledWith(report);
  });

  it("en cas d'échec, la fenêtre reste ouverte et dit que rien n'a été ajouté", async () => {
    vi.spyOn(api, "listPackageSheets").mockResolvedValue({ sheets: [], links: [] });
    vi.spyOn(api, "importSheets").mockRejectedValue(new Error("non"));
    const onImported = vi.fn();
    const onClose = vi.fn();
    render(<GanixDataImportDialog project={project} data={data} onClose={onClose} onImported={onImported} />);
    await screen.findByRole("checkbox", { name: /Léa/ });
    fireEvent.click(button(/Ajouter au projet|Add to the project/));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Rien n'a été ajouté|Nothing was added/);
    expect(onClose).not.toHaveBeenCalled();
    expect(onImported).not.toHaveBeenCalled();
  });
});
