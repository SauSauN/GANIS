/**
 * Lit un document JSON enregistré d'un bloc (trame, arc, planche).
 *
 * - jamais enregistré (texte vide) : objet vide ;
 * - illisible (JSON abîmé, ou autre chose qu'un objet) : `null`. L'appelant
 *   doit alors le signaler et ne rien écrire par-dessus : un document
 *   illisible n'est pas un document vide.
 */
export function readStoredDocument(data: string | null | undefined): Record<string, unknown> | null {
  if (!data) return {};
  try {
    const value: unknown = JSON.parse(data);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
