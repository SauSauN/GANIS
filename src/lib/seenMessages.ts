import { setEmptyTabsReminder } from "@/lib/preferences";
import { removeStored } from "@/lib/storage";

/**
 * Guides, tutoriels et explications affichés une seule fois sur cet appareil,
 * et questions marquées « Ne plus demander ».
 */
const SEEN_KEYS = ["ganis-guide-seen", "ganis-public-space-info-hidden", "ganis.relations.hintDismissed", "ganis.coherence.trashNoticeSeen"];
const SEEN_PREFIXES = ["ganis-tutorial-seen-", "ganis-dont-ask:"];

/** Les réaffiche tous, chacun à sa prochaine occasion. */
export function resetSeenMessages() {
  for (const key of SEEN_KEYS) removeStored(key);
  try {
    // Liste copiée d'abord : retirer une clé décale les suivantes.
    for (const key of Object.keys(localStorage)) {
      if (SEEN_PREFIXES.some((prefix) => key.startsWith(prefix))) removeStored(key);
    }
  } catch {
    /* stockage indisponible : rien n'était mémorisé */
  }
  setEmptyTabsReminder(true);
}
