//! Commandes Tauri des réglages de publication (voir `services::publishing_service`).

use crate::error::AppResult;
use crate::services::project_storage;
use crate::services::publishing_service::{self, PublishingSettings};
use crate::state::AppState;
use tauri::State;

#[tauri::command(rename_all = "camelCase")]
pub async fn get_publishing_settings(state: State<'_, AppState>, project_id: String) -> AppResult<PublishingSettings> {
    publishing_service::get(&project_storage::pool_for_request(&state, &project_id).await?).await
}

/// Enregistre les réglages entiers ; renvoie l'heure d'enregistrement.
#[tauri::command(rename_all = "camelCase")]
pub async fn save_publishing_settings(
    state: State<'_, AppState>,
    project_id: String,
    data: String,
) -> AppResult<String> {
    publishing_service::save(&project_storage::pool_for_request(&state, &project_id).await?, &data).await
}
