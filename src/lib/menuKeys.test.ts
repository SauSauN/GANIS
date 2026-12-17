// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { moveMenuFocus } from "@/lib/menuKeys";

function menu() {
  document.body.innerHTML = `<div id="m" role="menu">
    <button role="menuitem">A</button>
    <button role="menuitem" disabled>B</button>
    <button role="menuitem">C</button>
    <input aria-label="champ" />
  </div>`;
  return document.getElementById("m") as HTMLElement;
}

const press = (key: string, target: EventTarget | null = document.activeElement) => ({ key, target, preventDefault() {} });

describe("clavier commun des menus", () => {
  it("passe d'un choix à l'autre en sautant les choix désactivés, en boucle", () => {
    const root = menu();
    const [a, , c] = root.querySelectorAll("button");

    expect(moveMenuFocus(press("ArrowDown"), root)).toBe(true);
    expect(document.activeElement).toBe(a);
    moveMenuFocus(press("ArrowDown"), root);
    expect(document.activeElement).toBe(c);
    moveMenuFocus(press("ArrowDown"), root);
    expect(document.activeElement).toBe(a);
    moveMenuFocus(press("End"), root);
    expect(document.activeElement).toBe(c);
    moveMenuFocus(press("Home"), root);
    expect(document.activeElement).toBe(a);
  });

  it("laisse les flèches au curseur d'un champ de saisie", () => {
    const root = menu();
    const input = root.querySelector("input") as HTMLInputElement;
    input.focus();
    expect(moveMenuFocus(press("ArrowDown", input), root)).toBe(false);
    expect(document.activeElement).toBe(input);
  });
});
