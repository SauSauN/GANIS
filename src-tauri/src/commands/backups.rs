//! Copies de sécurité d'un projet : liste, copie immédiate, restauration
//! (voir `services::backup_service`).

use crate::error::AppResult;
use crate::services::backup_service::{self, BackupInfo, BackupSettings};
use crate::services::project_service;
use crate::state::AppState;
use tauri::State;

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
