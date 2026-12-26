// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { RELEASES_PAGE } from "@/lib/updates";

/** `scripts/release-manifest.mjs`, lancé comme par la publication. */
const SCRIPT = path.resolve("scripts/release-manifest.mjs");
let dir = "";

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ganis-manifest-"));
  for (const [folder, name] of [
    ["nsis", "GANIS_1.2.0_x64-setup.exe"],
    ["msi", "GANIS_1.2.0_x64_en-US.msi"],
  ]) {
    mkdirSync(path.join(dir, folder));
    writeFileSync(path.join(dir, folder, name), "");
    writeFileSync(path.join(dir, folder, `${name}.sig`), `signature-${folder}\n`);
  }
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("donne à chaque installation son propre installateur et sa signature", () => {
  const out = path.join(dir, "latest.json");
  execFileSync(process.execPath, [SCRIPT, "write", dir, "v1.2.0", out]);
  const manifest = JSON.parse(readFileSync(out, "utf8"));
  const base = `${RELEASES_PAGE.replace("/latest", "")}/download/v1.2.0`;
  const exe = { signature: "signature-nsis", url: `${base}/GANIS_1.2.0_x64-setup.exe` };
  expect(manifest.version).toBe("1.2.0");
  expect(manifest.platforms).toEqual({
    "windows-x86_64": exe,
    "windows-x86_64-nsis": exe,
    "windows-x86_64-msi": { signature: "signature-msi", url: `${base}/GANIS_1.2.0_x64_en-US.msi` },
  });
});

it("refuse un installateur d'une autre version", () => {
  const result = spawnSync(process.execPath, [SCRIPT, "write", dir, "v1.3.0", path.join(dir, "latest.json")], { encoding: "utf8" });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("v1.3.0");
});

it("refuse une étiquette qui ne correspond pas aux numéros de version", () => {
  const result = spawnSync(process.execPath, [SCRIPT, "check", "v99.0.0"], { encoding: "utf8" });
  expect(result.status).toBe(1);
  for (const file of ["tauri.conf.json", "package.json", "Cargo.toml"]) expect(result.stderr).toContain(file);
});
