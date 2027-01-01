import { Navigate, Route, Routes } from "react-router-dom";

import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { SetupGate } from "@/components/layout/SetupGate";
import { TitleBar } from "@/components/layout/TitleBar";
import { UnsavedChangesGuard } from "@/components/layout/UnsavedChangesGuard";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { HelpDialogs } from "@/components/layout/HelpDialogs";
import { IdleLock } from "@/components/layout/IdleLock";
import { GanixProgress } from "@/components/projects/GanixProgress";
import { PendingExternalDocuments } from "@/components/documents/PendingExternalDocuments";
import { GanixOpenListener } from "@/components/projects/GanixOpenListener";
import { GanixPackageOpenListener } from "@/components/projects/GanixPackageOpenListener";
import { ShortcutHandler } from "@/components/layout/ShortcutHandler";
import { TextEditMenu } from "@/components/layout/TextEditMenu";
import { Toaster } from "@/components/layout/Toaster";
import { GanixExportDialog } from "@/components/projects/GanixExportDialog";
import { GlobalConfirm } from "@/components/layout/GlobalConfirm";

import Welcome from "@/pages/Welcome";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import Recover from "@/pages/Recover";
import RecoverEmail from "@/pages/RecoverEmail";
import Setup from "@/pages/Setup";
import Dashboard from "@/pages/Dashboard";
import Workspace from "@/pages/Workspace";
import { useReloadStore, WORKSPACE_RELOAD } from "@/stores/reloadStore";
import Settings from "@/pages/Settings";
import Packages from "@/pages/Packages";
import Activity from "@/pages/Activity";
import ThemeEditor from "@/pages/ThemeEditor";
import { TitleTooltips } from "@/components/layout/TitleTooltips";

export default function App() {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {/* ------------------------------------------------------------------ */}
      {/* Barre de titre                                                       */}
      {/* ------------------------------------------------------------------ */}

      <TitleBar />

      {/* Modifications non enregistrées : question avant de quitter */}
      <UnsavedChangesGuard />

      {/* Raccourcis clavier, fenêtres d'aide et messages temporaires */}
      <ShortcutHandler />
      <TextEditMenu />
      <HelpDialogs />
      <Toaster />
      <TitleTooltips />

      {/* Avancement de l'export / import .ganix */}
      <GanixProgress />
      {/* .ganix ouvert par double-clic pendant que GANIS tourne */}
      <GanixOpenListener />
      <GanixPackageOpenListener />

      {/* Verrouillage après inactivité (option des paramètres du compte) */}
      <IdleLock />

      {/* Modifications faites dans une autre application, restées en attente */}
      <PendingExternalDocuments />

      {/* ------------------------------------------------------------------ */}
      {/* Contenu principal                                                    */}
      {/* ------------------------------------------------------------------ */}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Une erreur d'affichage montre un écran de secours, pas une fenêtre vide. */}
        <ErrorBoundary scope="app">
          {/* Impose la configuration initiale tant qu'aucun compte n'existe */}
          <SetupGate>
            <Routes>
              {/* ============================================================ */}
              {/* Configuration initiale (premier lancement)                    */}
              {/* ============================================================ */}

              <Route path="/setup" element={<Setup />} />

              {/* ============================================================ */}
              {/* Routes publiques                                              */}
              {/* ============================================================ */}

              <Route path="/" element={<Welcome />} />

              <Route path="/login" element={<Login />} />

              <Route path="/register" element={<Register />} />

              {/* Mot de passe oublié : clé de récupération */}
              <Route path="/recover" element={<Recover />} />

              {/* Mot de passe oublié : code envoyé par e-mail (Supabase) */}
              <Route path="/recover-email" element={<RecoverEmail />} />

              {/* ============================================================ */}
              {/* Projets : avec ou sans connexion                              */}
              {/* ============================================================ */}
              {/* Sans connexion (« Commencer ») : projets publics seulement.   */}
              {/* Connecté : projets privés du compte et projets publics.       */}

              <Route element={<ProtectedRoute allowGuest />}>
                {/* Tableau de bord */}
                <Route path="/dashboard" element={<Dashboard />} />

                {/* Espace de travail d'un projet */}
                <Route path="/workspace/:projectId" element={<ReloadableWorkspace />} />

                {/* Paramètres généraux : sans compte, seulement ce qui est
                    propre à l'appareil (apparence, enregistrement, notifications). */}
                <Route path="/settings" element={<Settings />} />

                {/* Packages : thèmes système et créations de l'utilisateur */}
                <Route path="/packages" element={<Packages />} />
              </Route>

              {/* ============================================================ */}
              {/* Routes privées (connexion nécessaire)                         */}
              {/* ============================================================ */}

              <Route element={<ProtectedRoute />}>
                {/* Rythme de travail (bouton de la barre du haut, sur le tableau de bord) */}
                <Route path="/activity" element={<Activity />} />

                {/* Éditeur de thème (mode développeur, vérifié par Rust) */}
                <Route path="/packages/themes/new" element={<ThemeEditor />} />

                <Route path="/packages/themes/:packageId" element={<ThemeEditor />} />

                {/* Ancienne adresse du profil : redirigée vers les paramètres */}
                <Route path="/profile" element={<Navigate to="/settings" replace />} />
              </Route>

              {/* ============================================================ */}
              {/* Route inconnue                                                */}
              {/* ============================================================ */}

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </SetupGate>
        </ErrorBoundary>
      </div>

      {/* Après les pages : la question passe au-dessus de leurs fenêtres. */}
      <GanixExportDialog />
      <GlobalConfirm />
    </div>
  );
}

/** Espace de travail, recréé quand le projet a été restauré depuis une copie. */
function ReloadableWorkspace() {
  const count = useReloadStore((state) => state.counts[WORKSPACE_RELOAD] ?? 0);

  return <Workspace key={count} />;
}
