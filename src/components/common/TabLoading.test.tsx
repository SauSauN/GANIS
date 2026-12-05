// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TabLoading } from "./TabLoading";

afterEach(cleanup);

describe("TabLoading", () => {
  it("s'affiche dans le conteneur de l'onglet, hors de ce qui défile", () => {
    render(
      <div data-testid="panel" data-workspace-tab="">
        <main>
          <div className="overflow-y-auto">
            <TabLoading label="Chargement des notes…" />
          </div>
        </main>
      </div>,
    );
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Chargement des notes…");
    expect(status.parentElement).toBe(screen.getByTestId("panel"));
  });

  it("hors d'un onglet, reste à sa place", () => {
    render(
      <div data-testid="place">
        <TabLoading label="Chargement…" />
      </div>,
    );
    expect(screen.getByRole("status").parentElement).toBe(screen.getByTestId("place"));
  });
});
