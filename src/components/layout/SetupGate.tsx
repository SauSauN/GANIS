import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation } from "react-router-dom";
import { FirstRunWizard } from "@/components/startup/FirstRunWizard";
import { StartupSplash } from "@/components/startup/StartupSplash";
import { isTauri } from "@/lib/api";
import { isFirstRun } from "@/lib/preferences";
import { Button } from "@/components/ui/button";
import { useSetupStore } from "@/stores/setupStore";
import { DataLost } from "@/components/auth/DataLost";
import { DeviceLocked } from "@/components/auth/DeviceLocked";

const SETUP_PATH = "/setup";

/**
 * Pages liées aux comptes : sans aucun compte, elles mènent à l'assistant.
 */
const ACCOUNT_PATHS = ["/login", "/register", "/recover"];

/**
 * Dans l'application, le chargement et l'assistant du premier lancement ont
 * leur propre petite fenêtre (`StartupApp`) : la fenêtre principale, cachée
 * pendant ce temps, n'en a pas besoin. Dans un simple navigateur (aperçu de
 * développement), ils s'affichent dans la page : chargement d'au moins
 * 3,5 s (un passage complet des points), puis l'assistant.
 */
const IN_PAGE_STARTUP = !isTauri();
const SPLASH_MIN_MS = IN_PAGE_STARTUP ? 3500 : 0;

/**
 * Impose l'assistant de configuration initiale pour les pages de compte
 * tant qu'aucun compte n'existe, et le rend inaccessible ensuite.
 *
 * - aucun compte → connexion, inscription et récupération redirigent vers
 *   /setup. L'accueil et les projets publics (« Commencer ») restent
 *   utilisables sans aucun compte ;
 * - configuration faite → /setup redirige vers l'accueil.
 */
export function SetupGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation("common");
  const needsSetup = useSetupStore((state) => state.needsSetup);
  const error = useSetupStore((state) => state.error);
  const check = useSetupStore((state) => state.check);
  const deviceLock = useSetupStore((state) => state.deviceLock);
  const dataLoss = useSetupStore((state) => state.dataLoss);

  const location = useLocation();

  // Écran de chargement : reste affiché au moins SPLASH_MIN_MS.
  const [splashDone, setSplashDone] = useState(SPLASH_MIN_MS === 0);
  // Assistant du premier lancement : une seule fois sur cet appareil.
  const [firstRun, setFirstRun] = useState(() => IN_PAGE_STARTUP && isFirstRun());

  useEffect(() => {
    void check();
    if (SPLASH_MIN_MS === 0) return;
    const timer = window.setTimeout(() => setSplashDone(true), SPLASH_MIN_MS);
    return () => window.clearTimeout(timer);
  }, [check]);

  // Données chiffrées sans clé d'appareil : rien d'autre n'est possible.
  if (deviceLock) {
    return <DeviceLocked issue={deviceLock} />;
  }

  // Base des comptes et des clés perdue : la restaurer avant tout.
  if (dataLoss) {
    return <DataLost kind={dataLoss} />;
  }

  if (error) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p role="alert" className="max-w-md text-sm text-destructive">
          {error}
        </p>

        <Button variant="outline" onClick={() => void check()}>
          {t("actions.retry")}
        </Button>
      </main>
    );
  }

  if (needsSetup === null || !splashDone) {
    return <StartupSplash />;
  }

  // Juste après l'installation : langue et niveau, avant toute autre page.
  if (firstRun) {
    return <FirstRunWizard onDone={() => setFirstRun(false)} />;
  }

  const onSetupPage = location.pathname === SETUP_PATH;

  if (needsSetup && ACCOUNT_PATHS.includes(location.pathname)) {
    return <Navigate to={SETUP_PATH} replace />;
  }

  if (!needsSetup && onSetupPage) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
