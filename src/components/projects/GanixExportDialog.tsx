import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { FilePasswordFields, useFilePassword } from "@/components/common/FilePasswordFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useGanixExportStore, type GanixExportChoice } from "@/lib/ganixExport";

/** Fenêtre de la question posée par `askGanixExport` (voir `lib/ganixExport`). */
export function GanixExportDialog() {
  const pending = useGanixExportStore((state) => state.pending);
  const answer = useGanixExportStore((state) => state.answer);

  // Contenu recréé à chaque question : aucun mot de passe ne reste saisi.
  return pending && <ExportQuestion name={pending.project.name} isPrivate={pending.project.visibility !== "public"} onAnswer={answer} />;
}

interface ExportQuestionProps {
  name: string;
  isPrivate: boolean;
  onAnswer: (choice: GanixExportChoice | null) => void;
}

function ExportQuestion({ name, isPrivate, onAnswer }: ExportQuestionProps) {
  const { t } = useTranslation(["projects", "common"]);
  const [protect, setProtect] = useState(false);
  const password = useFilePassword();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!protect) return onAnswer({ password: null });

    const chosen = password.submit();
    if (chosen !== null) onAnswer({ password: chosen });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onAnswer(null)}>
      <form onSubmit={submit}>
        <DialogHeader>
          <DialogTitle>{t("ganix.export.ask.title", { name })}</DialogTitle>
          <DialogDescription>{t("ganix.export.ask.description")}</DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <p id="ganix-protect" className="text-sm font-medium">
              {t("ganix.export.ask.protect")}
            </p>
            <Switch checked={protect} labelledBy="ganix-protect" onClick={() => setProtect((value) => !value)} />
          </div>

          {protect ? (
            <FilePasswordFields value={password} />
          ) : (
            <p className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm">
              {t(isPrivate ? "ganix.export.ask.unprotectedPrivate" : "ganix.export.ask.unprotected")}
            </p>
          )}
        </div>

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="ghost" onClick={() => onAnswer(null)}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="submit">{t("ganix.export.ask.confirm")}</Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
