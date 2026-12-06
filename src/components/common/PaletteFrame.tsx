import type { CSSProperties } from "react";
import { paletteRing } from "@/components/characters/PortraitPicker";

/** Épaisseur du cadre des photos (Paramètres › Apparence). */
const FRAME_WIDTH = "var(--profile-frame-width, 5px)";

/**
 * Cadre aux couleurs de la palette d'une fiche (lieu, objet, faune et
 * flore…), comme l'anneau autour de la photo d'un personnage.
 *
 * L'anneau est dessiné dans la bordure du cadre blanc (`profile-frame`),
 * avec la même épaisseur : choisir une couleur ne déplace ni ne
 * redimensionne l'image. `backdrop` : fond affiché sous l'image (fiche sans
 * image). Sans couleur, renvoie `backdrop` tel quel.
 */
export function paletteFrameStyle(colors: string[], backdrop?: CSSProperties): CSSProperties | undefined {
  const ring = paletteRing(colors);
  if (!ring) return backdrop;

  // Une couleur seule devient une image, pour pouvoir la superposer au fond.
  const ringImage = colors.length === 1 ? `linear-gradient(${ring}, ${ring})` : ring;
  const fill = backdrop?.backgroundImage;
  const boxes = fill ? "padding-box, border-box" : "border-box";

  return {
    ...backdrop,
    // Toujours visible, même si le cadre blanc est désactivé.
    borderWidth: FRAME_WIDTH,
    borderColor: "transparent",
    backgroundImage: fill ? `${fill}, ${ringImage}` : ringImage,
    backgroundOrigin: boxes,
    backgroundClip: boxes,
  };
}
