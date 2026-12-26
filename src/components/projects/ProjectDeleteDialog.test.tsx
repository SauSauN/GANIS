// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import type { Project } from "@/types";
import { ProjectDeleteDialog } from "./ProjectDeleteDialog";

const project = { id: "p1", name: "Partagé", visibility: "public" } as Project;
const onConfirm = vi.fn();
let root: Root;
let host: HTMLDivElement;

const confirmButton = () => [...document.querySelectorAll("button")].find((item) => item.textContent === "Mettre à la corbeille")!;
const show = (value: Project) => act(async () => root.render(<ProjectDeleteDialog project={value} busy={false} onCancel={vi.fn()} onConfirm={onConfirm} />));

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>("[role=alertdialog] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  onConfirm.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("mettre un projet à la corbeille", () => {
  it("public : prévient que les autres le perdent, et demande son nom", async () => {
    await show(project);
    expect(document.body.textContent).toContain("toutes les personnes qui utilisent GANIS sur cet ordinateur");
    expect(confirmButton().disabled).toBe(true);
    await type("Autre");
    expect(confirmButton().disabled).toBe(true);
    await type("partagé");
    await act(async () => confirmButton().click());
    expect(onConfirm).toHaveBeenCalledWith("partagé");
  });

  it("privé : une simple confirmation, comme avant", async () => {
    await show({ ...project, visibility: "private" });
    expect(document.querySelector("[role=alertdialog] input")).toBeNull();
    await act(async () => confirmButton().click());
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });
});
