// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

const api = vi.hoisted(() => ({ openProject: vi.fn(), listProjects: vi.fn() }));
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, ...api } };
});

import { ApiError } from "@/lib/api";
import type { Project } from "@/types";
import { useProjectStore } from "./projectStore";

const project = { id: "p1", name: "Roman" } as Project;
const open = () => useProjectStore.getState().openProject("p1");
const failure = () => useProjectStore.getState().openFailure;

beforeEach(() => {
  vi.clearAllMocks();
  useProjectStore.getState().reset();
  api.listProjects.mockResolvedValue([project]);
});

describe("un projet qui ne s'ouvre pas", () => {
  it("reste expliqué après la relecture de la liste, jusqu'à une ouverture réussie", async () => {
    api.openProject.mockRejectedValueOnce(new ApiError("NOT_FOUND", "introuvables", "project.dataMissing"));
    await expect(open()).rejects.toBeInstanceOf(ApiError);
    await useProjectStore.getState().fetchProjects();
    expect(failure()).toMatchObject({ projectId: "p1", damaged: true });
    expect(failure()?.message).toContain("Les données de ce projet sont introuvables.");

    api.openProject.mockResolvedValueOnce(project);
    await open();
    expect(failure()).toBeNull();
  });

  it("propose une copie seulement si sa base est abîmée ou disparue", async () => {
    const damaged = async (error: ApiError) => {
      api.openProject.mockRejectedValueOnce(error);
      await open().catch(() => {});
      return failure()?.damaged;
    };
    expect(await damaged(new ApiError("DATABASE", "illisible", "project.dataUnreadable"))).toBe(true);
    expect(await damaged(new ApiError("DATABASE", "base occupée", "database"))).toBe(false);
    expect(await damaged(new ApiError("NOT_FOUND", "absent", "project.notFound"))).toBe(false);
    expect(await damaged(new ApiError("UNAUTHORIZED", "connexion", "unauthorized"))).toBe(false);
  });
});
