import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getFilmDetails: vi.fn(),
  setFilmDetails: vi.fn(),
  getSceneBreakdowns: vi.fn(),
  setSceneBreakdown: vi.fn(),
  getCoherenceSettings: vi.fn(),
  saveCoherenceSettings: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), api }));

import { setFacts } from "@/lib/coherence/settings";
import { EMPTY_FILM } from "@/lib/series";
import { useCoherenceStore } from "@/stores/coherenceStore";
import { useBreakdownStore, useSeriesStore } from "@/stores/seriesStore";

/*
 * Un réglage qui n'a pas pu être lu (erreur passagère ou données abîmées)
 * n'est pas un réglage vide : le premier geste ne doit rien effacer.
 */

beforeEach(() => {
  vi.clearAllMocks();
  api.setFilmDetails.mockImplementation((_, details) => Promise.resolve(details));
  api.setSceneBreakdown.mockImplementation((_, __, breakdown) => Promise.resolve(breakdown));
  api.saveCoherenceSettings.mockResolvedValue("x");
});
afterEach(() => {
  useSeriesStore.setState(useSeriesStore.getInitialState(), true);
  useBreakdownStore.setState(useBreakdownStore.getInitialState(), true);
  useCoherenceStore.setState(useCoherenceStore.getInitialState(), true);
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it("fiche du film pas lue : rien n'est écrit, puis une nouvelle lecture suffit", async () => {
  api.getFilmDetails.mockRejectedValueOnce(new Error("occupé"));
  await useSeriesStore.getState().fetchFilm("p1");
  useSeriesStore.getState().saveFilm("p1", { writer: "Lina" });
  await settle();
  expect(api.setFilmDetails).not.toHaveBeenCalled();

  api.getFilmDetails.mockResolvedValue({ ...EMPTY_FILM, logline: "Un phare" });
  await useSeriesStore.getState().fetchFilm("p1");
  useSeriesStore.getState().saveFilm("p1", { writer: "Lina" });
  await settle();
  expect(api.setFilmDetails).toHaveBeenCalledWith("p1", expect.objectContaining({ logline: "Un phare", writer: "Lina" }));
});

it("fiche du film déjà lue : une relecture en échec ne la vide pas", async () => {
  api.getFilmDetails.mockResolvedValueOnce({ ...EMPTY_FILM, logline: "Un phare" });
  await useSeriesStore.getState().fetchFilm("p1");
  api.getFilmDetails.mockRejectedValueOnce(new Error("occupé"));
  await useSeriesStore.getState().fetchFilm("p1");
  expect(useSeriesStore.getState().film?.logline).toBe("Un phare");
});

it("dépouillement pas lu : rien n'est écrit et l'échec est signalé", async () => {
  api.getSceneBreakdowns.mockRejectedValueOnce(new Error("occupé"));
  await useBreakdownStore.getState().fetch("p1");
  useBreakdownStore.getState().save("p1", "s1", { props: "Lanterne" });
  await settle();
  expect(api.setSceneBreakdown).not.toHaveBeenCalled();
  expect(useBreakdownStore.getState().error).toBeTruthy();
});

it("dépouillement abîmé : cette scène n'est pas réécrite, les autres oui", async () => {
  const empty = { extras: "", props: "", costumes: "", makeup: "", vehicles: "", effects: "", sound: "", notes: "" };
  api.getSceneBreakdowns.mockResolvedValue([{ sceneId: "s1", breakdown: empty, damaged: true }]);
  await useBreakdownStore.getState().fetch("p1");
  useBreakdownStore.getState().save("p1", "s1", { props: "Lanterne" });
  useBreakdownStore.getState().save("p1", "s2", { props: "Corde" });
  await settle();
  expect(api.setSceneBreakdown.mock.calls.map((call) => call[1])).toEqual(["s2"]);
});

it.each([
  ["pas lus", () => api.getCoherenceSettings.mockRejectedValueOnce(new Error("occupé"))],
  ["abîmés", () => api.getCoherenceSettings.mockResolvedValueOnce({ data: '{"facts":{"character:c1":{"bi', updatedAt: "x" })],
])("réglages de cohérence %s : les repères saisis ne sont pas effacés", async (_, arrange) => {
  arrange();
  const change = () => useCoherenceStore.getState().change("p1", (s) => setFacts(s, "item:i1", { unique: true }));
  const loading = useCoherenceStore.getState().load("p1");
  // Geste avant la fin de la lecture.
  change();
  await loading;
  change();
  await settle();
  expect(api.saveCoherenceSettings).not.toHaveBeenCalled();
  expect(useCoherenceStore.getState().error).toBeTruthy();

  // Revenir sur l'écran relit.
  api.getCoherenceSettings.mockResolvedValue({ data: "", updatedAt: "x" });
  await useCoherenceStore.getState().load("p1");
  change();
  await settle();
  expect(api.saveCoherenceSettings).toHaveBeenCalledTimes(1);
});
