//! Commandes Tauri d'export et d'import des projets au format `.ganix`
//! (cahier des charges §23 et §24).
//!
//! Les fenêtres de choix de fichier sont ouvertes côté Rust : l'interface ne
//! fournit jamais de chemin, elle ne reçoit que le nom du fichier écrit ou
//! l'aperçu du projet à importer.
//!
//! L'import se fait en deux temps : `inspect_ganix` contrôle le fichier et
//! le place dans une zone d'attente, puis `confirm_ganix_import` (ou
//! `cancel_ganix_import`) après l'aperçu.

use super::dialogs;
use crate::error::{AppError, AppResult};
use crate::services::{auth_service, ganix_service, project_service, project_storage};
use crate::state::AppState;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, State};
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

const FILTER_NAME: &str = "Projet GANIS";
const EXTENSION: &str = "ganix";

/// Événement d'avancement envoyé à l'interface (barre de progression).
const PROGRESS_EVENT: &str = "ganix-progress";

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    /// « export » ou « import ».
    operation: &'static str,
    /// Étape en cours ; `None` : opération terminée (réussie ou non).
    stage: Option<ganix_service::Stage>,
    done: u64,
    total: u64,
}

/// Transmet l'avancement à l'interface, au plus une fois par pour cent et
/// par étape (pas un événement par ligne).
fn progress_reporter(app: tauri::AppHandle, operation: &'static str) -> impl Fn(ganix_service::Progress) + Send + Sync {
    let last = Mutex::new(None::<(ganix_service::Stage, u64)>);

    move |progress: ganix_service::Progress| {
        let percent = (progress.done * 100).checked_div(progress.total).unwrap_or(0);
        let mut last = last.lock().unwrap_or_else(|e| e.into_inner());

        if *last == Some((progress.stage, percent)) {
            return;
        }
        *last = Some((progress.stage, percent));

        let _ = app.emit(
            PROGRESS_EVENT,
            ProgressEvent { operation, stage: Some(progress.stage), done: progress.done, total: progress.total },
        );
    }
}

/// Fin d'une opération : l'interface masque la barre.
fn progress_done(app: &tauri::AppHandle, operation: &'static str) {
    let _ = app.emit(PROGRESS_EVENT, ProgressEvent { operation, stage: None, done: 0, total: 0 });
}

/// Exporte un projet accessible (public, ou privé du compte connecté) dans un fichier `.ganix` choisi par
/// lui (nom proposé : `<nom du projet>.ganix`). Retourne le chemin du fichier
/// écrit, ou `None` si l'utilisateur a annulé.
///
/// Le fichier s'ouvre depuis un autre compte ou un autre ordinateur. Avec un
/// `password`, il est chiffré et ce mot de passe est demandé à l'import ;
/// sans, toute personne qui l'obtient peut le lire.
#[tauri::command]
pub async fn export_project(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    dialog_title: String,
    password: Option<String>,
) -> AppResult<Option<String>> {
    let viewer = state.viewer().await;
    let password = password.map(Zeroizing::new);
    if let Some(password) = &password {
        let username = state.current_user().await.map(|user| user.username).unwrap_or_default();
        auth_service::validate_new_password(password, &username)?;
    }

    let project = project_service::find_for_viewer(&state.app_db, &project_id, &viewer)
        .await?
        .ok_or_else(|| AppError::not_found("Projet introuvable"))?;

    let Some(mut target) = dialogs::save_file(
        app.dialog()
            .file()
            .set_title(dialogs::title(&dialog_title))
            .set_file_name(ganix_service::suggested_file_name(&project.name))
            .add_filter(FILTER_NAME, &[EXTENSION]),
    )
    .await?
    else {
        return Ok(None);
    };

    // Extension imposée (certaines fenêtres la retirent).
    let has_extension = target.extension().is_some_and(|ext| ext.eq_ignore_ascii_case(EXTENSION));
    if !has_extension {
        let mut name = target.file_name().unwrap_or_default().to_os_string();
        name.push(".");
        name.push(EXTENSION);
        target.set_file_name(name);
    }

    let pool = project_storage::pool_for_viewer(&state, &project_id, &viewer).await?;

    let report = progress_reporter(app.clone(), "export");
    let work_dir = ganix_service::work_dir(&state.data_dir);
    let written = match password {
        None => ganix_service::write_ganix_reporting(&pool, &project, &target, &work_dir, &report).await,
        Some(password) => match ganix_service::FileLock::from_password(password).await {
            Ok(lock) => ganix_service::write_protected_ganix(&pool, &project, &target, &work_dir, &lock, &report).await,
            Err(error) => Err(error),
        },
    };
    progress_done(&app, "export");
    written?;

    tracing::info!("Projet exporté au format .ganix");

    // Chemin complet : la notification peut ouvrir son dossier.
    Ok(Some(super::exports::remember(&target)))
}

