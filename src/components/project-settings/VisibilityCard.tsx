import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Globe, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TypedConfirmation, confirmationMatches } from "@/components/common/TypedConfirmation";
import { useAuthStore } from "@/stores/authStore";
import { usePendingVisibility } from "@/stores/pendingVisibilityStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSetupStore } from "@/stores/setupStore";
import type { Project } from "@/types";
import { errorText } from "@/lib/errors";
import { announceVisibility } from "@/lib/visibilityNotice";
import { cn } from "@/lib/utils";
import { IconSwap } from "@/components/common/IconSwap";
import { LoadingDots } from "@/components/common/LoadingDots";
import { notifyError } from "@/lib/notify";
import { FieldErrorLine } from "@/components/common/ErrorLine";

interface VisibilityCardProps {
  project: Project;
  /** Classes des cartes du panneau des paramètres (même apparence). */
  cardClass: string;
  cardHeaderClass: string;
}

/**
 * Visibilité du projet (paramètres → « Statut et organisation »).
 *
 * - Public → privé : le projet quittera l'espace public, partagé par les
 *   personnes qui utilisent cet ordinateur. Confirmation renforcée : le
 *   nom du projet doit être retapé (Rust le vérifie aussi). Ensuite,
 *   connecté, le changement est immédiat ; sans connexion, une connexion
 *   est demandée, puis le projet est rendu privé dans la foulée.
 * - Privé → public : confirmation explicite (« Annuler » / « Rendre
 *   public ») ; rien ne change si on annule.
 *
 * Rust vérifie la session et le propriétaire ; le store est mis à jour
 * avec la réponse, si bien que les listes de chaque espace suivent aussitôt.
 */
