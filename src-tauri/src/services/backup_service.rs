//! Copies de sécurité automatiques des projets.
//!
//! Chaque copie est une base complète du projet, chiffrée avec la clé du
//! projet (comme l'original) :
//! `<données>/copies-de-securite/<id du projet>/<date>.db`.
//!
//! Une copie n'est gardée qu'après vérification : elle doit se rouvrir avec
//! la clé du projet et passer `PRAGMA integrity_check`. Une copie ratée est
//! supprimée, les précédentes restent en place.
//!
//! Les copies sont faites régulièrement pour les projets ouverts qui ont
//! changé (voir [`backup_open_projects`]), et à la déconnexion. Seules les
//! [`KEEP_BACKUPS`] plus récentes de chaque projet sont gardées. La
//! suppression définitive d'un projet efface aussi ses copies.
//!
//! L'ancien dossier `sauvegardes` (exports `.ganix` en clair) n'est pas
//! réutilisé : ces copies-ci ne sont jamais en clair.

use crate::db::project_db::{export_encrypted, DB_FILE};
use crate::error::{AppError, AppResult};
use crate::security::crypto::SecretKey;
use crate::services::{project_service, project_storage};
use crate::state::{AppState, Viewer};
use serde::Serialize;
use sqlx::sqlite::SqliteConnectOptions;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use uuid::Uuid;

/// Sous-dossier du dossier de données qui contient les copies.
pub const BACKUP_DIR: &str = "copies-de-securite";

/// Écart minimal entre deux copies automatiques d'un projet.
pub const BACKUP_INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Nombre de copies gardées par projet (les plus récentes).
pub const KEEP_BACKUPS: usize = 10;

/// Extension d'une copie terminée et vérifiée.
const BACKUP_EXT: &str = "db";

/// Suffixe d'une copie en cours d'écriture ou de vérification.
const PARTIAL_SUFFIX: &str = ".partial";

/// Une copie de sécurité d'un projet.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    /// Date de la copie (RFC 3339).
    pub created_at: String,
    pub size: u64,
}

fn not_found() -> AppError {
    AppError::not_found("Projet non trouvé.").with_key("project.notFound")
}

/// Dossier des copies d'un projet. L'identifiant doit être un UUID (aucune
/// sortie possible du dossier des copies).
pub fn backup_dir(data_dir: &Path, project_id: &str) -> AppResult<PathBuf> {
    let id = Uuid::parse_str(project_id).map_err(|_| not_found())?;

    Ok(data_dir.join(BACKUP_DIR).join(id.hyphenated().to_string()))
}

/// Copies terminées d'un projet, de la plus récente à la plus ancienne.
pub fn list_backups(data_dir: &Path, project_id: &str) -> AppResult<Vec<BackupInfo>> {
    let dir = backup_dir(data_dir, project_id)?;
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Ok(Vec::new());
    };

    let mut backups: Vec<(SystemTime, BackupInfo)> = entries
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == BACKUP_EXT))
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            let modified = meta.modified().ok()?;
            let created_at = chrono::DateTime::<chrono::Utc>::from(modified)
                .to_rfc3339_opts(chrono::SecondsFormat::Secs, true);

            Some((
                modified,
                BackupInfo {
                    file_name: entry.file_name().to_string_lossy().into_owned(),
                    created_at,
                    size: meta.len(),
                },
            ))
        })
        .collect();

    // Les noms sont des dates : ils départagent deux copies de la même seconde.
    backups.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.file_name.cmp(&a.1.file_name)));

    Ok(backups.into_iter().map(|(_, info)| info).collect())
}

/// Date de la dernière modification des fichiers de la base d'un projet
/// (base et journal WAL).
fn last_change(project_dir: &Path) -> Option<SystemTime> {
    let wal = project_dir.join(format!("{DB_FILE}-wal"));

    [project_dir.join(DB_FILE), wal]
        .iter()
        .filter_map(|path| std::fs::metadata(path).ok()?.modified().ok())
        .max()
}

/// Date de la copie la plus récente d'un projet.
fn last_backup(dir: &Path) -> Option<SystemTime> {
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == BACKUP_EXT))
        .filter_map(|entry| entry.metadata().ok()?.modified().ok())
        .max()
}

/// Une copie est due si le projet n'en a aucune, ou s'il a changé depuis la
/// dernière et que celle-ci date d'au moins `min_age`.
pub fn backup_due(state: &AppState, project_id: &str, min_age: Duration) -> AppResult<bool> {
    let project_dir = project_storage::project_dir(state, project_id)?;
    let Some(changed) = last_change(&project_dir) else {
        // Pas encore de base : rien à copier.
        return Ok(false);
    };

    let Some(backed_up) = last_backup(&backup_dir(&state.data_dir, project_id)?) else {
        return Ok(true);
    };

    let old_enough = SystemTime::now()
        .duration_since(backed_up)
        .map(|age| age >= min_age)
        .unwrap_or(true);

    Ok(changed > backed_up && old_enough)
}

