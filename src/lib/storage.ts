/**
 * Accès au stockage de l'appareil (`localStorage`) pour les écrans : un seul
 * endroit qui sait que le stockage peut être indisponible ou plein. Une
 * lecture impossible renvoie `null`, une écriture impossible est ignorée :
 * l'écran garde alors son réglage par défaut.
 *
 * Les réglages globaux qui doivent se mettre à jour en direct dans tous les
 * écrans passent par `lib/preferences.ts`.
 */

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible ou plein : le réglage n'est pas gardé */
  }
}

export function removeStored(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* stockage indisponible */
  }
}

/**
 * Valeur JSON gardée sous `key`, encore à valider par l'appelant (`unknown`) :
 * `null` si elle est absente, illisible ou si le stockage est indisponible.
 */
export function readStoredJson(key: string): unknown {
  const raw = readStored(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Garde `value` en JSON sous `key` (ignoré si le stockage est indisponible). */
export function writeStoredJson(key: string, value: unknown): void {
  writeStored(key, JSON.stringify(value));
}
