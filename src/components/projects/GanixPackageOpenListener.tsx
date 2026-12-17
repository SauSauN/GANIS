import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { api, isTauri } from "@/lib/api";
import { toast } from "@/stores/toastStore";
import { ignoreError } from "@/lib/problemReport";

/** Envoyé par Rust quand un `.ganixpkg` est ouvert depuis Windows pendant que GANIS tourne. */
const OPENED_EVENT = "ganixpkg-opened";

/** Relais vers l'espace de travail affiché, qui montre l'aperçu du paquet. */
export const PACKAGE_OPENED_HERE = "ganis:ganixpkg-opened";

/**
 * Paquet `.ganixpkg` ouvert par double-clic. Un paquet s'applique à un
 * projet : dans un projet ouvert, l'espace de travail montre l'aperçu ;
 * ailleurs, un message invite à ouvrir le projet voulu (le paquet attend,
 * et s'affiche à l'ouverture du projet).
 */
export function GanixPackageOpenListener() {
  const { t } = useTranslation("projects");
  const { pathname } = useLocation();
  const inProject = pathname.startsWith("/workspace/");

  // Au lancement (double-clic sur un paquet alors que GANIS était fermé).
  useEffect(() => {
    if (!isTauri() || inProject) return;
    void api
      .hasOpenedPackage()
      .then((pending) => {
        if (pending) toast({ message: t("ganixpkg.import.openProjectFirst"), tone: "info", duration: 10000, key: "ganixpkg:open" });
      })
      .catch(ignoreError);
    // Une seule fois, au démarrage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isTauri()) return;

    const stop = listen(OPENED_EVENT, () => {
      if (inProject) window.dispatchEvent(new Event(PACKAGE_OPENED_HERE));
      else toast({ message: t("ganixpkg.import.openProjectFirst"), tone: "info", duration: 10000, key: "ganixpkg:open" });
    });

    return () => {
      void stop.then((unlisten) => unlisten());
    };
  }, [inProject, t]);

  return null;
}
