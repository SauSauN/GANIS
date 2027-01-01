// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

const api = vi.hoisted(() => ({ listProjectBackups: vi.fn(), restoreProjectBackup: vi.fn(), createProjectBackup: vi.fn() }));
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, ...api } };
});
vi.mock("@/stores/confirmStore", () => ({ askConfirm: () => Promise.resolve(true) }));

import { ApiError } from "@/lib/api";
import { useToastStore } from "@/stores/toastStore";
import { BackupList } from "./BackupList";

const COPY = { fileName: "2026-12-24T10-00-00.000Z.db", createdAt: "2026-12-24T10:00:00Z", size: 4096 };

let root: Root;
let host: HTMLDivElement;
const onRestored = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.clearAllMocks();
  useToastStore.getState().clear();
  api.listProjectBackups.mockResolvedValue([COPY]);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const show = (opened: boolean) => act(async () => root.render(<BackupList projectId="p1" opened={opened} onRestored={onRestored} />));
const button = (name: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.includes(name));
const message = () =>
  useToastStore
    .getState()
    .toasts.map((toast) => toast.message)
    .join("\n");

async function restore() {
  await act(async () => button("Restaurer")!.click());
  await act(async () => vi.advanceTimersByTime(400));
}

describe("restaurer une copie", () => {
  it("dit que l'état d'avant, illisible, a été mis de côté", async () => {
    api.restoreProjectBackup.mockResolvedValue(null);
    await show(false);
    await restore();

    expect(api.restoreProjectBackup).toHaveBeenCalledWith("p1", COPY.fileName);
    expect(onRestored).toHaveBeenCalledOnce();
    expect(message()).toContain("Projet restauré à la copie du");
    expect(message()).toContain("mis de côté");
  });

  it("ne parle pas de base mise de côté quand l'état d'avant a été copié", async () => {
    api.restoreProjectBackup.mockResolvedValue({ ...COPY, fileName: "2026-12-25T10-00-00.000Z.db" });
    await show(true);
    await restore();

    expect(message()).toContain("Projet restauré à la copie du");
    expect(message()).not.toContain("mis de côté");
  });

  it("garde la liste et explique l'échec quand la restauration est refusée", async () => {
    api.restoreProjectBackup.mockRejectedValue(new ApiError("DATABASE", "database or disk is full", "database"));
    await show(false);
    await restore();

    expect(onRestored).not.toHaveBeenCalled();
    expect(message()).toContain("Erreur d'accès aux données.");
    expect(button("Restaurer")!.disabled).toBe(false);
  });
});

it("ne propose une copie immédiate que si le projet est ouvert", async () => {
  await show(true);
  expect(button("Faire une copie maintenant")).toBeDefined();
  await show(false);
  expect(button("Faire une copie maintenant")).toBeUndefined();
});
