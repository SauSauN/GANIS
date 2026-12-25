//! Copies de sécurité d'un projet : liste, copie immédiate, restauration
//! (voir `services::backup_service`).

use crate::error::AppResult;
use crate::services::backup_service::{self, BackupInfo, BackupSettings};
use crate::services::external_backup_service::{self, ExternalBackupReport, ExternalBackupStatus};
use crate::services::project_service;
use crate::state::AppState;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

/// Copies de sécurité d'un projet accessible, de la plus récente à la plus
/// ancienne.
#[tauri::command(rename_all = "camelCase")]
pub async fn list_project_backups(state: State<'_, AppState>, project_id: String) -> AppResult<Vec<BackupInfo>> {
    let viewer = state.viewer().await;
    // Accès au projet vérifié (même erreur qu'un projet inexistant).
    project_service::find_stored_for_viewer(&state.app_db, &project_id, &viewer)
        .await?
        .ok_or_else(|| crate::error::AppError::not_found("Projet non trouvé.").with_key("project.notFound"))?;

    backup_service::list_backups(&state.data_dir, &project_id)
}

/// Fait tout de suite une copie de sécurité vérifiée du projet.
#[tauri::command(rename_all = "camelCase")]
pub async fn create_project_backup(state: State<'_, AppState>, project_id: String) -> AppResult<BackupInfo> {
    let viewer = state.viewer().await;
    backup_service::backup_project(&state, &project_id, &viewer).await
}

/// Remet le projet dans l'état d'une copie ; retourne la copie de l'état
/// d'avant la restauration, ou rien si cet état était illisible (la base
/// abîmée est alors mise de côté).
#[tauri::command(rename_all = "camelCase")]
pub async fn restore_project_backup(
    state: State<'_, AppState>,
    project_id: String,
    file_name: String,
) -> AppResult<Option<BackupInfo>> {
    let viewer = state.viewer().await;
    backup_service::restore_backup(&state, &project_id, &file_name, &viewer).await
}

/// Réglages des copies de sécurité (pour tout l'ordinateur).
#[tauri::command]
pub async fn get_backup_settings(state: State<'_, AppState>) -> AppResult<BackupSettings> {
    Ok(backup_service::load_settings(&state.data_dir))
}

/// Change la fréquence des copies automatiques et le nombre de copies
/// gardées par projet.
#[tauri::command]
pub async fn set_backup_settings(state: State<'_, AppState>, settings: BackupSettings) -> AppResult<BackupSettings> {
    backup_service::save_settings(&state.data_dir, settings)
}

// ----------------------------------------------------------------------------
// Dossier externe
// ----------------------------------------------------------------------------

/// Dossier choisi dans la fenêtre de Windows, en attente du mot de passe.
/// L'interface n'envoie jamais de chemin : elle ne fait que l'afficher.
#[derive(Default)]
pub struct ChosenFolder(Mutex<Option<PathBuf>>);

/// Copies externes du compte connecté ; rien si elles ne sont pas activées.
#[tauri::command]
pub async fn get_external_backup(state: State<'_, AppState>) -> AppResult<Option<ExternalBackupStatus>> {
    external_backup_service::status(&state).await
}

/// Fait choisir le dossier ; retourne son chemin, à afficher.
#[tauri::command(rename_all = "camelCase")]
pub async fn pick_external_backup_folder(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    chosen: State<'_, ChosenFolder>,
    dialog_title: String,
) -> AppResult<Option<String>> {
    state.require_user().await?;

    let folder =
        super::dialogs::pick_folder(app.dialog().file().set_title(super::dialogs::title(&dialog_title))).await?;
    let shown = folder.as_ref().map(|path| path.to_string_lossy().into_owned());
    if folder.is_some() {
        *chosen.0.lock().unwrap_or_else(|e| e.into_inner()) = folder;
    }
    Ok(shown)
}

/// Active les copies dans le dossier choisi, protégées par ce mot de passe.
#[tauri::command]
pub async fn enable_external_backup(
    state: State<'_, AppState>,
    chosen: State<'_, ChosenFolder>,
    password: String,
) -> AppResult<()> {
    let password = Zeroizing::new(password);
    let folder = chosen.0.lock().unwrap_or_else(|e| e.into_inner()).clone().ok_or_else(|| {
        crate::error::AppError::validation("Choisissez d'abord un dossier.").with_key("externalBackup.notEnabled")
    })?;

    external_backup_service::enable(&state, &folder, password).await?;
    chosen.0.lock().unwrap_or_else(|e| e.into_inner()).take();
    Ok(())
}

/// Arrête les copies externes ; les fichiers déjà copiés restent.
#[tauri::command]
pub async fn disable_external_backup(state: State<'_, AppState>) -> AppResult<()> {
    external_backup_service::disable(&state).await
}

/// « Copier maintenant » : tous les projets du compte qui ont changé.
#[tauri::command]
pub async fn run_external_backup(state: State<'_, AppState>) -> AppResult<ExternalBackupReport> {
    external_backup_service::copy_all(&state).await
}
