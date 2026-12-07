/**
 * Aides de lecture des données enregistrées de la trame (textes bornés,
 * identifiants). Internes à `plot*.ts` : non réexportées par `plot.ts`.
 */

export const MAX_TEXT = 20_000;
export const MAX_TITLE = 200;
export const COLOR = /^#[0-9a-f]{6}$/i;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const str = (value: unknown, max = MAX_TEXT) => (typeof value === "string" ? value.slice(0, max) : "");
export const idOrNull = (value: unknown) => (typeof value === "string" && value ? value : null);
export const ids = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string" && v.length > 0))] : []);
