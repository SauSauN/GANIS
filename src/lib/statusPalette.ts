/**
 * Palette commune des pastilles de statut (roman, intrigue, série, manga).
 * Une étape a la même couleur dans tous les modules : à faire en gris,
 * brouillon en ambre, à revoir en rouge, relu en bleu, terminé en vert.
 * Codes hexadécimaux : les pastilles s'en servent aussi pour leur dégradé.
 */
export const STATUS_PALETTE = {
  idle: "#94a3b8",
  plan: "#6d8ee0",
  draft: "#e3a21a",
  review: "#e0483d",
  checked: "#2b7de9",
  done: "#1fa37a",
} as const;
