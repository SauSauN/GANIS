/**
 * Brouillon après un enregistrement asynchrone.
 *
 * L'utilisateur peut continuer à écrire pendant l'enregistrement : le
 * brouillon n'est vidé (`null`) que s'il est encore celui qui a été envoyé.
 * Sinon, la saisie plus récente est gardée et reste à enregistrer.
 * (Audit du 26/11, point 3.4 : sans cela, les caractères tapés pendant
 * l'enregistrement étaient effacés.)
 */
export function draftAfterSave<T>(current: T | null, saved: T): T | null {
  return Object.is(current, saved) ? null : current;
}
