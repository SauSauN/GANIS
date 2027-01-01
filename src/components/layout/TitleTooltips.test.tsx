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

  // Une colonne plus haute que l'écran (courbe de tension) : bulle à la souris.
  // Un bouton : bulle au-dessus de lui, où que soit la souris.
  it.each([
    ["grande zone", new DOMRect(64, -400, 76, 2000), "284px"],
    ["bouton", new DOMRect(64, 500, 76, 30), "494px"],
  ])("%s : à côté de ce qu'on regarde", (_, box, top) => {
    render(
      <>
        <TitleTooltips />
        <button title="Aide">x</button>
      </>,
    );
    const button = screen.getByRole("button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(box);
    const at = (type: string, clientY: number) => button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", clientX: 100, clientY }));

    act(() => void at("pointerover", 520));
    act(() => void at("pointermove", 300));
    act(() => vi.advanceTimersByTime(600));
    expect(screen.getByRole("tooltip").style.top).toBe(top);
  });
});
