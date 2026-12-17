//! Commandes Tauri du moteur de cohérence (voir `services::coherence_service`).

use crate::error::AppResult;
use crate::services::coherence_service::{self, CoherenceSettings};
use crate::services::project_storage;
use crate::state::AppState;
use tauri::State;

#[tauri::command(rename_all = "camelCase")]
pub async fn get_coherence_settings(state: State<'_, AppState>, project_id: String) -> AppResult<CoherenceSettings> {
    coherence_service::get(&project_storage::pool_for_request(&state, &project_id).await?).await
}

/// Enregistre les réglages entiers ; renvoie l'heure d'enregistrement.
#[tauri::command(rename_all = "camelCase")]
pub async fn save_coherence_settings(
    state: State<'_, AppState>,
    project_id: String,
    data: String,
) -> AppResult<String> {
    coherence_service::save(&project_storage::pool_for_request(&state, &project_id).await?, &data).await
}
