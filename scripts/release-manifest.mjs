/**
 * Publication d'une version (voir `.github/workflows/release.yml`).
 *
 *   node scripts/release-manifest.mjs check <étiquette>
 *     Vérifie que l'étiquette, les trois numéros de version et la clé
 *     publique des mises à jour sont prêts.
 *   node scripts/release-manifest.mjs write <dossier bundle> <étiquette> <fichier>
 *     Écrit `latest.json`, lu par la mise à jour intégrée de GANIS : pour
 *     chaque installateur, son adresse et sa signature (`.sig`).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOSITORY = "https://github.com/SauSauN/GANIS";

/** Installateurs publiés : dossier de Tauri, extension, cibles du module de mise à jour. */
const INSTALLERS = [
  // `windows-x86_64` : cible utilisée si le type d'installation est inconnu.
  { folder: "nsis", extension: ".exe", targets: ["windows-x86_64", "windows-x86_64-nsis"] },
  { folder: "msi", extension: ".msi", targets: ["windows-x86_64-msi"] },
];

const versionOf = (tag) => tag.replace(/^v/, "");

export function checkRelease(tag, root = ROOT) {
  const read = (file) => readFileSync(path.join(root, file), "utf8");
  const config = JSON.parse(read("src-tauri/tauri.conf.json"));
  const versions = {
    "src-tauri/tauri.conf.json": config.version,
    "package.json": JSON.parse(read("package.json")).version,
    "src-tauri/Cargo.toml": /^version = "(.+)"$/m.exec(read("src-tauri/Cargo.toml"))?.[1],
  };
  const problems = Object.entries(versions)
    .filter(([, version]) => version !== versionOf(tag))
    .map(([file, version]) => `${file} : version ${version}, étiquette ${tag}`);
  if (!config.plugins?.updater?.pubkey) problems.push("src-tauri/tauri.conf.json : clé publique des mises à jour absente (plugins.updater.pubkey)");
  return problems;
}

export function buildManifest(bundleDir, tag, base = `${REPOSITORY}/releases/download/${tag}`) {
  const platforms = {};
  for (const { folder, extension, targets } of INSTALLERS) {
    const dir = path.join(bundleDir, folder);
    const files = existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(extension) && name.includes(`_${versionOf(tag)}_`)) : [];
    if (files.length !== 1) throw new Error(`${dir} : un seul installateur ${extension} attendu pour ${tag}, ${files.length} trouvé(s)`);
    const signature = readFileSync(path.join(dir, `${files[0]}.sig`), "utf8").trim();
    for (const target of targets) platforms[target] = { signature, url: `${base}/${encodeURIComponent(files[0])}` };
  }
  return { version: versionOf(tag), pub_date: new Date().toISOString(), platforms };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "check" && args.length === 1) {
    const problems = checkRelease(args[0]);
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
  } else if (command === "write" && args.length === 3) {
    writeFileSync(args[2], `${JSON.stringify(buildManifest(args[0], args[1]), null, 2)}\n`);
  } else {
    console.error("Usage : check <étiquette> | write <dossier bundle> <étiquette> <fichier>");
    process.exit(2);
  }
}
