// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SkeletonCardGrid, SkeletonTree } from "./skeleton";

afterEach(cleanup);

describe("Squelettes de chargement", () => {
  it("annoncent le chargement une seule fois, les blocs gris restent muets", () => {
    render(<SkeletonCardGrid label="Chargement des personnages…" count={3} />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-label")).toBe("Chargement des personnages…");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.className).toContain("loading-delayed");
    const blocks = status.querySelectorAll("[data-slot='skeleton']");
    expect(blocks.length).toBeGreaterThan(3);
    blocks.forEach((block) => expect(block.getAttribute("aria-hidden")).toBe("true"));
  });

  it("donnent le même rendu d'une fois à l'autre", () => {
    const first = render(<SkeletonTree label="Chargement…" />).container.innerHTML;
    cleanup();
    expect(render(<SkeletonTree label="Chargement…" />).container.innerHTML).toBe(first);
  });
});
