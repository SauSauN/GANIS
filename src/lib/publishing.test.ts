import { describe, expect, it } from "vitest";
import {
  BOOK_LAYOUT,
  DEFAULT_PUBLISHING,
  SUBMISSION_LAYOUT,
  normalizePublishingSettings,
  parsePublishingSettings,
  presetOf,
  sceneBreakText,
} from "@/lib/publishing";

describe("réglages de publication", () => {
  it("donne la mise en page « livre » quand rien n'est enregistré ou que c'est illisible", () => {
    expect(parsePublishingSettings("")).toEqual(DEFAULT_PUBLISHING);
    expect(parsePublishingSettings("pas du json")).toEqual(DEFAULT_PUBLISHING);
    expect(parsePublishingSettings("[1]")).toEqual(DEFAULT_PUBLISHING);
  });

  it("garde les valeurs connues et remplace les autres", () => {
    const settings = normalizePublishingSettings({ export: { font: "courier", fontSize: 40, lineSpacing: 2, justify: "oui", runningHeader: true } });
    expect(settings.export).toEqual({ ...BOOK_LAYOUT, font: "courier", lineSpacing: 2, runningHeader: true });
  });

  it("reconnaît les préréglages", () => {
    expect(presetOf(BOOK_LAYOUT)).toBe("book");
    expect(presetOf(SUBMISSION_LAYOUT)).toBe("submission");
    expect(presetOf({ ...SUBMISSION_LAYOUT, font: "sans" })).toBeNull();
  });

  it("écrit le séparateur de scène choisi", () => {
    expect(sceneBreakText("stars")).toBe("*   *   *");
    expect(sceneBreakText("hash")).toBe("#");
    expect(sceneBreakText("blank")).toBe("");
  });
});
