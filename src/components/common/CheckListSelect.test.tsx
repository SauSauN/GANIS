// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckListSelect } from "./CheckListSelect";

afterEach(cleanup);

const options = [
  { value: "a", label: "Léa" },
  { value: "b", label: "Sei" },
  { value: "c", label: "Kaito" },
];

describe("CheckListSelect", () => {
  it("coche et décoche directement dans la liste, qui reste ouverte", () => {
    const onToggle = vi.fn();
    render(<CheckListSelect label="Ajouter…" options={options} selected={["b"]} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter…" }));

    const list = screen.getByRole("listbox");
    expect(list.getAttribute("aria-multiselectable")).toBe("true");
    expect(screen.getByRole("option", { name: "Sei" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("option", { name: "Léa" }));
    expect(onToggle).toHaveBeenLastCalledWith("a", true);
    fireEvent.click(screen.getByRole("option", { name: "Sei" }));
    expect(onToggle).toHaveBeenLastCalledWith("b", false);
    expect(screen.queryByRole("listbox")).not.toBeNull();
  });

  it("au maximum, les options non cochées se désactivent", () => {
    const onToggle = vi.fn();
    render(<CheckListSelect label="Ajouter…" options={options} selected={["a", "b"]} max={2} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter…" }));
    const kaito = screen.getByRole("option", { name: "Kaito" });
    expect(kaito.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(kaito);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