/// Vérifie une copie : elle se rouvre avec la clé du projet, et SQLite n'y
/// trouve aucune corruption.
pub async fn verify_backup(path: &Path, key: &SecretKey) -> AppResult<()> {
    use sqlx::{ConnectOptions, Connection};

    let damaged = |detail: String| {
        AppError::internal("La copie de sécurité est illisible.")
            .with_key("backup.verifyFailed")
            .with_detail(detail)
    };

    let options = SqliteConnectOptions::new()
        .filename(path)
        .pragma("key", key.sqlcipher_pragma().to_string())
        .create_if_missing(false)
        .read_only(true);

    let mut conn = options
        .connect()
        .await
        .map_err(|e| damaged(format!("Ouverture de la copie : {e}")))?;

    let checked = async {
        let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
            .fetch_one(&mut conn)
            .await
            .map_err(|e| damaged(format!("Contrôle d'intégrité : {e}")))?;

        if integrity != "ok" {
            return Err(damaged(format!("Contrôle d'intégrité : {integrity}")));
        }

        // Une base de projet complète garde l'historique de ses migrations.
        let migrations: i64 = sqlx::query_scalar("SELECT count(*) FROM _sqlx_migrations")
            .fetch_one(&mut conn)
            .await
            .map_err(|e| damaged(format!("Historique des migrations : {e}")))?;

        if migrations == 0 {
            return Err(damaged("Copie sans migrations".to_owned()));
        }

        Ok(())
    }
    .await;

    let _ = conn.close().await;
    checked
}

/// Garde les `keep` copies les plus récentes d'un projet, supprime les
/// autres.
fn prune(data_dir: &Path, project_id: &str, keep: usize) -> AppResult<()> {
    let dir = backup_dir(data_dir, project_id)?;

    for old in list_backups(data_dir, project_id)?.into_iter().skip(keep) {
        if let Err(e) = std::fs::remove_file(dir.join(&old.file_name)) {
            tracing::warn!(error = %e, "Ancienne copie de sécurité non supprimée");
        }
    }

    Ok(())
}

/// Fait une copie de sécurité vérifiée d'un projet accessible au visiteur.
pub async fn backup_project(
    state: &AppState,
    project_id: &str,
    viewer: &Viewer,
) -> AppResult<BackupInfo> {
    let project = project_service::find_stored_for_viewer(&state.app_db, project_id, viewer)
        .await?
        .ok_or_else(not_found)?;
    let key = project_service::project_key_for_viewer(&project, viewer)?;
    let pool = project_storage::pool_for_viewer(state, project_id, viewer).await?;

    let dir = backup_dir(&state.data_dir, project_id)?;
    std::fs::create_dir_all(&dir).map_err(|e| {
        AppError::io(&e).with_detail(format!("Dossier des copies de sécurité : {e}"))
    })?;

    let stamp = chrono::Utc::now().format("%Y-%m-%dT%H-%M-%S%.3fZ");
    let name = format!("{stamp}.{BACKUP_EXT}");
    let target = dir.join(&name);
    let partial = dir.join(format!("{name}{PARTIAL_SUFFIX}"));
    let _ = std::fs::remove_file(&partial);

    export_encrypted(&pool, &partial, &key).await?;

    if let Err(error) = verify_backup(&partial, &key).await {
        let _ = std::fs::remove_file(&partial);
        return Err(error);
    }

    std::fs::rename(&partial, &target).map_err(|e| {
        let _ = std::fs::remove_file(&partial);
        AppError::io(&e).with_detail(format!("Copie de sécurité : {e}"))
    })?;

    prune(&state.data_dir, project_id, KEEP_BACKUPS)?;

    list_backups(&state.data_dir, project_id)?
        .into_iter()
        .find(|backup| backup.file_name == name)
        .ok_or_else(|| AppError::internal("Copie de sécurité introuvable après écriture"))
}

/// Copie les projets ouverts (accessibles à la session en cours) qui ont
/// changé depuis leur dernière copie, si celle-ci date d'au moins
/// `min_age`. Un échec est journalisé, sans arrêter les autres copies.
pub async fn backup_open_projects(state: &AppState, min_age: Duration) {
    let ids: Vec<String> = state.project_pools.lock().await.keys().cloned().collect();
    let viewer = state.viewer().await;

    for id in ids {
        match backup_due(state, &id, min_age) {
            Ok(true) => {}
            Ok(false) => continue,
            Err(error) => {
                tracing::warn!(error = %error, "Copie de sécurité : état du projet illisible");
                continue;
            }
        }

        match backup_project(state, &id, &viewer).await {
            Ok(_) => tracing::info!("Copie de sécurité d'un projet enregistrée"),
            Err(error) => tracing::error!(error = %error, "Copie de sécurité d'un projet impossible"),
        }
    }
}

/// Supprime les copies d'un projet (suppression définitive du projet).
pub fn delete_backups(data_dir: &Path, project_id: &str) {
    let Ok(dir) = backup_dir(data_dir, project_id) else {
        return;
    };

    match std::fs::remove_dir_all(&dir) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => tracing::warn!(error = %e, "Copies de sécurité d'un projet non supprimées"),
    }
}

/// Supprime les copies inachevées laissées par un arrêt brutal.
pub fn clean_partial_backups(data_dir: &Path) {
    let Ok(projects) = std::fs::read_dir(data_dir.join(BACKUP_DIR)) else {
        return;
    };

    for project in projects.flatten() {
        let Ok(files) = std::fs::read_dir(project.path()) else {
            continue;
        };
        for file in files.flatten() {
            if file.file_name().to_string_lossy().contains(PARTIAL_SUFFIX) {
                let _ = std::fs::remove_file(file.path());
            }
        }
    }
}
