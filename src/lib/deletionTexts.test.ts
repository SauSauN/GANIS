import { describe, expect, it } from "vitest";
import enCharacters from "@/i18n/locales/en/characters.json";
import enLocations from "@/i18n/locales/en/locations.json";
import enNotes from "@/i18n/locales/en/notes.json";
import enStructure from "@/i18n/locales/en/structure.json";
import enWorld from "@/i18n/locales/en/world.json";
import frCharacters from "@/i18n/locales/fr/characters.json";
import frLocations from "@/i18n/locales/fr/locations.json";
import frNotes from "@/i18n/locales/fr/notes.json";
import frStructure from "@/i18n/locales/fr/structure.json";
import frWorld from "@/i18n/locales/fr/world.json";

/*
 * Ces éléments vont dans la corbeille du projet pendant 30 jours : la
 * confirmation doit le dire, et ne jamais annoncer une perte définitive.
 */
const texts = (
  characters: typeof frCharacters,
  locations: typeof frLocations,
  notes: typeof frNotes,
  structure: typeof frStructure,
  world: typeof frWorld,
) => ({
  personnage: characters.edit.deleteDescription,
  lieu: locations.edit.deleteDescription,
  note: notes.edit.deleteBody,
  "post-it": notes.wall.deleteDescription,
  "post-it vide": notes.wall.deleteDescriptionEmpty,
  découpage: structure.plan.delete.description,
  monde: world.edit.deleteDescription,
});

describe.each([
  ["fr", texts(frCharacters, frLocations, frNotes, frStructure, frWorld), /corbeille/, /définitiv/],
  ["en", texts(enCharacters, enLocations, enNotes, enStructure, enWorld), /trash/, /permanent|undone/],
] as const)("confirmation de suppression (%s)", (_, wording, trash, forever) => {
  it.each(Object.entries(wording))("%s : annonce la corbeille et ses 30 jours", (_name, text) => {
    expect(text).toMatch(trash);
    expect(text).toMatch(/30/);
    expect(text).not.toMatch(forever);
  });
});
