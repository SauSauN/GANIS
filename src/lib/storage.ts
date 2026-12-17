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
