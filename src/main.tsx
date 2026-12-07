import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
// Initialise la traduction avant le premier rendu (langue enregistrée).
import "@/i18n";
import App from "./App";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { isLanguage, setLanguage } from "@/i18n";
import { isTauri } from "@/lib/api";
import { STARTUP_DONE_EVENT, STARTUP_WINDOW, StartupApp } from "@/components/startup/StartupApp";
import { initColorTheme } from "@/lib/colorTheme";
import { initNativeGuards, initNoAutofill } from "@/lib/nativeGuards";
import { initPanelImageSize, initProfileFrame, initTextSize } from "@/lib/preferences";
import { initAutoHideScrollbars } from "@/lib/scrollbars";
import { initErrorLog } from "@/lib/problemReport";
import { initTheme } from "@/lib/theme";
import "./index.css";

// Applique le thème (mode et couleurs) et la taille du texte avant le
// premier rendu pour éviter un flash.
initTheme();
initColorTheme();
initTextSize();
initPanelImageSize();
initProfileFrame();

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
      const saved = localStorage.getItem("ganis-language");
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
