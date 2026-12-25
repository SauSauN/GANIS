//! Clé d'appareil : état au démarrage, clé de secours (voir
//! `security::device_key`).

use super::dialogs;
use crate::db::app_db::{self, AppDbLoss};
use crate::error::{AppError, AppResult};
use crate::security::device_key::{self, DeviceKeyIssue};
use crate::services::app_backup_service;
use crate::services::backup_service::BackupInfo;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

/// État géré à la place d'`AppState` quand la base de l'application ne peut
/// pas être ouverte : seule la restauration par clé de secours est possible.
pub struct DeviceLock {
    pub data_dir: PathBuf,
    pub issue: DeviceKeyIssue,
}

/// État géré à la place d'`AppState` quand la base de l'application a
/// disparu ou est abîmée : une copie peut être remise en place.
pub struct DataLoss {
    pub data_dir: PathBuf,
    pub loss: AppDbLoss,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceStatus {
    /// Vrai : les données sont verrouillées, la clé de secours est demandée.
    pub locked: bool,
    /// `missing`, `unreadable` ou `wrongKey` quand `locked`.
    pub issue: Option<&'static str>,
    /// `missing` ou `damaged` quand la base de l'application est perdue.
    pub loss: Option<&'static str>,
}

/// État de la clé d'appareil, appelé par l'interface avant tout le reste.
#[tauri::command]
pub fn device_status(app: tauri::AppHandle) -> DeviceStatus {
    DeviceStatus {
        locked: app.try_state::<DeviceLock>().is_some(),
        issue: app.try_state::<DeviceLock>().map(|lock| lock.issue.as_str()),
        loss: app.try_state::<DataLoss>().map(|lost| lost.loss.as_str()),
    }
}

/// Dossier de données, seulement si la base de l'application est perdue :
/// ces commandes ne touchent jamais une base en service.
fn lost_data_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    app.try_state::<DataLoss>()
        .map(|lost| lost.data_dir.clone())
        .ok_or_else(|| AppError::conflict("La base de l'application n'est pas perdue."))
}

/// Copies d'`app.db` qui peuvent être restaurées.
#[tauri::command]
pub async fn list_app_backups(app: tauri::AppHandle) -> AppResult<Vec<BackupInfo>> {
    let data_dir = lost_data_dir(&app)?;
    match device_key::load(&data_dir) {
        Ok(Some(key)) => Ok(app_backup_service::list_usable(&data_dir, &key).await),
        _ => Ok(Vec::new()),
    }
}

/// Remet une copie d'`app.db` en place, puis redémarre GANIS.
#[tauri::command(rename_all = "camelCase")]
pub async fn restore_app_backup(app: tauri::AppHandle, file_name: String) -> AppResult<()> {
    app_backup_service::restore(&lost_data_dir(&app)?, &file_name).await?;
    app.restart();
}

/// Repart d'une base vide sans rien effacer, puis redémarre GANIS.
#[tauri::command]
pub async fn start_over_without_app_db(app: tauri::AppHandle) -> AppResult<()> {
    app_backup_service::start_over(&lost_data_dir(&app)?).await?;
    app.restart();
}

/// Vrai si `path` (fichier pas forcément créé) est rangé dans `dir`.
///
/// Les chemins sont d'abord résolus (liens, jonctions, noms courts 8.3) ;
/// sous Windows, la casse est ignorée. Sans résolution possible, la
/// comparaison se fait sur les chemins tels quels.
fn is_inside(path: &std::path::Path, dir: &std::path::Path) -> bool {
    let resolve = |p: &std::path::Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let parent = path.parent().map(resolve).unwrap_or_default();
    let dir = resolve(dir);

    if cfg!(windows) {
        let lower = |p: &std::path::Path| PathBuf::from(p.to_string_lossy().to_lowercase());
        lower(&parent).starts_with(lower(&dir))
    } else {
        parent.starts_with(&dir)
    }
}

