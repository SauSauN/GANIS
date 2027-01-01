import { expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (original) => ({ ...(await original<object>()), invoke }));

import { duplicateCharacter, duplicateLocation, duplicateWorldEntry } from "@/lib/panelActions";
import type { Character, Location, WorldEntry } from "@/types";

const sheet = { id: "s1", name: "Brume", firstName: "Lina", lastName: "", fields: {}, damaged: true };

it.each([
  ["personnage", () => duplicateCharacter("p1", sheet as unknown as Character)],
  ["lieu", () => duplicateLocation("p1", sheet as unknown as Location)],
  ["élément du monde", () => duplicateWorldEntry("p1", "item", sheet as unknown as WorldEntry)],
])("%s illisible : la copie est refusée avec une explication", async (_, duplicate) => {
  await expect(duplicate()).rejects.toThrow(/illisible/);
  expect(invoke).not.toHaveBeenCalled();
});
