import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { PasswordInput } from "@/components/auth/AccountFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { errorText } from "@/lib/errors";

interface GanixUnlockDialogProps {
  /** Nom du `.ganix` protégé. */
  fileName: string;
  /** Ouvre le fichier ; une erreur est affichée et le mot de passe peut être corrigé. */
  onUnlock: (password: string) => Promise<void>;
  onCancel: () => void;
}

/** Mot de passe d'un `.ganix` protégé, avant l'aperçu de l'import. */
export function GanixUnlockDialog({ fileName, onUnlock, onCancel }: GanixUnlockDialogProps) {
  const { t } = useTranslation(["projects", "common"]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onUnlock(password);
    } catch (cause) {
      setError(errorText(cause, "projects:ganix.import.failed"));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <form onSubmit={(event) => void submit(event)}>
        <DialogHeader>
          <DialogTitle>{t("ganix.password.unlockTitle")}</DialogTitle>
          <DialogDescription className="break-words">{t("ganix.password.unlockDescription", { file: fileName })}</DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-2">
          <Label htmlFor="ganix-unlock">{t("ganix.password.label")}</Label>
          <PasswordInput
            id="ganix-unlock"
            autoFocus
            autoComplete="off"
            placeholder={t("ganix.password.placeholder")}
            value={password}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby="ganix-unlock-error"
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && (
            <p id="ganix-unlock-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="mt-6 gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="submit" disabled={busy || !password}>
            {busy ? t("ganix.password.unlocking") : t("ganix.password.unlock")}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
