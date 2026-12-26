// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/components/packages/useInstalledThemes", () => ({ useInstalledThemes: () => ({ system: [], mine: [] }) }));

const { AppearanceSection } = await import("./AppearanceSection");

afterEach(cleanup);

describe("Apparence › images du panneau du milieu", () => {
  it("agrandit, réduit et revient à la taille par défaut, dans les bornes", () => {
    localStorage.removeItem("ganis-panel-image-size");
    render(
      <MemoryRouter>
        <AppearanceSection />
      </MemoryRouter>,
    );
    const size = () => document.documentElement.style.getPropertyValue("--panel-thumb");
    // Recherche limitée à cette carte : dans toute la page, chaque recherche
    // par rôle est lente et le test dépassait parfois son délai (5 s).
    const card = within(screen.getByLabelText("Agrandir les images").closest<HTMLElement>("[data-slot=card]")!);
    expect(card.queryByRole("button", { name: /Taille par défaut/ })).toBeNull();

    fireEvent.click(card.getByRole("button", { name: "Agrandir les images" }));
    expect(size()).toBe("1.75rem");
    expect(card.getByText(/28 px/)).toBeTruthy();

    fireEvent.click(card.getByRole("button", { name: /Taille par défaut/ }));
    expect(size()).toBe("1.5rem");
    expect(card.queryByRole("button", { name: /Taille par défaut/ })).toBeNull();

    const smaller = card.getByRole("button", { name: "Réduire les images" });
    fireEvent.click(smaller);
    fireEvent.click(smaller);
    expect(size()).toBe("1rem");
    expect((smaller as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Apparence › arrondi", () => {
  it("propose trois arrondis, le léger par défaut et en premier, et applique le choix", () => {
    localStorage.removeItem("ganis-corner-style");
    render(
      <MemoryRouter>
        <AppearanceSection />
      </MemoryRouter>,
    );
    const radius = () => document.documentElement.style.getPropertyValue("--radius");
    const group = screen.getByRole("radiogroup", { name: "Arrondi" });
    const radios = Array.from(group.querySelectorAll('[role="radio"]')).map((radio) => radio.getAttribute("aria-label"));
    expect(radios).toEqual(["Arrondi léger", "Arrondi prononcé", "Angles droits"]);

    const subtle = screen.getByRole("radio", { name: "Arrondi léger" });
    const rounded = screen.getByRole("radio", { name: "Arrondi prononcé" });
    const square = screen.getByRole("radio", { name: "Angles droits" });
    expect(subtle.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(square);
    expect(radius()).toBe("0rem");
    expect(square.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(rounded);
    expect(radius()).toBe("0.625rem");

    fireEvent.click(subtle);
    expect(radius()).toBe("0.25rem");
    expect(localStorage.getItem("ganis-corner-style")).toBe("subtle");
  });
});

describe("Apparence › boutons « par défaut » dans l'en-tête", () => {
  const renderSection = () =>
    render(
      <MemoryRouter>
        <AppearanceSection />
      </MemoryRouter>,
    );

  it("cadre des photos : bouton à droite du titre, seulement après une modification", () => {
    localStorage.removeItem("ganis-profile-frame");
    renderSection();
    const reset = () => screen.queryByRole("button", { name: /^Par défaut$/ });
    expect(reset()).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Épais" }));
    const button = reset();
    expect(button?.closest('[data-slot="card-header"]')).toBeTruthy();

    fireEvent.click(button!);
    expect(reset()).toBeNull();
  });

  it("ordre des modules : défaut et ancien ordre seulement après une modification", () => {
    localStorage.removeItem("ganis-module-order");
    renderSection();
    const reset = () => screen.queryByRole("button", { name: /ordre par défaut/ });
    const previous = () => screen.queryByRole("button", { name: /Ancien ordre/ });
    expect(reset()).toBeNull();
    expect(previous()).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /Descendre/ })[0]);
    expect(reset()?.closest('[data-slot="card-header"]')).toBeTruthy();
    expect(previous()).toBeTruthy();

    fireEvent.click(previous()!);
    expect(previous()).toBeNull();
    expect(reset()).toBeTruthy();

    fireEvent.click(reset()!);
    expect(reset()).toBeNull();
  });
});

describe("Apparence › titres des cartes", () => {
  it("aucun texte sous un titre : l'explication est derrière un « i »", () => {
    render(
      <MemoryRouter>
        <AppearanceSection />
      </MemoryRouter>,
    );
    expect(document.querySelector('[data-slot="card-description"]')).toBeNull();
    const headers = document.querySelectorAll('[data-slot="card-header"]');
    expect(headers.length).toBeGreaterThan(5);
    headers.forEach((header) => expect(header.querySelector('[data-slot="card-title"]')).toBeTruthy());
  });
});
