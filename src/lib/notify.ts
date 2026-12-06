import { toast } from "@/stores/toastStore";

/*
 * Retours d'enregistrement, sous forme de notification (petite fenêtre en
 * bas de l'écran) plutôt que de texte dans la page : la mise en page ne
 * bouge pas quand un message apparaît ou disparaît.
 *
 * `key` identifie la source (ex. `note:<id>`) : un enregistrement suivant
 * remplace la notification précédente au lieu d'en ajouter une.
 */

/** Durée d'une confirmation d'enregistrement (courte : c'est fréquent). */
export const SAVED_DURATION = 2500;

/** « … enregistré » : confirmation discrète. */
export function notifySaved(message: string, key?: string) {
  toast({ tone: "success", message, key: key && `saved:${key}`, duration: SAVED_DURATION });
}

/** Échec avec un message déjà rédigé. */
export function notifyError(message: string, key?: string) {
  toast({ tone: "error", message, key: key && `saved:${key}` });
}

/** Information neutre (ex. « Notes système activées »). */
export function notifyInfo(message: string, key?: string, reveal?: string) {
  // Plus long : ces messages sont plus longs à lire (chemin d'export…).
  toast({ tone: "success", message, key: key && `saved:${key}`, duration: 8000, reveal });
}

/**
 * « Fichier exporté » : son nom, et un petit bouton dossier qui ouvre
 * l'explorateur sur son emplacement. `path` : chemin complet du fichier.
 */
export function notifyExported(message: string, path: string, key?: string) {
  notifyInfo(message, key, path);
}

/** Nom d'un fichier d'après son chemin (`C:\…\Chapitre.docx` → `Chapitre.docx`). */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}
