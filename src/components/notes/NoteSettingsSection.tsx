import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, FolderLock, Heading, Lock, RefreshCw, ShieldCheck, type LucideIcon } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import { api } from "@/lib/api";
import { useNoteStore } from "@/stores/noteStore";
import { errorText } from "@/lib/errors";
import { notifyError, notifyInfo } from "@/lib/notify";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cn } from "@/lib/utils";

/** Les quatre règles des notes système, chacune avec son icône. */
const HOW: Array<{ key: "sync" | "structure" | "managed" | "plain"; icon: LucideIcon }> = [
  { key: "sync", icon: RefreshCw },
  { key: "structure", icon: Heading },
  { key: "managed", icon: Lock },
  { key: "plain", icon: FileText },
];

/**
 * Paramètres du projet › Notes : l'option « notes système » (désactivée par
 * défaut). Active, elle crée un dossier « Notes système » où la description
 * et les notes de l'auteur de chaque fiche se lisent et se modifient comme
 * des notes (voir `system_note_service`).
 */
export function NoteSettingsSection({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation("projectSettings");
  const fetchNotes = useNoteStore((s) => s.fetchNotes);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const labelId = useId();

  useEffect(() => {
    let alive = true;
    api
      .getSystemNotes(projectId)
      .then((s) => alive && setEnabled(s.enabled))
      .catch(() => alive && setEnabled(false));
    return () => {
      alive = false;
    };
  }, [projectId]);

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      const saved = await api.setSystemNotes(projectId, next, i18n.language);
      setEnabled(saved.enabled);
      notifyInfo(saved.enabled ? t("notes.enabledDone") : t("notes.disabledDone"), "settings:notes");
      void fetchNotes(projectId);
    } catch (error) {
      notifyError(errorText(error), "settings:notes");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("notes.description")}>{t("notes.title")}</TitleWithInfo>
        </CardHeader>
        <CardContent className={cardContentClass}>
          {/* Interrupteur : icône, titre et explication à gauche, bouton à droite. */}
          <div className="flex items-start gap-3">
            <FolderLock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p id={labelId} className="font-semibold">
                {t("notes.toggle")}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{t("notes.toggleHint")}</p>
            </div>
            {busy && <LoadingDots className="mt-1 size-4 text-muted-foreground" aria-hidden="true" />}
            <button
              type="button"
              role="switch"
              aria-checked={enabled === true}
              aria-labelledby={labelId}
              disabled={enabled === null || busy}
              onClick={() => void toggle(enabled !== true)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50",
                enabled ? "bg-primary" : "bg-input",
              )}
            >
              <span className={cn("inline-block size-5 rounded-full bg-background shadow transition-transform", enabled ? "translate-x-5" : "translate-x-0")} />
            </button>
          </div>

          {/* Fonctionnement : une ligne par règle (icône, titre, explication). */}
          <div className="mt-5 border-t pt-5">
            <h3 className="text-sm font-semibold text-muted-foreground">{t("notes.howTitle")}</h3>
            <ul className="mt-3 space-y-3">
              {HOW.map(({ key, icon: Icon }) => (
                <li key={key} className="flex items-start gap-3">
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{t(`notes.how.${key}.title`)}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{t(`notes.how.${key}.text`)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Rien n'est perdu en désactivant. */}
          <p className="mt-5 flex items-start gap-2.5 border-t pt-4 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t("notes.safe")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
