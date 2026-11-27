import { useTranslation } from "react-i18next";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { fullName, parseList } from "@/lib/characters";
import { useProjectCharacters } from "@/stores/characterStore";
import { useProjectLocations } from "@/stores/locationStore";

/**
 * Noms lisibles des éléments liés depuis une fiche (élément du découpage,
 * lieu, personnage). Un lien vers un élément supprimé garde son texte.
 */
export function useLinkedNames(projectId: string) {
  const { t } = useTranslation("characters");
  const { structure, labelOf } = useProjectStructure(projectId);
  const { locations } = useProjectLocations(projectId);
  const { characters } = useProjectCharacters(projectId);

  return {
    node: (id: string) => {
      const node = structure?.nodes.find((item) => item.id === id);
      return node ? labelOf(node) : t("reference.deleted");
    },
    location: (id: string) => locations.find((item) => item.id === id)?.name ?? id,
    character: (id: string) => {
      const character = characters.find((item) => item.id === id);
      return character ? fullName(character) : id;
    },
  };
}

/** Une valeur est remplie (une liste vide compte comme vide). */
export function isFilled(value: string | undefined, list = false): value is string {
  const text = value?.trim();
  if (!text) return false;
  return list ? parseList(text).length > 0 : true;
}
