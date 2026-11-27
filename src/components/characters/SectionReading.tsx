import { useTranslation } from "react-i18next";
import { isFilled, useLinkedNames } from "@/components/common/SheetSummary";
import { SheetReading, type ReadingRow } from "@/components/common/SheetReading";
import { useListLabel } from "@/components/characters/fields/SpecialFields";
import type { CharacterDraft, CharacterField } from "@/lib/characters";

/** Textes qui se lisent en paragraphe, sous leur propre titre. */
const LONG_KEYS = new Set(["firstAppearance", "mainGoal", "distinctiveTrait", "accessories", "beliefs", "adversityResponse"]);

/** Teinte douce des pastilles : neutre (traits), forces, défauts. */
const TAG_TONES: Record<string, string> = {
  traits: "border-primary/20 bg-primary/10 text-primary",
  strengths: "border-success/25 bg-success/10 text-success",
  flaws: "border-destructive/20 bg-destructive/10 text-destructive",
};

/**
 * Lecture d'une section de la fiche personnage (sous-onglet du second
 * affichage, voir `SheetDock`). Seuls les champs remplis s'affichent ;
 * l'identité commence par la description, le rôle et le statut.
 */
export function SectionReading({
  projectId,
  draft,
  sectionId,
  fields,
  onEdit,
}: {
  projectId: string;
  draft: CharacterDraft;
  sectionId: string;
  fields: CharacterField[];
  onEdit: () => void;
}) {
  const { t, i18n } = useTranslation("characters");
  const listLabel = useListLabel();
  const names = useLinkedNames(projectId);
  const label = (key: string) => t(`fields.${key}` as "fields.age");

  /** Valeur lisible d'un champ rempli, selon son genre. */
  function text(field: CharacterField, value: string): string {
    switch (field.kind) {
      case "choice":
        return field.list ? listLabel(field.list, value) : value;
      case "reference":
        return names.node(value);
      case "place":
        return names.location(value);
      case "date": {
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime())
          ? value
          : date.toLocaleDateString(i18n.resolvedLanguage, { day: "numeric", month: "long", year: "numeric" });
      }
      default:
        return value;
    }
  }

  const identity = sectionId === "basic";
  const rows: ReadingRow[] = [
    // Identité : le rôle et le statut font partie des informations clés.
    ...(identity
      ? [
          { key: "role", label: label("role"), value: listLabel("role", draft.role) },
          { key: "status", label: label("status"), value: listLabel("status", draft.status) },
        ]
      : []),
    ...fields
      .filter((field) => !(identity && field.key === "description"))
      .filter((field) => isFilled(draft.fields[field.key], field.kind === "tags" || field.kind === "colors"))
      .map((field): ReadingRow => {
        const value = draft.fields[field.key].trim();
        if (field.kind === "tags") return { key: field.key, label: label(field.key), value, kind: "tags", tone: TAG_TONES[field.key] };
        if (field.kind === "colors") return { key: field.key, label: label(field.key), value, kind: "colors" };
        const long = field.kind === "longText" || LONG_KEYS.has(field.key);
        return { key: field.key, label: label(field.key), value: text(field, value), kind: long ? "long" : "short" };
      }),
  ];

  const description = identity && isFilled(draft.fields.description) ? draft.fields.description.trim() : null;
  // Identité sans rien d'autre que le rôle et le statut par défaut : on lit quand même ceux-ci.
  return <SheetReading description={description} rows={rows} onEdit={onEdit} />;
}
