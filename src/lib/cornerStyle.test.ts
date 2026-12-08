// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { initColorTheme, setActiveColorTheme } from "./colorTheme";
import { CORNER_STYLES, cornerRadius, getCornerStyle, initCornerStyle, setCornerStyle } from "./preferences";

const radius = () => document.documentElement.style.getPropertyValue("--radius");

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

describe("arrondi des coins", () => {
  it("arrondi léger (par défaut, en premier), prononcé, ou aucun", () => {
    expect(CORNER_STYLES).toEqual(["subtle", "rounded", "square"]);
    expect(cornerRadius("subtle")).toBe(0.25);
    expect(cornerRadius("rounded")).toBe(0.625);
    expect(cornerRadius("square")).toBe(0);
  });

  it("par défaut : arrondi léger ; ignore une valeur inconnue", () => {
    expect(getCornerStyle()).toBe("subtle");
    localStorage.setItem("ganis-corner-style", "rond");
    expect(getCornerStyle()).toBe("subtle");
    initCornerStyle();
    expect(radius()).toBe("0.25rem");
  });

  it("reprend un choix enregistré sous son ancien nom", () => {
    localStorage.setItem("ganis-corner-style", "monochrome");
    expect(getCornerStyle()).toBe("subtle");
    localStorage.setItem("ganis-corner-style", "base");
    expect(getCornerStyle()).toBe("rounded");
  });

  it("s'enregistre, s'applique et se relit au démarrage", () => {
    setCornerStyle("square");
    expect(getCornerStyle()).toBe("square");
    expect(radius()).toBe("0rem");

    document.documentElement.removeAttribute("style");
    initCornerStyle();
    expect(radius()).toBe("0rem");
  });

  it("ne dépend pas du thème de couleurs", () => {
    setCornerStyle("rounded");
    setActiveColorTheme("ganis.crepuscule");
    initColorTheme();
    expect(radius()).toBe("0.625rem");
    expect(document.getElementById("ganis-color-theme")?.textContent).not.toContain("--radius");
    expect(getCornerStyle()).toBe("rounded");
  });
});