/// Données verrouillées : l'utilisateur choisit son fichier de clé de
/// secours. S'il ouvre bien la base, il devient la clé d'appareil de cet
/// ordinateur et l'application redémarre. Renvoie `false` si la fenêtre a
/// été fermée sans choix.
#[tauri::command(rename_all = "camelCase")]
pub async fn restore_device_key(app: tauri::AppHandle, dialog_title: String) -> AppResult<bool> {
    let data_dir = match app.try_state::<DeviceLock>() {
        Some(lock) => lock.data_dir.clone(),
        None => return Err(AppError::conflict("Les données ne sont pas verrouillées.")),
    };

    let Some(path) =
        dialogs::pick_file(app.dialog().file().set_title(dialogs::title(&dialog_title)).add_filter("Texte", &["txt"]))
            .await?
    else {
        return Ok(false);
    };

    // Un fichier de secours fait quelques centaines d'octets.
    let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(u64::MAX);
    if size > 64 * 1024 {
        return Err(
            AppError::validation("Ce fichier n'est pas une clé de secours GANIS.").with_key("deviceKey.invalidBackup")
        );
    }

    let text = zeroize::Zeroizing::new(
        std::fs::read_to_string(&path)
            .map_err(|e| AppError::io(&e).with_detail(format!("Lecture de la clé de secours : {e}")))?,
    );
    let key = device_key::parse_backup(&text)?;

    if !app_db::key_opens_app_db(&data_dir, &key).await {
        return Err(AppError::validation(
            "Cette clé de secours ne correspond pas aux données de GANIS sur cet ordinateur.",
        )
        .with_key("deviceKey.wrongBackup"));
    }

    device_key::save(&data_dir, &key)?;
    tracing::info!("Clé d'appareil restaurée depuis une clé de secours");

    app.restart();
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDeviceKeyBackupInput {
    pub language: String,
    pub dialog_title: String,
}

/// Enregistre la clé de secours des données de cet ordinateur (compte
/// connecté uniquement). Renvoie le nom du fichier, ou `None` si la
/// fenêtre a été fermée.
#[tauri::command]
pub async fn save_device_key_backup(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    input: SaveDeviceKeyBackupInput,
) -> AppResult<Option<String>> {
    state.require_session().await?;

    let key = device_key::load(&state.data_dir)
        .ok()
        .flatten()
        .ok_or_else(|| AppError::internal("Clé d'appareil introuvable"))?;

    let Some(path) = dialogs::save_file(
        app.dialog()
            .file()
            .set_title(dialogs::title(&input.dialog_title))
            .set_file_name("GANIS-cle-de-secours.txt")
            .add_filter("Texte", &["txt"]),
    )
    .await?
    else {
        return Ok(None);
    };

    // Jamais dans le dossier de données : la clé à côté des données
    // chiffrées ne protégerait plus rien.
    if is_inside(&path, &state.data_dir) {
        return Err(AppError::validation(
            "Enregistrez la clé de secours hors du dossier de données de GANIS (clé USB, autre dossier).",
        )
        .with_key("deviceKey.backupInDataDir"));
    }

    let date = chrono::Local::now().format("%Y-%m-%d").to_string();
    let text = device_key::backup_text(&key, &input.language, &date);

    std::fs::write(&path, text.as_bytes())
        .map_err(|e| AppError::io(&e).with_detail(format!("Écriture de la clé de secours : {e}")))?;

    tracing::info!("Clé de secours de l'appareil enregistrée");

    Ok(path.file_name().map(|name| name.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::is_inside;

    #[test]
    fn backup_inside_the_data_folder_is_detected() {
        let data = std::env::temp_dir().join(format!("ganis-device-inside-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(data.join("sous-dossier")).unwrap();

        assert!(is_inside(&data.join("cle.txt"), &data));
        assert!(is_inside(&data.join("sous-dossier").join("cle.txt"), &data));
        // Détour par `..` : résolu avant la comparaison.
        assert!(is_inside(&data.join("sous-dossier").join("..").join("cle.txt"), &data));
        #[cfg(windows)]
        assert!(is_inside(&std::path::PathBuf::from(data.to_string_lossy().to_uppercase()).join("cle.txt"), &data));

        assert!(!is_inside(&std::env::temp_dir().join("cle.txt"), &data));

        let _ = std::fs::remove_dir_all(&data);
    }
}
