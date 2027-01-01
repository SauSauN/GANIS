import { normalizeSearch } from "@/lib/notes";
import type { PackageFile, PackageInfo } from "@/lib/ganixpkg";
import type { WorldModule } from "@/types";

/*
 * Paquets de données `.ganixpkg` : des fiches choisies dans un projet, à
 * reprendre dans un autre (voir `data_package.rs`). Rust lit, écrit et
 * contrôle le fichier ; l'interface ne fait que proposer le choix.
 */

/** Sortes de fiches, dans l'ordre d'affichage. */
export const SHEET_KINDS = ["character", "location", "item", "species", "faction", "people", "magic"] as const;

export type SheetKind = "character" | "location" | WorldModule;

export interface SheetRef {
  kind: SheetKind;
  id: string;
}

export interface SheetChoice extends SheetRef {
  name: string;
}

/** Fiches au choix et liens entre elles. */
export interface SheetCatalog {
  sheets: SheetChoice[];
  links: Array<{ from: SheetRef; to: SheetRef }>;
}

export interface DataPackageDraft {
  name: string;
  description: string;
  author: string | null;
  sourceProjectType: string;
  sheets: SheetRef[];
}

export interface DataExportReport {
  sheets: number;
  images: number;
  /** Liens vers des fiches non choisies, laissés de côté. */
  linksLeftOut: number;
  /** Valeurs ou images illisibles, laissées de côté. */
  skipped: number;
}

export interface DataImportReport {
  sheets: SheetChoice[];
  linksLeftOut: number;
  modulesEnabled: WorldModule[];
  powersEnabled: boolean;
}

/** Paquet de données ouvert et contrôlé ; `token` le désigne à l'import. */
export interface OpenedData {
  token: string;
  info: PackageInfo;
  catalog: SheetCatalog;
}

/** `.ganixpkg` ouvert : des modèles ou des données, selon son contenu. */
export type OpenedFile = { kind: "templates"; package: PackageFile } | ({ kind: "data" } & OpenedData);

/** Clé d'une fiche dans un ensemble de fiches cochées. */
export const sheetKey = ({ kind, id }: SheetRef) => `${kind}:${id}`;

export interface SheetGroup {
  kind: SheetKind;
  sheets: SheetChoice[];
}

/** Fiches par sorte, limitées à la recherche ; les sortes vides n'y sont pas. */
export function groupSheets(sheets: SheetChoice[], query = ""): SheetGroup[] {
  const q = normalizeSearch(query);
  return SHEET_KINDS.map((kind) => ({
    kind,
    sheets: sheets.filter((sheet) => sheet.kind === kind && (!q || normalizeSearch(sheet.name).includes(q))),
  })).filter((group) => group.sheets.length > 0);
}

/** Fiches non cochées liées à une fiche cochée : leurs liens seraient perdus. */
export function linkedButUnselected(catalog: SheetCatalog, selected: ReadonlySet<string>): SheetChoice[] {
  const missing = new Set<string>();
  for (const { from, to } of catalog.links) {
    const [a, b] = [sheetKey(from), sheetKey(to)];
    if (selected.has(a) && !selected.has(b)) missing.add(b);
    if (selected.has(b) && !selected.has(a)) missing.add(a);
  }
  return catalog.sheets.filter((sheet) => missing.has(sheetKey(sheet)));
}

/** Fiches du paquet dont le projet a déjà une fiche de même sorte et de même nom. */
export function alreadyInProject(sheets: SheetChoice[], project: SheetChoice[]): Set<string> {
  const nameKey = (sheet: SheetChoice) => `${sheet.kind}:${normalizeSearch(sheet.name)}`;
  const known = new Set(project.map(nameKey));
  return new Set(sheets.filter((sheet) => known.has(nameKey(sheet))).map(sheetKey));
}

/** Fiches cochées, dans l'ordre du catalogue. */
export function selectedRefs(catalog: SheetCatalog, selected: ReadonlySet<string>): SheetRef[] {
  return catalog.sheets.filter((sheet) => selected.has(sheetKey(sheet))).map(({ kind, id }) => ({ kind, id }));
}
