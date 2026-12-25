// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { ProjectCard } from "@/components/projects/ProjectCard";
import type { Project } from "@/types";

const project: Project = {
  id: "1a2b3c4d-0000",
  name: "Projet 1a2b3c4d",
  description: "",
  type: "novel",
  status: "preparing",
  isFavorite: false,
  isArchived: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  lastOpenedAt: null,
  visibility: "private",
  deletedAt: null,
};

let root: Root;
let host: HTMLDivElement;

function show(damage?: Project["damage"]) {
  const nothing = vi.fn();
  act(() =>
    root.render(
      <ProjectCard
        project={{ ...project, damage }}
        onOpen={nothing}
        onToggleFavorite={nothing}
        onToggleArchive={nothing}
        onEdit={nothing}
        onDuplicate={nothing}
        onDelete={nothing}
      />,
    ),
  );
  return host.textContent ?? "";
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("carte d'un projet abîmé", () => {
  it("dit que le contenu s'ouvre encore quand seul le nom est illisible", () => {
    const text = show("details");
    expect(text).toContain("Projet 1a2b3c4d");
    expect(text).toContain("Son contenu s'ouvre normalement");
  });

  it("dit que le projet ne peut pas s'ouvrir quand sa clé est illisible", () => {
    expect(show("key")).toContain("La clé de ce projet est illisible");
  });

  it("ne change rien pour un projet intact", () => {
    const text = show();
    expect(text).toContain("Aucune description.");
    expect(text).not.toContain("Abîmé");
  });
});
