// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SkeletonLine, SkeletonSheet, SkeletonTree } from "./skeleton";

afterEach(cleanup);

describe("Squelettes de chargement", () => {
  it("annoncent le chargement une seule fois, les blocs gris restent muets", () => {
    render(<SkeletonSheet label="Chargement de la fiche…" />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-label")).toBe("Chargement de la fiche…");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.className).toContain("loading-delayed");
    const blocks = status.querySelectorAll("[data-slot='skeleton']");
    expect(blocks.length).toBeGreaterThan(3);
    blocks.forEach((block) => expect(block.getAttribute("aria-hidden")).toBe("true"));
  });

  it("donnent le même rendu d'une fois à l'autre", () => {
    const first = render(<SkeletonTree label="Chargement…" tree />).container.innerHTML;
    cleanup();
    expect(render(<SkeletonTree label="Chargement…" tree />).container.innerHTML).toBe(first);
  });

  it("une ligne garde la hauteur de la vraie ligne de texte (taille de police donnée)", () => {
    const { container } = render(<SkeletonLine className="text-lg" width="w-1/2" />);
    const line = container.firstElementChild as HTMLElement;
    // Un caractère invisible donne à la ligne sa vraie hauteur ; la barre, elle, est muette.
    expect(line.textContent).toBe("​");
    expect(line.className).toContain("text-lg");
    expect(line.getAttribute("aria-hidden")).toBe("true");
  });
});
