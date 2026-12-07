import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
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
export function SheetReading({
  description,
  rows,
  onEdit,
  fillInActions = false,
}: {
  description?: string | null;
  rows: ReadingRow[];
  onEdit: () => void;
  /**
   * Fiche vide : « Remplir » est déjà dans la ligne des boutons de la carte
   * (`actions`, voir `SheetFillButton`) ; ici, seulement le cadre vide.
   */
  fillInActions?: boolean;
}) {
  const { t } = useTranslation("characters");
  const short = rows.filter((row) => !row.kind || row.kind === "short");
  const lists = rows.filter((row) => row.kind === "tags" || row.kind === "colors");
  const long = rows.filter((row) => row.kind === "long");

  if (!description && rows.length === 0) {
    // Cadre vide : icône et texte seulement ; le bouton est au-dessus, à droite,
    // à la place et au format de « Ajouter un lien » (boutons d'une carte).
    if (fillInActions) return <SheetTabEmpty icon={ScrollText} text={t("reading.empty")} />;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <SheetFillButton onEdit={onEdit} />
        </div>
        <SheetTabEmpty icon={ScrollText} text={t("reading.empty")} />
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

/** « Remplir » d'une section vide, à la place des boutons d'une carte (comme « Relier une planche »). */
export function SheetFillButton({ onEdit }: { onEdit: () => void }) {
  const { t } = useTranslation("characters");
  return (
    <Button type="button" variant="outline" onClick={onEdit}>
      <Pencil />
      {t("reading.fill")}
    </Button>
  );
}