/// Fichier choisi ou ouvert : son aperçu, ou son nom s'il faut d'abord un
/// mot de passe.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Inspection {
    Preview {
        preview: Box<ganix_service::ImportPreview>,
    },
    #[serde(rename_all = "camelCase")]
    Locked {
        file_name: String,
    },
}

/// `.ganix` protégé, en attente de son mot de passe (`unlock_ganix`).
#[derive(Default)]
pub struct LockedGanix(Mutex<Option<PathBuf>>);

impl LockedGanix {
    fn set(&self, path: Option<PathBuf>) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = path;
    }

    fn get(&self) -> Option<PathBuf> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

async fn stage(
    app: &tauri::AppHandle,
    state: &AppState,
    user_id: &str,
    source: &std::path::Path,
    password: Option<Zeroizing<String>>,
) -> AppResult<ganix_service::ImportPreview> {
    let report = progress_reporter(app.clone(), "import");
    let staged =
        ganix_service::stage_import_reporting(&state.data_dir, &state.app_db, user_id, source, password, &report).await;
    progress_done(app, "import");
    staged
}

async fn inspect(
    app: &tauri::AppHandle,
    state: &AppState,
    locked: &LockedGanix,
    user_id: &str,
    source: PathBuf,
) -> AppResult<Inspection> {
    if ganix_service::is_protected(&source)? {
        let file_name = source.file_name().unwrap_or_default().to_string_lossy().into_owned();
        locked.set(Some(source));
        return Ok(Inspection::Locked { file_name });
    }

    let preview = stage(app, state, user_id, &source, None).await?;
    Ok(Inspection::Preview { preview: Box::new(preview) })
}

/// Ouvre le `.ganix` protégé en attente. Un mauvais mot de passe peut être
/// corrigé : le fichier reste en attente jusqu'à sa réussite ou son abandon.
#[tauri::command]
pub async fn unlock_ganix(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    locked: State<'_, LockedGanix>,
    password: String,
) -> AppResult<ganix_service::ImportPreview> {
    let password = Zeroizing::new(password);
    let user = state.require_user().await?;
    let source = locked
        .get()
        .ok_or_else(|| AppError::validation("Cet import n'est plus disponible.").with_key("ganix.stagingMissing"))?;

    let preview = stage(&app, &state, &user.id, &source, Some(password)).await?;
    locked.set(None);
    Ok(preview)
}

/// Abandonne la saisie du mot de passe.
#[tauri::command]
pub async fn forget_locked_ganix(locked: State<'_, LockedGanix>) -> AppResult<()> {
    locked.set(None);
    Ok(())
}

/// Fait choisir un fichier `.ganix`, le contrôle et le place dans une zone
/// d'attente. Retourne l'aperçu à montrer, ou `None` si l'utilisateur a
/// annulé. Rien n'est encore ajouté au compte.
#[tauri::command]
pub async fn inspect_ganix(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    locked: State<'_, LockedGanix>,
    dialog_title: String,
) -> AppResult<Option<Inspection>> {
    let user = state.require_user().await?;

    let Some(source) = dialogs::pick_file(
        app.dialog().file().set_title(dialogs::title(&dialog_title)).add_filter(FILTER_NAME, &[EXTENSION]),
    )
    .await?
    else {
        return Ok(None);
    };

    inspect(&app, &state, &locked, &user.id, source).await.map(Some)
}

// ----------------------------------------------------------------------------
// Fichier ouvert depuis Windows (double-clic, « Ouvrir avec »)
// ----------------------------------------------------------------------------

