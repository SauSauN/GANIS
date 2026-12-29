// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  listGlossaryTerms: vi.fn(),
  updateGlossaryTerm: vi.fn(),
  listCharacters: vi.fn(),
  getCharacterSettings: vi.fn(),
  listLocations: vi.fn(),
  getLocationSettings: vi.fn(),
  listWorldEntries: vi.fn(),
  getWorldSettings: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), api }));

import type { WorkspaceFeature } from "@/components/workspace/modules";
import { GlossaryView } from "@/components/workspace/views/GlossaryView";
import { useCharacterStore } from "@/stores/characterStore";
import { useGlossaryStore } from "@/stores/glossaryStore";

const term = { id: "g1", term: "Éther", definition: "", category: "", links: [{ kind: "character", id: "lina" }], createdAt: "x", updatedAt: "x" };
const settings = { detailLevel: null, lists: {}, powersEnabled: false, customTypes: [], categories: [], enabled: false };

beforeEach(() => {
  // La liste ne dessine que les lignes visibles : jsdom ne mesure rien.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(600);
  api.listGlossaryTerms.mockResolvedValue([term]);
  api.updateGlossaryTerm.mockImplementation((_, __, input) => Promise.resolve({ ...term, ...input }));
  for (const name of ["listLocations", "listWorldEntries"] as const) api[name].mockResolvedValue([]);
  for (const name of ["getCharacterSettings", "getLocationSettings", "getWorldSettings"] as const) api[name].mockResolvedValue(settings);
});
afterEach(() => {
  cleanup();
  useGlossaryStore.getState().reset();
  useCharacterStore.getState().reset();
  vi.restoreAllMocks();
});

async function editAndSave() {
  render(<GlossaryView projectId="p1" feature={{ id: "g", label: "Glossaire" } as unknown as WorkspaceFeature} onOpenFeature={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: /Modifier.*Éther/ }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.submit(dialog.querySelector("form")!);
  return dialog;
}

it("personnages pas lus : corriger un terme garde ses fiches liées", async () => {
  api.listCharacters.mockRejectedValue(new Error("occupé"));
  await editAndSave();
  await waitFor(() => expect(api.updateGlossaryTerm).toHaveBeenCalled());
  expect(api.updateGlossaryTerm.mock.calls[0][2].links).toEqual(term.links);
});

it("fiche supprimée : son lien disparaît à l'enregistrement, comme avant", async () => {
  api.listCharacters.mockResolvedValue([]);
  await waitFor(() => useCharacterStore.getState().fetchCharacters("p1"));
  await editAndSave();
  await waitFor(() => expect(api.updateGlossaryTerm).toHaveBeenCalled());
  expect(api.updateGlossaryTerm.mock.calls[0][2].links).toEqual([]);
});

it("liens abîmés : signalés dans la fenêtre du terme", async () => {
  api.listCharacters.mockResolvedValue([]);
  api.listGlossaryTerms.mockResolvedValue([{ ...term, links: [], damaged: true }]);
  const dialog = await editAndSave();
  expect(within(dialog).getByRole("alert").textContent).toMatch(/illisibles/);
});
