// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import * as apiModule from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { useToastStore } from "@/stores/toastStore";
import type { ExternalBackupStatus } from "@/types";
import { ExternalBackupCard } from "./ExternalBackupCard";

vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), isTauri: () => true }));

const { api } = apiModule;
const status: ExternalBackupStatus = { folder: "E:\\Copies GANIS", available: true, keep: 5, lastCopyAt: null, pending: false, overdue: false };
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const messages = () => useToastStore.getState().toasts.map((toast) => toast.message);

beforeEach(async () => {
  await i18n.changeLanguage("fr");
  useToastStore.getState().clear();
  useAuthStore.setState({ user: { id: "u1", username: "alice" } as never });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("copies dans un dossier externe", () => {
  it("sans compte, propose seulement de se connecter", () => {
    useAuthStore.setState({ user: null });
    const get = vi.spyOn(api, "getExternalBackup");
    render(<ExternalBackupCard />);
    expect(screen.getByText(/Connectez-vous/)).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("dossier puis mot de passe : activées, et la première copie part aussitôt", async () => {
    vi.spyOn(api, "getExternalBackup").mockResolvedValueOnce(null).mockResolvedValue(status);
    vi.spyOn(api, "pickExternalBackupFolder").mockResolvedValue("E:\\");
    const enable = vi.spyOn(api, "enableExternalBackup").mockResolvedValue();
    const run = vi.spyOn(api, "runExternalBackup").mockResolvedValue({ copied: 2, unchanged: 0, failed: [] });
    render(<ExternalBackupCard />);

    await waitFor(() => expect(button("Choisir un dossier…").disabled).toBe(false));
    fireEvent.click(button("Choisir un dossier…"));
    for (const label of ["Mot de passe du fichier", "Confirmer le mot de passe"]) {
      fireEvent.change(await screen.findByLabelText(label), { target: { value: "lanterne-bleue-7" } });
    }
    fireEvent.click(button("Activer les copies"));

    await screen.findByText("E:\\Copies GANIS");
    expect(enable).toHaveBeenCalledWith("lanterne-bleue-7");
    await waitFor(() => expect(messages()).toEqual(["2 projets copiés dans le dossier externe."]));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("clé débranchée : le dit et n'essaie pas de copier", async () => {
    vi.spyOn(api, "getExternalBackup").mockResolvedValue({ ...status, available: false, pending: true });
    render(<ExternalBackupCard />);
    await screen.findByText(/branchez la clé/);
    expect(button("Copier maintenant").disabled).toBe(true);
  });

  it("nomme les projets qui n'ont pas pu être copiés", async () => {
    vi.spyOn(api, "getExternalBackup").mockResolvedValue(status);
    vi.spyOn(api, "runExternalBackup").mockResolvedValue({ copied: 1, unchanged: 0, failed: ["Le Phare"] });
    render(<ExternalBackupCard />);
    await screen.findByText("E:\\Copies GANIS");
    fireEvent.click(button("Copier maintenant"));
    await waitFor(() => expect(messages()).toEqual(["Copie impossible pour : Le Phare."]));
  });

  it("arrêter demande confirmation", async () => {
    vi.spyOn(api, "getExternalBackup").mockResolvedValueOnce(status).mockResolvedValue(null);
    const stop = vi.spyOn(api, "disableExternalBackup").mockResolvedValue();
    render(<ExternalBackupCard />);
    await screen.findByText("E:\\Copies GANIS");
    fireEvent.click(button("Arrêter les copies"));
    expect(stop).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "Arrêter les copies")!);
    await screen.findByRole("button", { name: "Choisir un dossier…" });
    expect(stop).toHaveBeenCalled();
  });
});
