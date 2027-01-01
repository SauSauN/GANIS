import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { fullName } from "@/lib/characters";
import { onSessionEnd } from "@/lib/sessionCache";
import { runCoherence } from "@/lib/coherence/engine";
import type { CoherenceSnapshot } from "@/lib/coherence/types";
import { useProjectCharacters } from "@/stores/characterStore";
import { useCoherenceSettings } from "@/stores/coherenceStore";
import { useProjectLocations } from "@/stores/locationStore";
import { useProjectPlaceLinks } from "@/stores/placeLinkStore";
import { useProjectPlot } from "@/stores/plotStore";
import { useProjectRelations } from "@/stores/relationStore";
import { useProjectStructureLinks } from "@/stores/structureStore";
import { useProjectWorldLinks } from "@/stores/worldLinkStore";
import { useWorldEntries } from "@/stores/worldStore";
import type { WorldEntry, WorldModule } from "@/types";

const WORLD_MODULES: WorldModule[] = ["item", "species", "faction", "people", "magic"];
const NO_LINKS = { characters: [], locations: [], entries: [] };

/*
 * Analyse partagée : la carte « Cohérence » de chaque fiche ouverte, l'écran
 * Cohérence et la corbeille lisent les mêmes stores. Plutôt que de refaire
 * l'analyse dans chacun, le dernier résultat est gardé avec les données qui
 * l'ont produit (comparées par référence) : un seul calcul par changement,
 * quel que soit le nombre d'onglets montés.
 */
type Analysis = ReturnType<typeof runCoherence>;
let shared: { deps: readonly unknown[]; result: Analysis } | null = null;

function sharedAnalysis(deps: readonly unknown[], compute: () => Analysis): Analysis {
  if (shared && shared.deps.length === deps.length && shared.deps.every((d, i) => Object.is(d, deps[i]))) return shared.result;
  const result = compute();
  shared = { deps, result };
  return result;
}

// Fin de séance (déconnexion) : rien ne reste en mémoire.
onSessionEnd(() => {
  shared = null;
});

const entriesOf = (entries: WorldEntry[]) => entries.map((e) => ({ id: e.id, name: e.name, status: e.status }));

/**
 * Analyse de cohérence du projet : charge ce dont le moteur a besoin (fiches,
 * liens, découpage, trame, document de cohérence), construit l'instantané et
 * fait tourner les règles. L'analyse se refait dès qu'une donnée change.
 */
export function useCoherenceAnalysis(projectId: string) {
  const { t, i18n } = useTranslation("plot");
  const { structure, labelOf, failed: structureFailed } = useProjectStructure(projectId);
  const links = useProjectStructureLinks(projectId);
  const characters = useProjectCharacters(projectId);
  const locations = useProjectLocations(projectId);
  const relations = useProjectRelations(projectId);
  const worldLinks = useProjectWorldLinks(projectId);
  const placeLinks = useProjectPlaceLinks(projectId);
  const plot = useProjectPlot(projectId);
  const item = useWorldEntries(projectId, "item");
  const species = useWorldEntries(projectId, "species");
  const faction = useWorldEntries(projectId, "faction");
  const people = useWorldEntries(projectId, "people");
  const magic = useWorldEntries(projectId, "magic");
  const world = { item, species, faction, people, magic };
  const { settings, loaded: settingsLoaded, error: settingsError, change } = useCoherenceSettings(projectId);

  const untitled = t("untitled");

  const loading =
    !structure ||
    !links ||
    !characters.loaded ||
    !locations.loaded ||
    !relations.loaded ||
    !worldLinks.loaded ||
    !placeLinks.loaded ||
    plot.loading ||
    WORLD_MODULES.some((m) => !world[m].loaded) ||
    !settingsLoaded;
  const failed = Boolean(
    structureFailed ||
    characters.error ||
    locations.error ||
    relations.error ||
    worldLinks.error ||
    placeLinks.error ||
    plot.error ||
    WORLD_MODULES.some((m) => world[m].error),
  );

  const snapshot = useMemo<CoherenceSnapshot>(
    () => ({
      characters: characters.characters.map((c) => ({ id: c.id, name: fullName(c), status: c.status, fields: c.fields })),
      locations: locations.locations.map((l) => ({ id: l.id, name: l.name, parentId: l.parentId, status: l.status })),
      world: {
        item: entriesOf(item.entries),
        species: entriesOf(species.entries),
        faction: entriesOf(faction.entries),
        people: entriesOf(people.entries),
        magic: entriesOf(magic.entries),
      },
      facts: settings.facts,
      universeRules: settings.universeRules,
      relations: relations.relations,
      worldLinks: worldLinks.links,
      placeLinks: placeLinks.links,
      nodes: structure?.nodes ?? [],
      links: links ?? NO_LINKS,
      plot: plot.data,
      nodeLabel: (id) => {
        const node = structure?.nodes.find((n) => n.id === id);
        return node ? labelOf(node) : "";
      },
      untitled,
    }),
    [
      characters.characters,
      locations.locations,
      item.entries,
      species.entries,
      faction.entries,
      people.entries,
      magic.entries,
      settings.facts,
      settings.universeRules,
      relations.relations,
      worldLinks.links,
      placeLinks.links,
      structure,
      links,
      plot.data,
      labelOf,
      untitled,
    ],
  );

  // Clé du calcul partagé : les données elles-mêmes (mêmes références dans
  // tous les onglets), pas l'instantané ni `labelOf`, recréés par chaque
  // composant. La langue compte, pour les noms des éléments du découpage.
  const deps = [
    projectId,
    i18n.language,
    characters.characters,
    locations.locations,
    item.entries,
    species.entries,
    faction.entries,
    people.entries,
    magic.entries,
    relations.relations,
    worldLinks.links,
    placeLinks.links,
    structure,
    links,
    plot.data,
    settings,
    untitled,
  ];
  const result = loading ? null : sharedAnalysis(deps, () => runCoherence(snapshot, settings));

  return {
    loading,
    failed,
    /** Repères et règles illisibles : rien ne s'enregistre par-dessus. */
    settingsError,
    result,
    snapshot,
    settings,
    change,
    structure,
    labelOf,
    plot: plot.data,
    characters: characters.characters,
    locations: locations.locations,
    world: { item: item.entries, species: species.entries, faction: faction.entries, people: people.entries, magic: magic.entries } as Record<
      WorldModule,
      WorldEntry[]
    >,
  };
}
