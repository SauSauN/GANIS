import { api } from "@/lib/api";
import { toast, useToastStore } from "@/stores/toastStore";
import { useTrashStore } from "@/stores/trashStore";
import type { CharacterLocation, Relation, TrashKind, WorldLink } from "@/types";
import { errorText } from "@/lib/errors";
import { translate } from "@/i18n/loose";
import { elementName, refreshAfterRestore } from "@/lib/trashEvents";

/*
 * Corbeille : « Annuler » juste après une suppression, et restauration.
 *
 * Rust range chaque élément supprimé dans la corbeille (avec tout ce qui a
 * disparu avec lui) et renvoie l'identifiant de l'entrée. Le store qui a
 * supprimé appelle `announceDeletion` : un message propose « Annuler »
 * pendant quelques secondes. Plus tard, la corbeille (Projet › Corbeille)
 * permet encore de restaurer pendant 30 jours.
 */

/** `t` sans vérification des clés (type d'élément connu à l'exécution). */
const t = translate;

/** Nom à afficher pour un élément (« Sans titre » si vide). */
export function trashLabel(kind: TrashKind, label: string): string {
  // Page hors récit sans titre : Rust envoie sa sorte (« @cover »).
  if (kind === "mangaExtraPage" && label.startsWith("@")) return t(`manga:extras.kinds.${label.slice(1)}`);
  return label.trim() || t(`trash:untitled.${kind}`);
}

/** « Aldric – Mira » pour une relation. */
export function relationLabel(projectId: string, relation: Relation | undefined): string {
  return relation ? `${elementName(projectId, "character", relation.sourceId)} – ${elementName(projectId, "character", relation.targetId)}` : "";
}

/** « Aldric – Valona » pour un lien personnage ↔ lieu. */
export function placeLinkLabel(projectId: string, link: CharacterLocation | undefined): string {
  if (!link) return "";
  return `${elementName(projectId, "character", link.characterId)} – ${elementName(projectId, "location", link.locationId)}`;
}

/** « Aldric – Excalibur » pour un lien entre éléments. */
export function worldLinkLabel(projectId: string, link: WorldLink | undefined): string {
  if (!link) return "";
  return `${elementName(projectId, link.sourceKind, link.sourceId)} – ${elementName(projectId, link.targetKind, link.targetId)}`;
}

/** Dernière suppression annulable avec Ctrl+Z (tant que son message est affiché). */
let lastUndo: { toastId: number; run: () => Promise<void> } | null = null;

/** Message « … supprimé — Annuler » après une suppression. */
export function announceDeletion(projectId: string, trashId: string, kind: TrashKind, label: string) {
  useTrashStore.getState().invalidate(projectId);

  const run = async () => {
    useToastStore.getState().dismiss(toastId);
    lastUndo = null;
    await restoreFromTrash(projectId, trashId);
  };

  const toastId = toast({
    message: t(`trash:deleted.${kind}`, { name: trashLabel(kind, label) }),
    action: { label: t("trash:undo"), run },
  });

  lastUndo = { toastId, run };
}

/**
 * Suppression de plusieurs éléments à la fois (sélection multiple) : un seul
 * message « N éléments supprimés — Annuler », qui les restaure tous.
 */
export function announceDeletions(projectId: string, trashIds: string[]) {
  if (trashIds.length === 0) return;

  useTrashStore.getState().invalidate(projectId);

  const run = async () => {
    useToastStore.getState().dismiss(toastId);
    lastUndo = null;
    await restoreManyFromTrash(projectId, trashIds);
  };

  const toastId = toast({
    message: t("trash:deletedMany", { count: trashIds.length }),
    action: { label: t("trash:undo"), run },
  });

  lastUndo = { toastId, run };
}

/**
 * Ctrl+Z hors d'un champ de saisie : annule la dernière suppression si son
 * message est encore affiché. Renvoie `false` s'il n'y a rien à annuler.
 */
export function undoLastDeletion(): boolean {
  const undo = lastUndo;
  if (!undo || !useToastStore.getState().toasts.some((item) => item.id === undo.toastId)) {
    return false;
  }
  void undo.run();
  return true;
}

/** Restaure un élément de la corbeille ; affiche le résultat. */
/**
 * Restaure plusieurs éléments de la corbeille (sélection multiple). Chaque
 * module concerné est relu une seule fois ; un seul message résume le tout.
 * Retourne les identifiants restaurés.
 */
export async function restoreManyFromTrash(projectId: string, trashIds: string[]): Promise<string[]> {
  const restored: string[] = [];
  const kinds = new Set<TrashKind>();
  let failure: unknown = null;

  for (const trashId of trashIds) {
    try {
      const item = await api.restoreTrash(projectId, trashId);
      useTrashStore.getState().remove(projectId, trashId);
      kinds.add(item.kind);
      restored.push(trashId);
    } catch (error) {
      failure ??= error;
    }
  }

  for (const kind of kinds) {
    await refreshAfterRestore(projectId, kind);
  }

  if (restored.length > 0) {
    toast({ message: t("trash:restoredMany", { count: restored.length }), tone: "success" });
  }

  if (failure) {
    toast({
      message: t("trash:restoreFailedSome", { count: trashIds.length - restored.length, reason: errorText(failure) }),
      tone: "error",
    });
    // Un échec peut venir d'un élément déjà restauré avec un autre : la
    // liste est relue.
    void useTrashStore.getState().fetchTrash(projectId);
  }

  return restored;
}

export async function restoreFromTrash(projectId: string, trashId: string): Promise<boolean> {
  try {
    const item = await api.restoreTrash(projectId, trashId);
    useTrashStore.getState().remove(projectId, trashId);
    await refreshAfterRestore(projectId, item.kind);
    toast({ message: t(`trash:restored.${item.kind}`, { name: trashLabel(item.kind, item.label) }), tone: "success" });
    return true;
  } catch (error) {
    toast({ message: errorText(error), tone: "error" });
    return false;
  }
}
