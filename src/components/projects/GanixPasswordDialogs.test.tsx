// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { ApiError } from "@/lib/api";
import { askGanixExport } from "@/lib/ganixExport";
import { GanixExportDialog } from "./GanixExportDialog";
import { GanixUnlockDialog } from "./GanixUnlockDialog";

const GOOD = "lanterne-bleue-7";
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const NEW = /^(Mot de passe du fichier|File password)$/;
const CONFIRM = /^(Confirmer le mot de passe|Confirm the password)$/;
const EXPORT = /^(Exporter|Export)$/;

afterEach(cleanup);

describe("export d'un .ganix", () => {
  it("sans mot de passe, prévient puis exporte comme avant", async () => {
    render(<GanixExportDialog />);
    const choice = askGanixExport({ name: "Le Phare", visibility: "private" });
    await screen.findByText(/Ce projet est privé|This project is private/);
    fireEvent.click(button(EXPORT));
    await expect(choice).resolves.toEqual({ password: null });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuse un mot de passe faible ou mal confirmé, puis rend le bon", async () => {
    render(<GanixExportDialog />);
    const answered = vi.fn();
    void askGanixExport({ name: "Le Phare", visibility: "public" }).then(answered);
    fireEvent.click(await screen.findByRole("switch"));

    type(NEW, "court1");
    fireEvent.click(button(EXPORT));
    await screen.findByText(/au moins 12|at least 12/);

    type(NEW, GOOD);
    type(CONFIRM, "autre");
    fireEvent.click(button(EXPORT));
    await screen.findByText(/ne correspondent pas|do not match/);
    expect(answered).not.toHaveBeenCalled();

    type(CONFIRM, GOOD);
    fireEvent.click(button(EXPORT));
    await waitFor(() => expect(answered).toHaveBeenCalledWith({ password: GOOD }));
  });

  it("annuler n'exporte rien, et la question suivante repart de zéro", async () => {
    render(<GanixExportDialog />);
    const first = askGanixExport({ name: "Le Phare", visibility: "private" });
    fireEvent.click(await screen.findByRole("switch"));
    type(NEW, GOOD);
    fireEvent.click(button(/^(Annuler|Cancel)$/));
    await expect(first).resolves.toBeNull();

    void askGanixExport({ name: "Autre", visibility: "private" });
    fireEvent.click(await screen.findByRole("switch"));
    expect((screen.getByLabelText(NEW) as HTMLInputElement).value).toBe("");
  });
});

describe("ouverture d'un .ganix protégé", () => {
  it("un mauvais mot de passe s'affiche et peut être corrigé", async () => {
    const onUnlock = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("VALIDATION", "Mot de passe incorrect.", "ganix.wrongPassword"))
      .mockResolvedValueOnce(undefined);
    render(<GanixUnlockDialog fileName="Phare.ganix" onUnlock={onUnlock} onCancel={vi.fn()} />);

    const open = () => button(/^(Ouvrir|Open)$/);
    expect(open().disabled).toBe(true);
    type(NEW, "lanterne-bleue-8");
    fireEvent.click(open());
    expect((await screen.findByRole("alert")).textContent).toMatch(/Mot de passe incorrect|Wrong password/);

    type(NEW, GOOD);
    fireEvent.click(open());
    await waitFor(() => expect(onUnlock).toHaveBeenLastCalledWith(GOOD));
  });
});
