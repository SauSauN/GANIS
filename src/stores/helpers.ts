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
