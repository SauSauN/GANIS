import { useBoardStore } from "@/stores/boardStore";
import { useCharacterStore } from "@/stores/characterStore";
import { useNoteStore } from "@/stores/noteStore";
import { useStructureStore } from "@/stores/structureStore";
import { useWorldStore } from "@/stores/worldStore";

/**
 * Le libellé d'un onglet de fiche est le nom de ce qu'elle montre (voir
 * `findFeature`) : personnage, élément du découpage (« Chapitre 3 »), note,
 * planche, fiche du monde. S'abonner à ces listes renomme l'onglet dès que
 * l'élément est renommé.
 */
export function useTabLabelSources(): void {
  useCharacterStore((state) => state.characters);
  useStructureStore((state) => state.structure);
  useNoteStore((state) => state.notes);
  useBoardStore((state) => state.boards);
  useWorldStore((state) => state.item.entries);
  useWorldStore((state) => state.species.entries);
  useWorldStore((state) => state.faction.entries);
  useWorldStore((state) => state.people.entries);
  useWorldStore((state) => state.magic.entries);
}
