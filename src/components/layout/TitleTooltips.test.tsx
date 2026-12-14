// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TitleTooltips } from "@/components/layout/TitleTooltips";

describe("infobulles des attributs title", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("s'affichent au survol, puis rendent le title à l'élément", () => {
    render(
      <>
        <TitleTooltips />
        <button title="Fermer l'onglet">x</button>
      </>,
    );
    const button = screen.getByRole("button");

    act(() => {
      button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    });
    // Pas d'infobulle native en double pendant l'affichage.
    expect(button.hasAttribute("title")).toBe(false);
    act(() => vi.advanceTimersByTime(600));
    expect(screen.getByRole("tooltip").textContent).toBe("Fermer l'onglet");

    act(() => {
      button.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(button.getAttribute("title")).toBe("Fermer l'onglet");
  });
});
