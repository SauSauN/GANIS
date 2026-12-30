import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { RecoveryKeyPanel } from "@/components/auth/RecoveryKeyPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EMAIL_RECOVERY_ENABLED } from "@/lib/emailRecovery";
import { RECOVERY_KEY_ENABLED } from "@/lib/recoveryKey";
import { useAuthStore } from "@/stores/authStore";
import { FieldErrorLine } from "@/components/common/ErrorLine";

type LoginIssue = "usernameRequired" | "passwordRequired";

export default function Login() {
  const navigate = useNavigate();
  const { t } = useTranslation(["login", "common"]);
  const { login, loading, error, clearError } = useAuthStore();
  const user = useAuthStore((state) => state.user);
  const pendingRecoveryKey = useAuthStore((state) => state.pendingRecoveryKey);
  const clearPendingRecoveryKey = useAuthStore((state) => state.clearPendingRecoveryKey);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // On garde le code du problème (pas le texte) : le message suit la langue
  // même si elle change pendant qu'il est affiché.
  const [localIssue, setLocalIssue] = useState<LoginIssue | null>(null);

  useEffect(() => clearError(), [clearError]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalIssue(null);

    if (!username.trim()) {
      setLocalIssue("usernameRequired");
      document.getElementById("username")?.focus();
      return;
    }
    if (!password) {
      setLocalIssue("passwordRequired");
      document.getElementById("password")?.focus();
      return;
    }

    const ok = await login(username.trim(), password);
    if (!ok) return;

    setPassword("");

    // Compte créé avant le chiffrement : il vient d'être chiffré, sa clé de
    // récupération est d'abord montrée (une seule fois).
    if (!useAuthStore.getState().pendingRecoveryKey) {
      navigate("/dashboard", { replace: true });
    }
  }

  function onRecoveryKeyConfirmed() {
    clearPendingRecoveryKey();
    navigate("/dashboard", { replace: true });
  }

  const usernameError = localIssue === "usernameRequired" ? t("errors.usernameRequired") : null;
  // Sous le mot de passe, aussi, l'échec de la connexion (Rust, encore en français).
  const passwordError = localIssue === "passwordRequired" ? t("errors.passwordRequired") : localIssue ? null : error;

  if (pendingRecoveryKey) {
    return (
      <main className="flex flex-1 items-center justify-center bg-background px-4 py-6">
        <Card className="w-full max-w-lg">
          <CardContent className="py-2">
            <RecoveryKeyPanel
              recoveryKey={pendingRecoveryKey}
              username={user?.username ?? username.trim()}
              context="migrated"
              onConfirmed={onRecoveryKeyConfirmed}
            />
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="relative flex flex-1 items-center justify-center bg-background px-4 py-6">
      <Card className="w-full max-w-md">
        <form onSubmit={onSubmit}>
          <CardHeader>
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription>{t("subtitle")}</CardDescription>
          </CardHeader>

          <CardContent className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">{t("username")}</Label>
              <Input
                id="username"
                placeholder={t("common:placeholders.username")}
                autoComplete="username"
                value={username}
                aria-invalid={usernameError ? true : undefined}
                aria-describedby={usernameError ? "username-error" : undefined}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (usernameError) setLocalIssue(null);
                }}
              />
              <FieldErrorLine id="username-error" message={usernameError} />
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor="password">{t("password")}</Label>
                {(EMAIL_RECOVERY_ENABLED || RECOVERY_KEY_ENABLED) && (
                  <Link
                    to={EMAIL_RECOVERY_ENABLED ? "/recover-email" : "/recover"}
                    className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {t("forgotPassword")}
                  </Link>
                )}
              </div>
              <Input
                id="password"
                placeholder={t("common:placeholders.password")}
                type="password"
                autoComplete="current-password"
                value={password}
                aria-invalid={localIssue === "passwordRequired" ? true : undefined}
                aria-describedby={passwordError ? "password-error" : undefined}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (localIssue === "passwordRequired") setLocalIssue(null);
                }}
              />
              {/* Deux lignes : le refus de connexion est un long message. */}
              <FieldErrorLine id="password-error" message={passwordError} className="min-h-8" />
            </div>
          </CardContent>

          <CardFooter className="mt-4 flex-col gap-3">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t("submitting") : t("submit")}
            </Button>
            <p className="text-sm text-muted-foreground">
              {t("noAccount")}{" "}
              <Link to="/register" className="text-primary underline-offset-4 hover:underline">
                {t("createAccount")}
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
