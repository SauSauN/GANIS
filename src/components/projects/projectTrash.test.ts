import { describe, expect, it } from "vitest";
import { overallPercent } from "./GanixProgress";

describe("progression .ganix", () => {
  it("convertit chaque étape en pourcentage global", () => {
    expect(overallPercent({ operation: "export", stage: "data", done: 0, total: 10 })).toBe(0);
    expect(overallPercent({ operation: "export", stage: "data", done: 5, total: 10 })).toBe(35);
    expect(overallPercent({ operation: "export", stage: "files", done: 2, total: 2 })).toBe(95);
    expect(overallPercent({ operation: "export", stage: "verify", done: 0, total: 0 })).toBe(95);
    expect(overallPercent({ operation: "import", stage: "files", done: 0, total: 0 })).toBe(0);
    expect(overallPercent({ operation: "import", stage: "build", done: 50, total: 100 })).toBe(65);
    expect(overallPercent({ operation: "import", stage: null, done: 0, total: 0 })).toBe(100);
  });

  it("ne dépasse jamais la fin de l'étape", () => {
    expect(overallPercent({ operation: "import", stage: "build", done: 120, total: 100 })).toBe(100);
  });
});
