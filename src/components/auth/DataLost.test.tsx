// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n";

const api = vi.hoisted(() => ({
  deviceStatus: vi.fn(),
  hasAnyUser: vi.fn(),
  listAppBackups: vi.fn(),
  restoreAppBackup: vi.fn(),
  startOverWithoutAppDb: vi.fn(),
}));
const askConfirm = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return { ...actual, isTauri: () => true, api: { ...actual.api, ...api } };
});
vi.mock("@/stores/confirmStore", () => ({ askConfirm }));

import { SetupGate } from "@/components/layout/SetupGate";

const COPY = { fileName: "2026-12-24T10-00-00.000Z.db", createdAt: "2026-12-24T10:00:00Z", size: 4096 };

const show = () =>
  render(
    <MemoryRouter>
      <SetupGate>
        <p>Accueil</p>
      </SetupGate>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.deviceStatus.mockResolvedValue({ locked: false, issue: null, loss: "missing" });
  api.listAppBackups.mockResolvedValue([COPY]);
});
afterEach(cleanup);

it("remplace l'accueil par l'alerte et restaure la copie choisie", async () => {
  api.restoreAppBackup.mockResolvedValue(undefined);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Restaurer" }));
  await waitFor(() => expect(api.restoreAppBackup).toHaveBeenCalledWith(COPY.fileName));
  expect(screen.queryByText("Accueil")).toBeNull();
  expect(api.hasAnyUser).not.toHaveBeenCalled();
});

it("explique l'échec et laisse réessayer", async () => {
  api.restoreAppBackup.mockRejectedValue(new Error("disque"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Restaurer" }));
  expect((await screen.findByRole("alert")).textContent).toContain("La restauration a échoué.");
  expect((screen.getByRole("button", { name: "Restaurer" }) as HTMLButtonElement).disabled).toBe(false);
});

it("ne repart de zéro qu'après confirmation", async () => {
  api.listAppBackups.mockResolvedValue([]);
  show();
  await screen.findByText("Aucune copie de sécurité utilisable.");
  askConfirm.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole("button", { name: "Repartir de zéro…" }));
  await waitFor(() => expect(askConfirm).toHaveBeenCalledOnce());
  expect(api.startOverWithoutAppDb).not.toHaveBeenCalled();

  askConfirm.mockResolvedValueOnce(true);
  fireEvent.click(screen.getByRole("button", { name: "Repartir de zéro…" }));
  await waitFor(() => expect(api.startOverWithoutAppDb).toHaveBeenCalledOnce());
});
