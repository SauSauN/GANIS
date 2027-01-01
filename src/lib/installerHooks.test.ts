/**
 * Fichiers ouverts par GANIS (`.ganix`, `.ganixpkg`) : l'installateur doit
 * traiter chaque type déclaré dans `tauri.conf.json`, sinon Windows garde un
 * lien vers GANIS après sa désinstallation.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const TAURI = path.resolve(import.meta.dirname, "../../src-tauri");
const { bundle } = JSON.parse(readFileSync(path.join(TAURI, "tauri.conf.json"), "utf8")) as {
  bundle: { fileAssociations: { ext: string[]; name: string }[]; windows: { nsis: { installerHooks: string } } };
};
const hooks = readFileSync(path.join(TAURI, bundle.windows.nsis.installerHooks), "utf8");

/** Types de fichiers traités par une macro de l'installateur. */
function handled(hook: string, step: string): string[] {
  const body = new RegExp(`!macro ${hook}\\r?\\n([\\s\\S]*?)!macroend`).exec(hooks)?.[1] ?? "";
  return [...body.matchAll(new RegExp(`${step} "([^"]+)" "([^"]+)"`, "g"))].map(([, ext, name]) => `${ext} ${name}`);
}

describe("installateur Windows", () => {
  const declared = bundle.fileAssociations.flatMap(({ ext, name }) => ext.map((e) => `${e} ${name}`));

  it("prépare chaque type de fichier avant l'installation", () => {
    expect(declared.length).toBeGreaterThan(0);
    expect(handled("NSIS_HOOK_PREINSTALL", "GANIS_BEFORE_ASSOCIATE")).toEqual(declared);
  });

  it("nettoie chaque type de fichier après la désinstallation", () => {
    expect(handled("NSIS_HOOK_POSTUNINSTALL", "GANIS_AFTER_UNASSOCIATE")).toEqual(declared);
  });
});
