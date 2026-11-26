import { useTranslation } from "react-i18next";
import ganisLogo from "@/assets/ganis-logo.png";

/**
 * Écran de chargement affiché à chaque lancement, pendant que GANIS
 * vérifie l'appareil et charge ses données : le logo, puis cinq points
 * qui défilent de gauche à droite, à la manière du chargement de Windows.
 */
export function StartupSplash() {
  const { t } = useTranslation("firstRun");

  return (
    <main
      className="startup-splash flex flex-1 flex-col items-center justify-center gap-8 bg-background px-6"
      aria-busy="true"
      data-tauri-drag-region
    >
      <div className="flex flex-col items-center gap-3">
        <img src={ganisLogo} alt="" className="h-16 w-16 select-none" draggable={false} />
        <span className="text-2xl font-semibold tracking-[0.3em] text-foreground">GANIS</span>
      </div>

      <WindowsDots />

      {/* Les points suffisent à l'écran ; le texte reste pour les lecteurs d'écran. */}
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
    </main>
  );
}

/** Cinq points qui défilent de gauche à droite, décalés dans le temps (voir `.win-dots` dans index.css). */
export function WindowsDots({ className }: { className?: string }) {
  return (
    <div className={`win-dots text-primary ${className ?? ""}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}
