import type { TrashKind } from "@/types";

/*
 * Restauration depuis la corbeille : chaque magasin s'inscrit ici pour
 * relire ses données quand un élément qui le concerne revient
 * (`onTrashRestored`), et pour donner le nom de ses éléments
 * (`registerNames`). La corbeille (`lib/trash.ts`) n'a ainsi pas à
 * connaître les magasins, qui l'utilisent eux-mêmes pour annoncer leurs
 * suppressions : plus d'importation circulaire.
 *
 * Un magasin jamais chargé n'a aucune donnée à relire ni à nommer : son
 * absence de la liste ne change rien.
 */

type Refresh = (projectId: string, kind: TrashKind) => Promise<unknown> | void;

const refreshers = new Set<Refresh>();

/** Inscrit une relecture après restauration ; renvoie de quoi la désinscrire. */
export function onTrashRestored(refresh: Refresh): () => void {
  refreshers.add(refresh);
  return () => {
    refreshers.delete(refresh);
  };
}

/** Relit les données du projet que la restauration d'un élément `kind` a pu changer. */
export async function refreshAfterRestore(projectId: string, kind: TrashKind): Promise<void> {
  const tasks: Array<Promise<unknown>> = [];
  for (const refresh of refreshers) {
    try {
      const task = refresh(projectId, kind);
      if (task) tasks.push(task);
    } catch (error) {
      tasks.push(Promise.reject(error));
    }
  }
  await Promise.allSettled(tasks);
}

/** Sortes d'éléments nommables (personnages, lieux, fiches du monde). */
export type NamedKind = "character" | "location" | "item" | "species" | "faction" | "people" | "magic";

type NameOf = (projectId: string, id: string) => string | undefined;

const names = new Map<NamedKind, NameOf>();

/** Inscrit la façon de nommer un élément d'une sorte (par le magasin qui la charge). */
export function registerNames(kind: NamedKind, nameOf: NameOf): void {
  names.set(kind, nameOf);
}

/** Nom d'un élément du projet, ou « ? » s'il n'est pas chargé. */
export function elementName(projectId: string, kind: NamedKind, id: string): string {
  return names.get(kind)?.(projectId, id) ?? "?";
}
