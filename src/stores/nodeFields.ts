import i18n from "@/i18n";
import { api } from "@/lib/api";
import { createFieldQueue } from "@/lib/saveQueue";
import { episodeFieldsOf } from "@/lib/series";
import { useStructureStore } from "@/stores/structureStore";
import type { EpisodeFields, NovelFields, StructureNode } from "@/types";

/*
 * Champs des fiches du découpage, enregistrés un par un depuis la fiche ou
 * depuis un tableau de suivi (voir `createFieldQueue`).
 */

const novelFieldsOf = (node: StructureNode): NovelFields => ({
  wordGoal: node.wordGoal,
  writingStatus: node.writingStatus,
  narrativePerson: node.narrativePerson,
  narrativeTense: node.narrativeTense,
});

function nodeFields<F>(prefix: string, fieldsOf: (node: StructureNode) => F, write: (projectId: string, nodeId: string, fields: F) => Promise<StructureNode>) {
  const push = createFieldQueue<F>({
    prefix,
    current: (projectId, nodeId) => {
      const { projectId: opened, structure } = useStructureStore.getState();
      const node = opened === projectId ? structure?.nodes.find((item) => item.id === nodeId) : undefined;
      return node && fieldsOf(node);
    },
    write: async (projectId, nodeId, fields) => useStructureStore.getState().applyNode(projectId, await write(projectId, nodeId, fields)),
  });

  return (projectId: string, node: StructureNode, changes: Partial<F>) =>
    push(projectId, node.id, fieldsOf(node), changes, i18n.t("unsaved:items.sheet", { name: node.title }));
}

/** Fiche d'un épisode ou d'une séquence : logline, durée visée, statut, scénariste, échéance. */
export const saveEpisodeFields = nodeFields<EpisodeFields>("episode", episodeFieldsOf, api.setSeriesEpisode);

/** Fiche d'un élément de roman : objectif de mots, état de rédaction, narration. */
export const saveNovelFields = nodeFields<NovelFields>("novel", novelFieldsOf, api.setStructureNodeNovel);