/// Événement envoyé à l'interface quand un `.ganix` est ouvert alors que
/// GANIS tourne déjà (voir `tauri_plugin_single_instance` dans `lib.rs`).
pub const OPENED_EVENT: &str = "ganix-opened";

/// `.ganix` reçu du système, en attente d'être montré à l'utilisateur.
///
/// Le chemin vient de la ligne de commande donnée par Windows, jamais de
/// l'interface : celle-ci demande seulement « y a-t-il un fichier ? »
/// (`take_opened_ganix`).
#[derive(Default)]
pub struct OpenedGanix(pub Mutex<Option<PathBuf>>);

impl OpenedGanix {
    pub fn set(&self, path: PathBuf) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
    }

    fn take(&self) -> Option<PathBuf> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    fn is_pending(&self) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).is_some()
    }
}

/// Premier fichier `.ganix` existant parmi les arguments d'un lancement
/// (le premier argument, le programme lui-même, est ignoré). Un chemin
/// relatif est lu depuis `cwd`.
pub fn ganix_in_args(args: impl IntoIterator<Item = String>, cwd: Option<&std::path::Path>) -> Option<PathBuf> {
    args.into_iter()
        .skip(1)
        .map(PathBuf::from)
        .map(|path| match cwd {
            Some(cwd) if path.is_relative() => cwd.join(path),
            _ => path,
        })
        .find(|path| path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case(EXTENSION)) && path.is_file())
}

/// Fichier `.ganix` ouvert depuis Windows : contrôlé et placé dans la zone
/// d'attente, comme par « Importer » ; retourne l'aperçu, ou `None` s'il
/// n'y en a pas.
///
/// Sans connexion, le fichier est gardé pour après la connexion et l'erreur
/// `ganix.signInFirst` le signale.
#[tauri::command]
pub async fn take_opened_ganix(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    opened: State<'_, OpenedGanix>,
    locked: State<'_, LockedGanix>,
) -> AppResult<Option<Inspection>> {
    let Some(user) = state.current_user().await else {
        if opened.is_pending() {
            return Err(AppError::validation("Connectez-vous pour importer ce projet.").with_key("ganix.signInFirst"));
        }
        return Ok(None);
    };

    let Some(source) = opened.take() else {
        return Ok(None);
    };

    inspect(&app, &state, &locked, &user.id, source).await.map(Some)
}

#[cfg(test)]
mod tests {
    use super::ganix_in_args;

    #[test]
    fn finds_the_ganix_file_among_launch_arguments() {
        let dir = std::env::temp_dir().join(format!("ganis-args-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Roman.GANIX"), b"x").unwrap();
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();

        // Le programme lui-même est ignoré, un chemin relatif est lu depuis `cwd`.
        let found = ganix_in_args(args(&["ganis.exe", "--flag", "Roman.GANIX"]), Some(&dir));
        assert_eq!(found, Some(dir.join("Roman.GANIX")));

        // Fichier absent ou autre extension : rien.
        assert_eq!(ganix_in_args(args(&["ganis.exe", "Absent.ganix", "notes.txt"]), Some(&dir)), None);
        assert_eq!(ganix_in_args(args(&["Roman.GANIX"]), Some(&dir)), None);

        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// Ajoute au compte le projet en attente. `mode` ne sert que si
/// l'utilisateur a déjà ce projet : copie (par défaut) ou remplacement
/// après sauvegarde automatique.
#[tauri::command]
pub async fn confirm_ganix_import(
    state: State<'_, AppState>,
    staging_id: String,
    mode: Option<ganix_service::ImportMode>,
) -> AppResult<ganix_service::ImportOutcome> {
    let (user, account_key) = state.require_session().await?;

    ganix_service::confirm_import(&state, &user.id, &account_key, &staging_id, mode.unwrap_or_default()).await
}

/// Abandonne un import : la zone d'attente est supprimée.
#[tauri::command]
pub async fn cancel_ganix_import(state: State<'_, AppState>, staging_id: String) -> AppResult<()> {
    state.require_user().await?;

    ganix_service::cancel_import(&state.data_dir, &staging_id)
}
