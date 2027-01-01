// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

const api = vi.hoisted(() => ({ setProjectVisibility: vi.fn() }));
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, ...api } };
});

import { useAuthStore } from "@/stores/authStore";
import { useToastStore } from "@/stores/toastStore";
import type { Project } from "@/types";
import { VisibilityCard } from "./VisibilityCard";

const project: Project = {
  id: "p1",
  name: "Partagé",
  description: "",
  type: "novel",
  status: "preparing",
  isFavorite: false,
  isArchived: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  lastOpenedAt: null,
  visibility: "public",
  deletedAt: null,
};

let root: Root;
let host: HTMLDivElement;

const button = (name: string) => [...document.querySelectorAll("button")].filter((item) => item.textContent?.includes(name)).pop()!;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  useToastStore.getState().clear();
  useAuthStore.setState({ user: { id: "u1", username: "alice" } as never });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <VisibilityCard project={project} cardClass="" cardHeaderClass="" />
      </MemoryRouter>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

/** « Rendre privé », nom retapé, puis confirmation. */
async function makePrivate() {
  await act(async () => button("Rendre privé").click());
  expect(document.body.textContent).toContain("Ses copies de sécurité actuelles ne pourront plus être restaurées");
  const input = document.querySelector<HTMLInputElement>("[role=alertdialog] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Partagé");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Rendre privé").click());
  expect(api.setProjectVisibility).toHaveBeenCalledWith("p1", "private", "Partagé");
  return useToastStore.getState().toasts.map(({ tone, message }) => ({ tone, message }));
}

describe("rendre un projet privé", () => {
  it("prévient pour les anciennes copies, puis annonce la réussite", async () => {
    api.setProjectVisibility.mockResolvedValue({ project: { ...project, visibility: "private" }, backupFailed: false });
    expect(await makePrivate()).toEqual([{ tone: "success", message: "« Partagé » est maintenant privé." }]);
  });

  it("dit clairement que la nouvelle copie a échoué", async () => {
    api.setProjectVisibility.mockResolvedValue({ project: { ...project, visibility: "private" }, backupFailed: true });
    const toasts = await makePrivate();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].tone).toBe("error");
    expect(toasts[0].message).toContain("sa nouvelle copie de sécurité a échoué");
  });
});
