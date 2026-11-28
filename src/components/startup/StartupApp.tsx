import { useEffect, useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FirstRunWizard } from "@/components/startup/FirstRunWizard";
import { StartupSplash } from "@/components/startup/StartupSplash";
import { isFirstRun } from "@/lib/preferences";

/** Étiquette de la fenêtre de démarrage, créée par Rust (`open_startup_window`). */
export const STARTUP_WINDOW = "startup";

/** Événement envoyé à la fenêtre principale : langue ou niveau ont pu changer. */
export const STARTUP_DONE_EVENT = "ganis://startup-done";

/**
 * Durée minimale du chargement : un passage complet des points (3,2 s, voir
 * `.win-dots` dans index.css). La fenêtre principale se charge pendant ce temps.
 */
const SPLASH_MIN_MS = 3500;

/** Taille de la fenêtre pendant l'assistant (le chargement : 525 × 320, voir Rust). */
const WIZARD_SIZE = new LogicalSize(700, 600);

/**
 * Contenu de la petite fenêtre de démarrage, au centre de l'écran : le
 * chargement, puis, au premier lancement seulement, l'assistant. Fermer
 * cette fenêtre affiche la fenêtre principale (côté Rust).
 */
export function StartupApp() {
  const [phase, setPhase] = useState<"loading" | "wizard">("loading");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isFirstRun()) {
        const win = getCurrentWindow();
        void win
          .setSize(WIZARD_SIZE)
          .then(() => win.center())
          .catch(() => {})
          .finally(() => setPhase("wizard"));
      } else {
        void finish();
      }
    }, SPLASH_MIN_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background" data-tauri-drag-region>
      {phase === "loading" ? <StartupSplash /> : <FirstRunWizard inWindow onDone={() => void finish()} />}
    </div>
  );
}

async function finish() {
  // La fenêtre principale relit la langue choisie, puis cette fenêtre se ferme.
  await emitTo("main", STARTUP_DONE_EVENT).catch(() => {});
  await getCurrentWindow()
    .close()
    .catch(() => {});
}
