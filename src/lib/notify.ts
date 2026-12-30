import i18n from "@/i18n";
import { ApiError } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { toast, useToastStore } from "@/stores/toastStore";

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

/** Échecs passagers : réessayer peut suffire. Les autres (nom refusé, élément supprimé…) se corrigent d'abord. */
const RETRYABLE = ["INTERNAL", "DATABASE", "IO"];

/**
 * Échec d'une action, avec « Réessayer » quand cela peut suffire. `retry`
 * doit relire l'état du moment (voir `useRetrySave`), jamais renvoyer ce
 * qui était à l'écran au moment de l'échec.
 */
export function notifyFailure(error: unknown, message: string, key: string, retry: () => unknown) {
  const id: number = toast({
    tone: "error",
    message,
    key: `saved:${key}`,
    action:
      error instanceof ApiError && !RETRYABLE.includes(error.code)
        ? undefined
        : {
            label: i18n.t("common:actions.retry"),
            run: async () => {
              await retry();
              // Un nouvel échec ou une réussite a déjà remplacé ce message.
              useToastStore.getState().dismiss(id);
            },
          },
  });
}

/** Enregistrement refusé : ce qui s'est passé, et « Réessayer ». */
export function notifySaveFailed(error: unknown, key: string, retry: () => unknown) {
  notifyFailure(error, `${i18n.t("common:saveFailed")} ${errorText(error)}`, key, retry);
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
