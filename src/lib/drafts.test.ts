import { describe, expect, it } from "vitest";
import { draftAfterSave } from "./drafts";

describe("draftAfterSave", () => {
  it("vide le brouillon envoyé, une fois enregistré", () => {
    const draft = { title: "Chapitre 1", summary: "" };
    expect(draftAfterSave(draft, draft)).toBeNull();
    expect(draftAfterSave("<p>Texte</p>", "<p>Texte</p>")).toBeNull();
  });

  it("garde ce qui a été saisi pendant l'enregistrement", () => {
    const sent = { title: "Chapitre 1", summary: "" };
    const typedMeanwhile = { title: "Chapitre 1", summary: "Nouv" };
    expect(draftAfterSave(typedMeanwhile, sent)).toBe(typedMeanwhile);
    expect(draftAfterSave("<p>Texte et suite</p>", "<p>Texte</p>")).toBe("<p>Texte et suite</p>");
  });

  it("un brouillon déjà vidé reste vide", () => {
    expect(draftAfterSave(null, "<p>Texte</p>")).toBeNull();
  });
});
