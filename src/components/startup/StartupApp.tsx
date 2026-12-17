import { useEffect, useState } from "react";
import { emitTo, listen } from "@tauri-apps/api/event";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FirstRunWizard } from "@/components/startup/FirstRunWizard";
import { StartupSplash } from "@/components/startup/StartupSplash";
import { isFirstRun } from "@/lib/preferences";

/** Étiquette de la fenêtre de démarrage, créée par Rust (`open_startup_window`). */
export const STARTUP_WINDOW = "startup";

/** Événement envoyé à la fenêtre principale : langue ou niveau ont pu changer. */
export const STARTUP_DONE_EVENT = "ganis://startup-done";

/** La fenêtre principale signale qu'elle est affichable (premier rendu fait). */
export const MAIN_READY_EVENT = "ganis://main-ready";

/** Demande à la fenêtre principale si elle est déjà prête (elle a pu l'être avant). */
export const ASK_MAIN_READY_EVENT = "ganis://ask-main-ready";

/**
 * Le chargement s'arrête dès que la fenêtre principale est prête, mais pas
 * avant `SPLASH_MIN_MS` (pas de clignotement) ; au plus `SPLASH_MAX_MS`,
 * au cas où elle ne répondrait pas.
 */
const SPLASH_MIN_MS = 600;
const SPLASH_MAX_MS = 3500;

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
    let done = false;
    let mainReady = false;
    let minElapsed = false;

    const next = () => {
      if (done) return;
      done = true;
      if (isFirstRun()) {
        const win = getCurrentWindow();
        void win
          .setSize(WIZARD_SIZE)
          .then(() => win.center())
          // Taille non appliquée : l'assistant s'ouvre quand même.
          .catch(() => {})
          .finally(() => setPhase("wizard"));
      } else {
        void finish();
      }
    };

    const minTimer = window.setTimeout(() => {
      minElapsed = true;
      if (mainReady) next();
    }, SPLASH_MIN_MS);
    const maxTimer = window.setTimeout(next, SPLASH_MAX_MS);

    const stop = listen(MAIN_READY_EVENT, () => {
      mainReady = true;
      if (minElapsed) next();
    });
    // La fenêtre principale a pu être prête avant que l'on écoute. Sans
    // réponse, le délai maximal (`SPLASH_MAX_MS`) ferme quand même l'écran.
    void stop.then(() => emitTo("main", ASK_MAIN_READY_EVENT).catch(() => {}));

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      void stop.then((unlisten) => unlisten());
    };
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background" data-tauri-drag-region>
      {phase === "loading" ? <StartupSplash /> : <FirstRunWizard inWindow onDone={() => void finish()} />}
    </div>
  );
}

async function finish() {
  // La fenêtre principale relit la langue choisie, puis cette fenêtre se ferme.
  // Erreurs ignorées : la fermeture de cette fenêtre affiche de toute façon
  // la fenêtre principale (voir `open_startup_window`, lib.rs).
  await emitTo("main", STARTUP_DONE_EVENT).catch(() => {});
  await getCurrentWindow()
    .close()
    .catch(() => {});
}
