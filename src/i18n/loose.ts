import i18n from "@/i18n";

/**
 * `t` sans typage des clés.
 *
 * Les clés typées d'i18next refusent une clé construite à l'exécution
 * (`world:${kind}.statuses.${status}`) ou venue de Rust. Ces fonctions sont
 * le seul endroit où le typage est relâché : le reste du code appelle
 * `loose(t)` au lieu de répéter la conversion.
 */
export type LooseT = (key: string, options?: Record<string, unknown>) => string;

/** Variante qui peut renvoyer un objet ou un tableau (`returnObjects: true`). */
export type LooseObjectT = (key: string, options?: Record<string, unknown>) => unknown;

/** `t` (de `useTranslation` ou d'i18next) sans typage des clés. */
export function loose(t: object): LooseT {
  return t as LooseT;
}

/** Comme `loose`, pour lire des objets ou des tableaux de traductions. */
export function looseObjects(t: object): LooseObjectT {
  return t as LooseObjectT;
}

/** `i18n.t` hors des composants, sans typage des clés. */
export const translate: LooseT = (key, options) => loose(i18n.t.bind(i18n))(key, options);
