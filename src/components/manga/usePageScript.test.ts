// @vitest-environment jsdom
/**
 * Page de manga enregistrée deux fois de suite (« Enregistrer » et
 * l'enregistrement automatique ensemble) : une seule version de chaque case,
 * rien dans la corbeille.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import { emptyPanel, type DraftPanel } from "@/lib/manga";
import type { PageScript, PageScriptInput } from "@/types";
import { usePageScript } from "./usePageScript";

vi.mock("@/lib/api", () => ({ api: { getPageScript: vi.fn(), savePageScript: vi.fn() } }));

/** Moteur : une case absente de l'envoi part à la corbeille, une case sans identifiant est créée. */
let stored: Record<string, PageScript>;
let trash: string[];
let created: number;
let fail: boolean;

beforeEach(() => {
  const empty = () => ({ page: { rhythm: null, pageTurn: false }, panels: [] }) as unknown as PageScript;
  stored = { p1: empty(), p2: empty() };
  trash = [];
  created = 0;
  fail = false;
  vi.mocked(api.getPageScript).mockImplementation(async (_, pageId) => structuredClone(stored[pageId]));
  vi.mocked(api.savePageScript)
    .mockReset()
    .mockImplementation(async (_, pageId, input: PageScriptInput) => {
      await new Promise((done) => setTimeout(done, 20));
      if (fail) throw new Error("disque plein");
      const known = stored[pageId].panels;
      trash.push(...known.filter((p) => !input.panels.some((sent) => sent.id === p.id)).map((p) => p.action));
      const panels = input.panels.map((p) => ({
        ...p,
        id: known.some((k) => k.id === p.id) ? p.id : `case-${++created}`,
        texts: p.texts.map((text) => ({ ...text, id: text.id ?? `texte-${++created}` })),
      }));
      stored[pageId] = { ...stored[pageId], panels } as unknown as PageScript;
      return structuredClone(stored[pageId]);
    });
});

const panel = (action: string): DraftPanel => ({ ...emptyPanel(), action });

async function open() {
  const view = renderHook(({ pageId }) => usePageScript("projet", pageId, true), { initialProps: { pageId: "p1" } });
  await waitFor(() => expect(view.result.current.draft).not.toBeNull());
  return view;
}

const add = (view: Awaited<ReturnType<typeof open>>, action: string) =>
  act(() => view.result.current.setDraft((d) => d && { ...d, panels: [...d.panels, panel(action)] }));

test("deux enregistrements en même temps : une seule case, rien à la corbeille", async () => {
  const view = await open();
  add(view, "Le train part");
  await act(async () => {
    const [first, second] = await Promise.all([view.result.current.save("Page 1"), view.result.current.save("Page 1")]);
    expect(second).toEqual(first);
  });
  expect(trash).toEqual([]);
  expect(stored.p1.panels.map((p) => p.action)).toEqual(["Le train part"]);
  expect(api.savePageScript).toHaveBeenCalledTimes(1);
  expect(view.result.current.dirty).toBe(false);
});

test("page modifiée pendant l'enregistrement : la suite part après, avec les cases déjà créées", async () => {
  const view = await open();
  add(view, "Le train part");
  let first!: Promise<unknown>;
  act(() => void (first = view.result.current.save("Page 1")));
  add(view, "Elle court");
  await act(async () => void (await Promise.all([first, view.result.current.save("Page 1")])));
  expect(trash).toEqual([]);
  expect(stored.p1.panels.map((p) => p.action)).toEqual(["Le train part", "Elle court"]);
  expect(view.result.current.draft!.panels.map((p) => p.id)).toEqual(stored.p1.panels.map((p) => p.id));
  expect(view.result.current.dirty).toBe(false);
});

test("un enregistrement refusé n'empêche pas le suivant", async () => {
  const view = await open();
  add(view, "Le train part");
  fail = true;
  await act(async () => void (await expect(view.result.current.save("Page 1")).rejects.toThrow("disque plein")));
  expect(view.result.current.dirty).toBe(true);
  fail = false;
  await act(async () => void (await view.result.current.save("Page 1")));
  expect(stored.p1.panels).toHaveLength(1);
  expect(trash).toEqual([]);
});

test("autre page ouverte pendant l'enregistrement : chaque page garde ses cases", async () => {
  const view = await open();
  add(view, "Le train part");
  let first!: Promise<unknown>;
  act(() => void (first = view.result.current.save("Page 1")));
  view.rerender({ pageId: "p2" });
  await act(async () => void (await first));
  await waitFor(() => expect(view.result.current.draft).not.toBeNull());
  expect(view.result.current.draft!.panels).toEqual([]);
  expect(view.result.current.dirty).toBe(false);
  expect(stored.p1.panels).toHaveLength(1);
  expect(stored.p2.panels).toEqual([]);
});
