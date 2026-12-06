/**
 * Taille maximale d'un fichier importé (manuscrit, scénario), vérifiée
 * AVANT de le lire : un fichier énorme, lu en entier puis converti, peut
 * figer ou faire planter la fenêtre. Le plafond de Rust (2 millions de
 * caractères pour un manuscrit) ne s'applique qu'après la lecture.
 */

/** Fichier trop gros pour être importé. `maxMb` : plafond, en Mo. */
export class FileTooLargeError extends Error {
  constructor(readonly maxMb: number) {
    super(`Fichier trop volumineux (plus de ${maxMb} Mo)`);
    this.name = "FileTooLargeError";
  }
}

/** Lève `FileTooLargeError` si le fichier dépasse `maxBytes`. */
export function assertImportSize(file: Pick<File, "size">, maxBytes: number): void {
  if (file.size > maxBytes) throw new FileTooLargeError(Math.round(maxBytes / (1024 * 1024)));
}
