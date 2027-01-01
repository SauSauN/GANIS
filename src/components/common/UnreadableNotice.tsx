import { useTranslation } from "react-i18next";

/**
 * Réglage ou donnée illisible (abîmée) : le dire là où elle devrait
 * s'afficher, sinon elle passerait pour vide. Le moteur refuse de toute
 * façon d'écrire par-dessus (`stored_json.rs`).
 */
export function UnreadableNotice() {
  const { t } = useTranslation("errors");

  return (
    <p role="alert" className="text-sm leading-6 text-destructive">
      {t("stored.unreadable")} {t("hints.stored.unreadable")}
    </p>
  );
}
