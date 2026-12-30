// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { ProjectFormDialog } from "./ProjectFormDialog";

const onSubmit = vi.fn();
let root: Root;
let host: HTMLDivElement;

const name = () => document.querySelector<HTMLInputElement>("#project-name")!;
const description = () => document.querySelector<HTMLTextAreaElement>("#project-description")!;
const line = (field: string) => document.querySelector(`#project-${field}-error`)!;
const submit = () => act(async () => document.querySelector<HTMLButtonElement>("button[type=submit]")!.click());

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  onSubmit.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<ProjectFormDialog open onOpenChange={vi.fn()} project={null} onSubmit={onSubmit} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("erreurs du formulaire de projet", () => {
  it("nom vide : message sous le nom, dans une ligne déjà réservée, effacé dès qu'on tape", async () => {
    const reserved = line("name");
    expect(reserved.textContent).toBe("");
    description().focus();
    await submit();
    expect(line("name")).toBe(reserved);
    expect(reserved.textContent).toBe("Le nom du projet est requis.");
    expect(name().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name());
    expect(onSubmit).not.toHaveBeenCalled();

    await type(name(), "A");
    expect(reserved.textContent).toBe("");
    expect(name().hasAttribute("aria-invalid")).toBe(false);
  });

  it("description trop longue : message sous la description", async () => {
    await type(name(), "Roman");
    await type(description(), "a".repeat(5001));
    await submit();
    expect(line("description").textContent).toContain("5000");
    expect(line("name").textContent).toBe("");
    expect(document.activeElement).toBe(description());
  });

  it("échec de l'enregistrement : message en bas, sans accuser un champ", async () => {
    onSubmit.mockRejectedValue(new Error("Disque plein"));
    await type(name(), "Roman");
    await submit();
    expect(document.body.textContent).toContain("Disque plein");
    expect(name().hasAttribute("aria-invalid")).toBe(false);
  });
});
