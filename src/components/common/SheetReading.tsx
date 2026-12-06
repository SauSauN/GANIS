import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseList } from "@/lib/characters";
import { cn } from "@/lib/utils";

/** Une valeur remplie de la fiche, prête à lire. */
export interface ReadingRow {
  key: string;
  label: string;
  value: string;
  /**
   * - `short` (par défaut) : dans la grille des informations clés ;
   * - `long` : paragraphe sous son propre titre ;
   * - `tags` / `colors` : liste (JSON) en pastilles ou en carrés de couleur.
   */
  kind?: "short" | "long" | "tags" | "colors";
  /** Teinte des pastilles (classes). */
  tone?: string;
}

/**
 * Lecture d'une section de fiche (sous-onglet du second affichage, voir
 * `SheetDock`) : la description en tête, les informations courtes en
 * grille, les listes, puis chaque texte long sous son titre. Chaque bloc a
 * un « Modifier » qui ouvre la section dans l'inspecteur.
 */
export function SheetReading({ description, rows, onEdit }: { description?: string | null; rows: ReadingRow[]; onEdit: () => void }) {
  const { t } = useTranslation("characters");
  const short = rows.filter((row) => !row.kind || row.kind === "short");
  const lists = rows.filter((row) => row.kind === "tags" || row.kind === "colors");
  const long = rows.filter((row) => row.kind === "long");

  if (!description && rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ScrollText className="size-6" aria-hidden="true" />
        </span>
        <p className="text-sm text-muted-foreground">{t("reading.empty")}</p>
        <Button type="button" variant="outline" size="sm" onClick={onEdit}>
          <Pencil />
          {t("reading.fill")}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-9">
      {description && (
        <ReadingBlock title={t("reading.description")} onEdit={onEdit}>
          <p className="text-[0.95rem] leading-7 whitespace-pre-line [overflow-wrap:anywhere] text-foreground/90">{description}</p>
        </ReadingBlock>
      )}

      {short.length > 0 && (
        <ReadingBlock title={t("reading.keyInfo")} onEdit={onEdit} ruled>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b pb-4 @2xl:grid-cols-4">
            {short.map((row) => (
              <div key={row.key} className="min-w-0">
                <dt className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.label}</dt>
                <dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{row.value}</dd>
              </div>
            ))}
          </dl>
        </ReadingBlock>
      )}

      {lists.map((row) => {
        const values = parseList(row.value);
        return (
          <ReadingBlock key={row.key} title={row.label} onEdit={onEdit}>
            <div className="flex flex-wrap gap-1.5">
              {row.kind === "colors"
                ? values.map((color) => <span key={color} title={color} className="size-7 rounded-md border" style={{ backgroundColor: color }} />)
                : values.map((tag) => (
                    <span key={tag} className={cn("max-w-full rounded-full border px-2.5 py-0.5 text-sm [overflow-wrap:anywhere]", row.tone ?? "bg-muted/40")}>
                      {tag}
                    </span>
                  ))}
            </div>
          </ReadingBlock>
        );
      })}

      {long.map((row) => (
        <ReadingBlock key={row.key} title={row.label} onEdit={onEdit}>
          <p className="rounded-r-lg border-l-2 border-primary/50 bg-muted/40 px-4 py-3 text-[0.95rem] leading-7 whitespace-pre-line [overflow-wrap:anywhere]">
            {row.value}
          </p>
        </ReadingBlock>
      ))}
    </div>
  );
}

/** Titre d'un bloc de lecture, avec « Modifier » à droite. */
function ReadingBlock({ title, onEdit, ruled, children }: { title: string; onEdit: () => void; ruled?: boolean; children: ReactNode }) {
  const { t } = useTranslation("characters");
  return (
    <section className="space-y-3">
      <div className={cn("flex items-center justify-between gap-4", ruled && "border-b pb-3")}>
        <h3 className="text-lg font-semibold">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit} className="-mr-2 text-primary">
          <Pencil />
          {t("inspector.edit")}
        </Button>
      </div>
      {children}
    </section>
  );
}
