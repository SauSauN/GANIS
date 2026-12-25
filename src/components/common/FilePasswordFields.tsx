import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { TriangleAlert } from "lucide-react";
import { FieldError, PasswordInput } from "@/components/auth/AccountFields";
import { Label } from "@/components/ui/label";
import { checkPassword, type ValidationIssue } from "@/lib/validators";
import { useAuthStore } from "@/stores/authStore";

/**
 * Nouveau mot de passe d'un fichier (export `.ganix`, copies externes) :
 * mêmes règles que celui du compte. Les erreurs apparaissent à l'envoi,
 * puis suivent la saisie.
 */
export function useFilePassword() {
  const username = useAuthStore((state) => state.user?.username ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const passwordIssue: ValidationIssue | null = checkPassword(password, username);
  const confirmIssue: ValidationIssue | null = password === confirm ? null : "passwordMismatch";

  return {
    password,
    confirm,
    setPassword,
    setConfirm,
    passwordIssue: submitted ? passwordIssue : null,
    confirmIssue: submitted ? confirmIssue : null,
    /** À l'envoi : le mot de passe s'il est valable, sinon `null` et les erreurs s'affichent. */
    submit: (): string | null => {
      setSubmitted(true);
      return passwordIssue || confirmIssue ? null : password;
    },
  };
}

interface FilePasswordFieldsProps {
  value: ReturnType<typeof useFilePassword>;
  disabled?: boolean;
}

export function FilePasswordFields({ value, disabled }: FilePasswordFieldsProps) {
  const { t } = useTranslation(["projects", "common"]);
  const id = useId();

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${id}-password`}>{t("ganix.password.new")}</Label>
        <PasswordInput
          id={`${id}-password`}
          autoComplete="new-password"
          placeholder={t("common:placeholders.newPassword")}
          value={value.password}
          disabled={disabled}
          aria-invalid={value.passwordIssue ? true : undefined}
          aria-describedby={`${id}-password-error`}
          onChange={(event) => value.setPassword(event.target.value)}
        />
        <FieldError id={`${id}-password-error`} issue={value.passwordIssue} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-confirm`}>{t("ganix.password.confirm")}</Label>
        <PasswordInput
          id={`${id}-confirm`}
          autoComplete="new-password"
          placeholder={t("common:placeholders.confirmPassword")}
          value={value.confirm}
          disabled={disabled}
          aria-invalid={value.confirmIssue ? true : undefined}
          aria-describedby={`${id}-confirm-error`}
          onChange={(event) => value.setConfirm(event.target.value)}
        />
        <FieldError id={`${id}-confirm-error`} issue={value.confirmIssue} />
      </div>

      <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        {t("ganix.password.forgotten")}
      </p>
    </div>
  );
}