export function VisibilityCard({ project, cardClass, cardHeaderClass }: VisibilityCardProps) {
  const { t } = useTranslation(["projectSettings", "projects", "common"]);
  const signedIn = useAuthStore((state) => state.user !== null);
  const setVisibility = useProjectStore((state) => state.setVisibility);

  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Confirmation renforcée public → privé, et nom retapé. */
  const [privateOpen, setPrivateOpen] = useState(false);
  const [typedName, setTypedName] = useState("");
  /** Nom confirmé, transmis à la connexion quand elle est nécessaire. */
  const [confirmedName, setConfirmedName] = useState("");
  const [signInOpen, setSignInOpen] = useState(false);

  const isPublic = project.visibility === "public";
  const Icon = isPublic ? Globe : Lock;

  async function apply(target: Project["visibility"], confirmName?: string) {
    setBusy(true);

    try {
      announceVisibility(await setVisibility(project.id, target, confirmName));
    } catch (e) {
      notifyError(errorText(e, "projectSettings:visibility.failed"), "visibility");
    } finally {
      setBusy(false);
      setConfirmOpen(false);
      setPrivateOpen(false);
    }
  }

  function handleClick() {
    if (!isPublic) {
      setConfirmOpen(true);
    } else {
      setTypedName("");
      setPrivateOpen(true);
    }
  }

  const nameConfirmed = confirmationMatches(project.name, typedName);

  function confirmMakePrivate() {
    if (!nameConfirmed) return;

    if (signedIn) {
      void apply("private", typedName);
    } else {
      setConfirmedName(typedName);
      setPrivateOpen(false);
      setSignInOpen(true);
    }
  }

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <CardTitle>{t("visibility.title")}</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-wrap items-center gap-4 px-6 py-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium">
          <Icon className="h-4 w-4" />
          {t(`projects:visibility.${project.visibility}`)}
        </span>

        <Button type="button" variant="outline" disabled={busy} onClick={handleClick}>
          <IconSwap state={isPublic}>{isPublic ? <Lock className="mr-2 h-4 w-4" /> : <Globe className="mr-2 h-4 w-4" />}</IconSwap>
          {isPublic ? t("visibility.makePrivate") : t("visibility.makePublic")}
        </Button>
      </CardContent>

      {/* Confirmation : privé → public */}
      <Dialog
        role="alertdialog"
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!busy) setConfirmOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("visibility.confirmTitle")}</DialogTitle>
            <DialogDescription>{t("visibility.confirmDescription")}</DialogDescription>
          </DialogHeader>

          <DialogFooter className={FOOTER_BAND}>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmOpen(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void apply("public")}>
              {t("visibility.makePublic")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation renforcée : public → privé. Sans connexion, la
          connexion suit (« Continuer »). */}
      <Dialog
        role="alertdialog"
        open={privateOpen}
        guardInput={false}
        className="max-w-md"
        onOpenChange={(open) => {
          if (!busy) setPrivateOpen(open);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            confirmMakePrivate();
          }}
        >
          <SimpleDialogHeader title={t("visibility.privateConfirm.title")} description={t("visibility.privateConfirm.description")} />

          <TypedConfirmation
            label={t("visibility.privateConfirm.typeName")}
            expected={project.name}
            value={typedName}
            onChange={setTypedName}
            disabled={busy}
          />

          <DialogFooter className={FOOTER_BAND}>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPrivateOpen(false)}>
              {t("common:actions.cancel")}
            </Button>
            {signedIn ? (
              <Button type="submit" disabled={busy || !nameConfirmed}>
                {busy && <LoadingDots />}
                {t("visibility.makePrivate")}
              </Button>
            ) : (
              <Button type="submit" disabled={!nameConfirmed}>
                {t("visibility.privateConfirm.continue")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </Dialog>

      {/* Sans connexion : public → privé demande de se connecter */}
      <SignInToMakePrivate project={project} confirmName={confirmedName} open={signInOpen} onOpenChange={setSignInOpen} />
    </Card>
  );
}

/**
 * Pied des fenêtres de visibilité : un bandeau collé aux bords, sur un fond
 * un peu différent, séparé par un trait (comme le pied de la page de
 * connexion). Les marges négatives compensent celles de la fenêtre (p-6).
 */
const FOOTER_BAND = "-mx-6 -mb-6 mt-6 gap-2 rounded-b-xl border-t bg-muted/50 px-6 py-4 sm:justify-between sm:space-x-0";

/**
 * En-tête des deux fenêtres du passage en privé : le titre et une
 * explication courte, sans icône.
 */
function SimpleDialogHeader({ title, description }: { title: string; description: ReactNode }) {
  return (
    <DialogHeader>
      <DialogTitle className="leading-snug">{title}</DialogTitle>
      <DialogDescription className="leading-relaxed">{description}</DialogDescription>
    </DialogHeader>
  );
}

// ----------------------------------------------------------------------------
// Connexion pour rendre privé
// ----------------------------------------------------------------------------

function SignInToMakePrivate({
  project,
  confirmName,
  open,
  onOpenChange,
}: {
  project: Project;
  /** Nom du projet retapé dans la confirmation renforcée. */
  confirmName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(["projectSettings", "login", "projects", "common"]);
  const navigate = useNavigate();

  const login = useAuthStore((state) => state.login);
  const authError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const needsSetup = useSetupStore((state) => state.needsSetup);
  const setVisibility = useProjectStore((state) => state.setVisibility);
  const requestPending = usePendingVisibility((state) => state.request);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  /** Champ en cause quand l'erreur vient de la saisie. */
  const [missing, setMissing] = useState<"username" | "password" | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setPassword("");
    setLocalError(null);
    clearError();
    onOpenChange(false);
  }

  /**
   * La connexion se termine ailleurs (création de compte, configuration
   * initiale, clé de récupération) : le tableau de bord rendra le projet
   * privé à l'arrivée du compte.
   */
  function continueElsewhere(path: string) {
    requestPending(project.id, confirmName);
    onOpenChange(false);
    navigate(path);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setMissing(null);

    if (!username.trim()) {
      setMissing("username");
      document.getElementById("visibility-username")?.focus();
      return;
    }
    if (!password) {
      setMissing("password");
      document.getElementById("visibility-password")?.focus();
      return;
    }

    setBusy(true);

    // Le projet reste ouvert pendant la connexion.
    const ok = await login(username.trim(), password, { keepWorkspace: true });

    if (!ok) {
      setBusy(false);
      return;
    }

    setPassword("");

    // Compte tout juste chiffré : sa clé de récupération doit d'abord être
    // notée (page de connexion), le changement suivra.
    if (useAuthStore.getState().pendingRecoveryKey) {
      setBusy(false);
      continueElsewhere("/login");
      return;
    }

    try {
      announceVisibility(await setVisibility(project.id, "private", confirmName));
      setBusy(false);
      onOpenChange(false);
    } catch (e) {
      // Connecté, mais le changement a échoué : le message reste affiché,
      // le bouton « Rendre privé » de la carte permet de réessayer.
      setLocalError(errorText(e, "projectSettings:visibility.failed"));
      setBusy(false);
    }
  }

  const shownError = localError ?? authError;

  return (
    <Dialog open={open} className="max-w-md" onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <SimpleDialogHeader title={t("visibility.signIn.title")} description={t("visibility.signIn.description", { name: project.name })} />

      {needsSetup ? (
        <DialogFooter className={FOOTER_BAND}>
          <Button type="button" variant="outline" onClick={close}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="button" onClick={() => continueElsewhere("/setup")}>
            {t("visibility.signIn.setupFirst")}
          </Button>
        </DialogFooter>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="visibility-username">{t("login:username")}</Label>
            <Input
              id="visibility-username"
              placeholder={t("common:placeholders.username")}
              autoComplete="username"
              autoFocus
              value={username}
              disabled={busy}
              aria-invalid={missing === "username" ? true : undefined}
              aria-describedby={missing === "username" ? "visibility-username-error" : undefined}
              onChange={(e) => {
                setUsername(e.target.value);
                setMissing((current) => (current === "username" ? null : current));
              }}
            />
            <FieldErrorLine id="visibility-username-error" message={missing === "username" ? t("login:errors.usernameRequired") : null} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="visibility-password">{t("login:password")}</Label>
            <Input
              id="visibility-password"
              placeholder={t("common:placeholders.password")}
              type="password"
              autoComplete="current-password"
              value={password}
              disabled={busy}
              aria-invalid={missing === "password" ? true : undefined}
              aria-describedby={missing === "password" ? "visibility-password-error" : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                setMissing((current) => (current === "password" ? null : current));
              }}
            />
            <FieldErrorLine
              id="visibility-password-error"
              message={missing === "password" ? t("login:errors.passwordRequired") : shownError}
              className="min-h-8"
            />
          </div>

          {/* Bandeau du bas, comme le pied de la page de connexion :
              Annuler tout à gauche, se connecter à droite, puis le lien
              pour créer un compte. */}
          <div className={cn(FOOTER_BAND, "!mt-2 space-y-3")}>
            <DialogFooter className="gap-2 sm:justify-between sm:space-x-0">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t("common:actions.cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <LoadingDots />}
                {t("visibility.signIn.submit")}
              </Button>
            </DialogFooter>

            <p className="text-center text-sm text-muted-foreground">
              {t("login:noAccount")}{" "}
              <button
                type="button"
                onClick={() => continueElsewhere("/register")}
                disabled={busy}
                className="text-primary underline-offset-4 hover:underline disabled:opacity-50"
              >
                {t("login:createAccount")}
              </button>
            </p>
          </div>
        </form>
      )}
    </Dialog>
  );
}
