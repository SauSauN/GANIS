// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { arrowStepDue, handlePanelKey, panelItems, REPEAT_MIN_MS, REPEAT_START_MS } from "@/lib/panelKeyboard";

function press(panel: HTMLElement, key: string) {
  const event = { key, target: document.activeElement, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, defaultPrevented: false };
  return handlePanelKey(panel, event);
}

let panel: HTMLElement;
const toggle = vi.fn();

beforeEach(() => {
  toggle.mockReset();
  document.body.innerHTML = `
    <aside id="panel">
      <button aria-label="Aide"></button>
      <ul>
        <li><button>Plan du récit</button></li>
      </ul>
      <ul role="tree">
        <li role="treeitem" aria-level="1" aria-expanded="true">
          <button id="toggle" aria-label="Replier"></button>
          <button>Partie 1</button>
          <button aria-label="Actions"></button>
        </li>
        <li role="treeitem" aria-level="2"><button>Chapitre 1</button></li>
      </ul>
      <input id="field" />
    </aside>`;
  panel = document.getElementById("panel")!;
  document.getElementById("toggle")!.addEventListener("click", toggle);
});

const focused = () => document.activeElement?.textContent;

describe("clavier du panneau du milieu", () => {
  it("ne retient que les boutons qui portent un nom", () => {
    expect(panelItems(panel).map((b) => b.textContent)).toEqual(["Plan du récit", "Partie 1", "Chapitre 1"]);
  });

  it("passe d'un élément à l'autre avec les flèches, Début et Fin", () => {
    panelItems(panel)[0].focus();
    press(panel, "ArrowDown");
    expect(focused()).toBe("Partie 1");
    press(panel, "ArrowDown");
    press(panel, "ArrowDown");
    expect(focused()).toBe("Chapitre 1");
    press(panel, "ArrowUp");
    expect(focused()).toBe("Partie 1");
    press(panel, "End");
    expect(focused()).toBe("Chapitre 1");
    press(panel, "Home");
    expect(focused()).toBe("Plan du récit");
  });

  it("replie avec la flèche gauche, et remonte au parent depuis un enfant", () => {
    panelItems(panel)[2].focus();
    press(panel, "ArrowLeft");
    expect(focused()).toBe("Partie 1");
    press(panel, "ArrowLeft");
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("ne fait rien dans un champ de saisie", () => {
    document.getElementById("field")!.focus();
    expect(press(panel, "ArrowDown")).toBe(false);
  });
});

describe("flèche gardée enfoncée", () => {
  it("part lentement puis accélère peu à peu, sans dépasser la vitesse maximale", () => {
    let now = 0;
    expect(arrowStepDue(false, now)).toBe(true);
    // Répétitions de Windows toutes les 33 ms : la première attend 300 ms.
    const steps: number[] = [];
    let last = 0;
    for (let i = 0; i < 400; i++) {
      now += 33;
      if (arrowStepDue(true, now)) {
        steps.push(now - last);
        last = now;
      }
    }
    expect(steps[0]).toBeGreaterThanOrEqual(REPEAT_START_MS);
    expect(steps[5]).toBeLessThan(steps[0]);
    expect(steps[5]).toBeGreaterThan(200);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(REPEAT_MIN_MS);
  });

  it("repart lentement à chaque nouvel appui", () => {
    let now = 0;
    arrowStepDue(false, now);
    for (let i = 0; i < 200; i++) arrowStepDue(true, (now += 33));
    arrowStepDue(false, (now += 33));
    expect(arrowStepDue(true, now + 100)).toBe(false);
    expect(arrowStepDue(true, now + REPEAT_START_MS)).toBe(true);
  });
});
