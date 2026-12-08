// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@/i18n";
import { PageTitleWithInfo } from "./TitleWithInfo";

afterEach(cleanup);

describe("titre d'une page de paramètres", () => {
  it("a la taille des titres de cartes et cache l'explication derrière un « i »", () => {
    render(<PageTitleWithInfo info="Explication de la page">Apparence</PageTitleWithInfo>);
    const heading = screen.getByRole("heading", { level: 1, name: "Apparence" });
    expect(heading.className).toContain("text-base");
    expect(screen.queryByText("Explication de la page")).toBeNull();
    expect(screen.getByRole("button")).toBeTruthy();
  });
});
