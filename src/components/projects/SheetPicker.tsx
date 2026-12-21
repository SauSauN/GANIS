import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { groupSheets, linkedButUnselected, sheetKey, type SheetCatalog, type SheetChoice, type SheetKind } from "@/lib/ganixpkgData";
import { WORKSPACE_MODULE } from "@/lib/world";
import { translate } from "@/i18n/loose";

/** Nom d'une sorte de fiches (celui du module de la barre de gauche). */
export function sheetKindLabel(kind: SheetKind): string {
  const module = kind === "character" ? "characters" : kind === "location" ? "locations" : WORKSPACE_MODULE[kind];
  return translate(`modules:modules.${module}.label`);
}

/** Nombre de noms cités avant « et N autres ». */
const MAX_NAMES = 6;

interface SheetPickerProps {
  catalog: SheetCatalog;
  selected: ReadonlySet<string>;
  onChange: (selected: Set<string>) => void;
  disabled?: boolean;
  /** Précision affichée à droite d'une fiche (« Déjà dans le projet »). */
  noteOf?: (sheet: SheetChoice) => string | null;
}

/**
 * Choix des fiches d'un paquet de données, par module. Prévient quand une
 * fiche cochée est liée à une fiche qui ne l'est pas : ce lien resterait
 * de côté.
 */
export function SheetPicker({ catalog, selected, onChange, disabled, noteOf }: SheetPickerProps) {
  const { t } = useTranslation("projects");
  const [query, setQuery] = useState("");

  const groups = useMemo(() => groupSheets(catalog.sheets, query), [catalog, query]);
  const missing = useMemo(() => linkedButUnselected(catalog, selected), [catalog, selected]);

  function set(sheets: SheetChoice[], checked: boolean) {
    const next = new Set(selected);
    for (const sheet of sheets) {
      if (checked) next.add(sheetKey(sheet));
      else next.delete(sheetKey(sheet));
    }
    onChange(next);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" aria-live="polite">
          {t("ganixpkg.data.selected", { count: selected.size, total: catalog.sheets.length })}
        </p>
        <Input
          type="search"
          className="h-8 w-full sm:w-56"
          value={query}
          aria-label={t("ganixpkg.data.search")}
          placeholder={t("ganixpkg.data.search")}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {groups.length === 0 && <p className="rounded-lg border p-4 text-center text-sm text-muted-foreground">{t("ganixpkg.data.noMatch")}</p>}

      {groups.map(({ kind, sheets }) => {
        const label = sheetKindLabel(kind);
        const all = sheets.every((sheet) => selected.has(sheetKey(sheet)));
        return (
          <fieldset key={kind} className="rounded-lg border" disabled={disabled}>
            <legend className="sr-only">{label}</legend>
            <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5">
              <span className="text-sm font-medium" aria-hidden="true">
                {label}
              </span>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                aria-label={`${all ? t("ganixpkg.export.noTerms") : t("ganixpkg.export.allTerms")} (${label})`}
                onClick={() => set(sheets, !all)}
              >
                {all ? t("ganixpkg.export.noTerms") : t("ganixpkg.export.allTerms")}
              </button>
            </div>
            <ul className="grid max-h-48 gap-0.5 overflow-y-auto p-2 sm:grid-cols-2 md:grid-cols-3">
              {sheets.map((sheet) => {
                const note = noteOf?.(sheet);
                return (
                  <li key={sheet.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-accent/40">
                      <input
                        type="checkbox"
                        className="size-3.5 shrink-0 accent-primary"
                        checked={selected.has(sheetKey(sheet))}
                        onChange={(e) => set([sheet], e.target.checked)}
                      />
                      <span className="min-w-0">
                        <span className="block truncate">{sheet.name}</span>
                        {note && <span className="block text-xs text-muted-foreground">{note}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}

      {missing.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border p-3 text-sm" role="status">
          <Link2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p>
              {t("ganixpkg.data.missing", { count: missing.length })}{" "}
              <span className="text-muted-foreground">
                {missing
                  .slice(0, MAX_NAMES)
                  .map((sheet) => sheet.name)
                  .join(", ")}
                {missing.length > MAX_NAMES && "…"}
              </span>
            </p>
            <button type="button" className="text-primary hover:underline" disabled={disabled} onClick={() => set(missing, true)}>
              {t("ganixpkg.data.addMissing", { count: missing.length })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
