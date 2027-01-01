import { ApiError } from "@/lib/api";

/*
 * Petites fonctions communes aux magasins (Zustand).
 */

/** Message affichable pour une erreur quelconque : celui de Rust, sinon `fallback`. */
export function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Liste où `item` remplace l'élément de même identifiant, ou s'ajoute à la fin. */
export function replaceById<T extends { id: string }>(list: readonly T[], item: T): T[] {
  return [...list.filter((other) => other.id !== item.id), item];
}

/**
 * Lecture d'une liste (ou d'une fiche) depuis Rust. Sa réponse n'est
 * appliquée que si elle vaut encore :
 * - une lecture plus récente, ou `cancel` (projet quitté, déconnexion),
 *   la fait ignorer ;
 * - si ce qu'elle doit remplacer a changé entre-temps (`watch`), elle est
 *   refaite. Sans cela, une lecture lente ramènerait l'état d'avant un
 *   enregistrement, et le geste suivant pourrait le réécrire sur le disque.
 */
export function createReader(watch: () => readonly unknown[]) {
  let latest = 0;

  return {
    cancel: () => {
      latest++;
    },
    read: async <T>(load: () => Promise<T>, apply: (value: T) => void, failed: (error: unknown) => void): Promise<void> => {
      const request = ++latest;

      for (;;) {
        const before = watch();
        const changed = () => watch().some((value, index) => value !== before[index]);
        const answer = await load().then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, error }),
        );

        if (request !== latest) return;
        if (changed()) continue;
        if (!answer.ok) return failed(answer.error);

        try {
          return apply(answer.value);
        } catch (error) {
          // Réponse reçue mais inutilisable : signalée comme une lecture en échec.
          return failed(error);
        }
      }
    },
  };
}
