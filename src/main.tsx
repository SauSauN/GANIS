import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
// Initialise la traduction avant le premier rendu (langue enregistrée).
import "@/i18n";
import App from "./App";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isLanguage, setLanguage } from "@/i18n";
import { isTauri } from "@/lib/api";
import { emitTo, listen } from "@tauri-apps/api/event";
import { ASK_MAIN_READY_EVENT, MAIN_READY_EVENT, STARTUP_DONE_EVENT, STARTUP_WINDOW, StartupApp } from "@/components/startup/StartupApp";
import { initColorTheme } from "@/lib/colorTheme";
import { initNativeGuards, initNoAutofill } from "@/lib/nativeGuards";
import { initCornerStyle, initPanelImageSize, initProfileFrame, initTextSize, initWriting } from "@/lib/preferences";
import { initAutoHideScrollbars } from "@/lib/scrollbars";
import { initErrorLog } from "@/lib/problemReport";
import { initTheme } from "@/lib/theme";
import "./index.css";
import { readStored } from "@/lib/storage";

// Applique le thème (mode et couleurs), l'arrondi et la taille du texte
// avant le premier rendu pour éviter un flash (aussi dans la fenêtre de
// démarrage, qui charge cette même page).
initTheme();
initColorTheme();
initCornerStyle();
initTextSize();
initPanelImageSize();
initProfileFrame();
initWriting();

// Derniers messages d'erreur, pour « Aide › Signaler un problème ».
initErrorLog();

// Les barres de défilement n'apparaissent que pendant un défilement.
initAutoHideScrollbars();

// Pas de menu contextuel natif ni de raccourcis de navigation du
// navigateur (Actualiser, Retour, Imprimer…) dans l'application.
initNativeGuards();

// Pas de propositions de textes déjà tapés sous les champs.
initNoAutofill();

// Petite fenêtre de démarrage (chargement, assistant du premier lancement) :
// même page, autre contenu. Voir `open_startup_window` côté Rust.
const isStartupWindow = isTauri() && getCurrentWindow().label === STARTUP_WINDOW;

if (isTauri() && !isStartupWindow) {
  // L'assistant a pu changer la langue pendant que cette fenêtre, cachée, se
  // chargeait : on relit la langue enregistrée quand il se termine.
  void listen(STARTUP_DONE_EVENT, () => {
    try {
      const saved = readStored("ganis-language");
      if (isLanguage(saved)) void setLanguage(saved);
    } catch {
      /* stockage indisponible : langue inchangée */
    }
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isStartupWindow ? (
      <StartupApp />
    ) : (
      <HashRouter>
        <App />
      </HashRouter>
    )}
  </React.StrictMode>,
);

// Fenêtre principale : dès son premier rendu affiché, la fenêtre de
// démarrage peut se fermer (au lieu d'attendre une durée fixe).
if (isTauri() && !isStartupWindow) {
  let ready = false;
  // Fenêtre de démarrage déjà fermée : rien à signaler.
  const signalReady = () => void emitTo(STARTUP_WINDOW, MAIN_READY_EVENT).catch(() => {});
  void listen(ASK_MAIN_READY_EVENT, () => {
    if (ready) signalReady();
  });
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      ready = true;
      signalReady();
    }),
  );
}
