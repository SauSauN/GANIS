//! Mise à jour intégrée (voir `services::update_service`).

use crate::error::AppResult;
use crate::services::update_service::{self, UpdateControl};
use tauri::{AppHandle, State};

/// Vrai si GANIS peut installer lui-même une nouvelle version ; sinon
/// l'interface ouvre la page de téléchargement.
#[tauri::command]
pub fn can_install_update(app: AppHandle) -> bool {
    update_service::can_install(&app)
}

/// Copie les projets, télécharge, contrôle puis installe la nouvelle
/// version. `false` : annulé. En cas de réussite, GANIS se ferme.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> AppResult<bool> {
    update_service::install(&app, crate::close_open_documents_on_exit).await
}

/// Interrompt le téléchargement en cours.
#[tauri::command]
pub fn cancel_update(control: State<'_, UpdateControl>) {
    control.cancel();
}
