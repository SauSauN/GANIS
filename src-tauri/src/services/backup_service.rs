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
//! changé (voir [`backup_open_projects`]), à la déconnexion et avant chaque
//! mise à jour de la base. La fréquence et le nombre de copies gardées par
//! projet se règlent pour tout l'ordinateur (voir [`BackupSettings`]). La
//! suppression définitive d'un projet efface aussi ses copies.
//!
//! L'ancien dossier `sauvegardes` (exports `.ganix` en clair) n'est pas
//! réutilisé : ces copies-ci ne sont jamais en clair.

use crate::db::project_db::{export_encrypted, DB_FILE};
use crate::error::{AppError, AppResult};
use crate::security::crypto::SecretKey;
use crate::services::project_service;
use crate::services::project_storage::{self, OldDb};
use crate::state::{AppState, Viewer};
use serde::{Deserialize, Serialize};
use sqlx::sqlite::SqliteConnectOptions;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use uuid::Uuid;

/// Sous-dossier du dossier de données qui contient les copies.
pub const BACKUP_DIR: &str = "copies-de-securite";

/// Écart minimal par défaut entre deux copies automatiques d'un projet.
pub const BACKUP_INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Nombre de copies gardées par défaut par projet (les plus récentes).
pub const KEEP_BACKUPS: usize = 10;

/// Réglages des copies, dans le dossier de données (pour tout l'ordinateur).
const SETTINGS_FILE: &str = "reglages-copies.json";

/// Écart possible entre deux copies automatiques, en minutes.
pub const INTERVAL_MINUTES: std::ops::RangeInclusive<u32> = 5..=24 * 60;

/// Nombre possible de copies gardées par projet.
pub const KEEP_RANGE: std::ops::RangeInclusive<u32> = 1..=50;

/// Réglages des copies de sécurité, communs à tous les projets de
/// l'ordinateur.
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSettings {
    /// Minutes entre deux copies automatiques d'un projet ouvert ; `0` :
    /// pas de copie régulière (celles de la déconnexion et d'avant une
    /// mise à jour de la base restent faites).
    pub interval_minutes: u32,
    /// Nombre de copies gardées par projet (les plus récentes).
    pub keep: u32,
}

impl Default for BackupSettings {
    fn default() -> Self {
        Self { interval_minutes: (BACKUP_INTERVAL.as_secs() / 60) as u32, keep: KEEP_BACKUPS as u32 }
    }
}

impl BackupSettings {
    fn is_valid(&self) -> bool {
        (self.interval_minutes == 0 || INTERVAL_MINUTES.contains(&self.interval_minutes))
            && KEEP_RANGE.contains(&self.keep)
    }

    /// Écart entre deux copies automatiques (`None` : pas de copie régulière).
    pub fn interval(&self) -> Option<Duration> {
        (self.interval_minutes > 0).then(|| Duration::from_secs(u64::from(self.interval_minutes) * 60))
    }

    fn keep(&self) -> usize {
        self.keep as usize
    }
}

/// Réglages des copies ; ceux par défaut si le fichier manque ou n'est pas
/// valable.
pub fn load_settings(data_dir: &Path) -> BackupSettings {
    std::fs::read(data_dir.join(SETTINGS_FILE))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<BackupSettings>(&bytes).ok())
        .filter(BackupSettings::is_valid)
        .unwrap_or_default()
}

/// Enregistre les réglages des copies. Les copies en trop sont supprimées
/// à la prochaine copie de chaque projet.
pub fn save_settings(data_dir: &Path, settings: BackupSettings) -> AppResult<BackupSettings> {
    if !settings.is_valid() {
        return Err(
            AppError::validation("Réglages des copies de sécurité non valables.").with_key("backup.invalidSettings")
        );
    }

    let json =
        serde_json::to_vec_pretty(&settings).map_err(|e| AppError::internal(format!("Réglages des copies : {e}")))?;
    let path = data_dir.join(SETTINGS_FILE);
    let partial = data_dir.join(format!("{SETTINGS_FILE}{PARTIAL_SUFFIX}"));
    std::fs::write(&partial, json).and_then(|()| std::fs::rename(&partial, &path)).map_err(|e| {
        let _ = std::fs::remove_file(&partial);
        AppError::io(&e).with_detail(format!("Réglages des copies : {e}"))
    })?;

    Ok(settings)
}

/// Extension d'une copie terminée et vérifiée.
const BACKUP_EXT: &str = "db";

/// Suffixe d'une copie en cours d'écriture ou de vérification.
const PARTIAL_SUFFIX: &str = ".partial";

/// Une copie de sécurité d'un projet.
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    /// Date de la copie (RFC 3339).
    pub created_at: String,
    /// Taille en octets (un nombre JSON, et non un `bigint`).
    #[cfg_attr(test, ts(type = "number"))]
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
    Ok(list_dir(&backup_dir(data_dir, project_id)?))
}

/// Copies terminées d'un dossier, de la plus récente à la plus ancienne.
pub(crate) fn list_dir(dir: &Path) -> Vec<BackupInfo> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut backups: Vec<(SystemTime, BackupInfo)> = entries
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == BACKUP_EXT))
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            let modified = meta.modified().ok()?;
            let created_at =
                chrono::DateTime::<chrono::Utc>::from(modified).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);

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

    backups.into_iter().map(|(_, info)| info).collect()
}

/// Date de la dernière modification des fichiers de la base d'un projet
/// (base et journal WAL).
pub(crate) fn last_change(project_dir: &Path) -> Option<SystemTime> {
    let wal = project_dir.join(format!("{DB_FILE}-wal"));

    [project_dir.join(DB_FILE), wal].iter().filter_map(|path| std::fs::metadata(path).ok()?.modified().ok()).max()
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

    let old_enough = SystemTime::now().duration_since(backed_up).map(|age| age >= min_age).unwrap_or(true);

    Ok(changed > backed_up && old_enough)
}

/// Vérifie une copie : elle se rouvre avec la clé du projet, et SQLite n'y
/// trouve aucune corruption.
pub async fn verify_backup(path: &Path, key: &SecretKey) -> AppResult<()> {
    use sqlx::{ConnectOptions, Connection};

    let damaged = |detail: String| {
        AppError::internal("La copie de sécurité est illisible.").with_key("backup.verifyFailed").with_detail(detail)
    };

    let options = SqliteConnectOptions::new()
        .filename(path)
        .pragma("key", key.sqlcipher_pragma().to_string())
        .create_if_missing(false)
        .read_only(true);

    let mut conn = options.connect().await.map_err(|e| damaged(format!("Ouverture de la copie : {e}")))?;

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

/// Fait une copie de sécurité vérifiée d'un projet accessible au visiteur,
/// puis ne garde que les plus récentes (voir [`BackupSettings::keep`]).
pub async fn backup_project(state: &AppState, project_id: &str, viewer: &Viewer) -> AppResult<BackupInfo> {
    let info = write_backup(state, project_id, viewer).await?;
    prune(&state.data_dir, project_id, load_settings(&state.data_dir).keep())?;
    Ok(info)
}

/// Copie vérifiée, sans faire le tri des anciennes copies : la restauration
/// en a encore besoin, et « Rendre privé » n'efface rien (le tri suit à la
/// prochaine copie).
pub(crate) async fn write_backup(state: &AppState, project_id: &str, viewer: &Viewer) -> AppResult<BackupInfo> {
    let project =
        project_service::find_stored_for_viewer(&state.app_db, project_id, viewer).await?.ok_or_else(not_found)?;
    let key = project_service::project_key_for_viewer(&project, viewer)?;
    let pool = project_storage::pool_for_viewer(state, project_id, viewer).await?;

    let dir = backup_dir(&state.data_dir, project_id)?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Dossier des copies de sécurité : {e}")))?;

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

/// Dernière migration appliquée à une base, et la plus récente connue.
async fn migration_versions(pool: &sqlx::SqlitePool) -> (Option<i64>, Option<i64>) {
    let applied: Option<i64> = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations WHERE success = 1")
        .fetch_one(pool)
        .await
        .ok()
        .flatten();
    let latest = crate::db::migrations::PROJECT_MIGRATOR.iter().map(|m| m.version).max();

    (applied, latest)
}

/// Avant de migrer une base de projet existante, en fait une copie de
/// sécurité vérifiée (`<date>-avant-migration-v<version>.db`), rangée avec
/// les autres copies du projet. Rien à faire pour une base neuve ou à jour.
///
/// `db_path` doit être `<données>/projets/<id>/project.db` ; ailleurs
/// (fichier temporaire, import en cours), aucune copie n'est faite.
pub async fn backup_before_migration(pool: &sqlx::SqlitePool, db_path: &Path, key: &SecretKey) -> AppResult<()> {
    let (Some(applied), Some(latest)) = migration_versions(pool).await else {
        return Ok(());
    };
    if applied >= latest {
        return Ok(());
    }

    let Some(project_dir) = db_path.parent() else {
        return Ok(());
    };
    let Some(projects_dir) = project_dir.parent() else {
        return Ok(());
    };
    if projects_dir.file_name().is_none_or(|name| name != project_storage::PROJECTS_DIR) {
        return Ok(());
    }
    let (Some(data_dir), Some(project_id)) = (projects_dir.parent(), project_dir.file_name()) else {
        return Ok(());
    };

    let dir = backup_dir(data_dir, &project_id.to_string_lossy())?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Dossier des copies de sécurité : {e}")))?;

    let stamp = chrono::Utc::now().format("%Y-%m-%dT%H-%M-%S%.3fZ");
    let name = format!("{stamp}-avant-migration-v{applied}.{BACKUP_EXT}");
    let partial = dir.join(format!("{name}{PARTIAL_SUFFIX}"));
    let _ = std::fs::remove_file(&partial);

    let copied = async {
        export_encrypted(pool, &partial, key).await?;
        verify_backup(&partial, key).await?;
        std::fs::rename(&partial, dir.join(&name))
            .map_err(|e| AppError::io(&e).with_detail(format!("Copie avant migration : {e}")))
    }
    .await;

    if let Err(error) = copied {
        let _ = std::fs::remove_file(&partial);
        tracing::error!(error = %error, "Copie de sécurité avant migration impossible : migration reportée");
        return Err(AppError::internal("Copie de sécurité impossible avant la mise à jour du projet.")
            .with_key("backup.beforeMigrationFailed")
            .with_detail(error.to_string()));
    }

    tracing::info!(from = applied, to = latest, "Copie de sécurité avant migration enregistrée");
    Ok(())
}

/// Chemin d'une copie d'un projet, désignée par son nom de fichier tel que
/// [`list_backups`] le donne (aucun autre chemin n'est accepté).
pub fn backup_path(data_dir: &Path, project_id: &str, file_name: &str) -> AppResult<PathBuf> {
    let known = list_backups(data_dir, project_id)?.into_iter().any(|b| b.file_name == file_name);
    if !known {
        return Err(AppError::not_found("Copie de sécurité introuvable.").with_key("backup.notFound"));
    }

    Ok(backup_dir(data_dir, project_id)?.join(file_name))
}

/// Remet un projet dans l'état d'une de ses copies de sécurité.
///
/// L'état actuel est d'abord copié (la restauration peut donc elle-même être
/// annulée en restaurant cette copie, retournée). Si la base actuelle est
/// abîmée ou a disparu, cette copie est impossible : la base est mise de
/// côté dans le dossier du projet, et `None` est retourné. Si elle est saine
/// mais que la copie échoue (disque plein…), rien n'est touché.
///
/// Une copie qui ne s'ouvre pas avec la clé actuelle du projet (faite avant
/// un changement de visibilité) est refusée sans rien toucher.
pub async fn restore_backup(
    state: &AppState,
    project_id: &str,
    file_name: &str,
    viewer: &Viewer,
) -> AppResult<Option<BackupInfo>> {
    let project =
        project_service::find_stored_for_viewer(&state.app_db, project_id, viewer).await?.ok_or_else(not_found)?;
    let key = project_service::project_key_for_viewer(&project, viewer)?;
    let path = backup_path(&state.data_dir, project_id, file_name)?;

    verify_backup(&path, &key).await.map_err(|e| {
        AppError::validation("Cette copie ne s'ouvre pas avec la clé actuelle du projet (copie faite avant un changement de visibilité ?).")
            .with_key("backup.wrongKey")
            .with_detail(e.to_string())
    })?;

    // Copie de l'état actuel, sans tri : le tri pourrait sinon effacer la
    // copie à restaurer (la plus ancienne). Il est fait après.
    let (safety, old) = match write_backup(state, project_id, viewer).await {
        Ok(info) => (Some(info), OldDb::Erase),
        Err(error) if project_storage::is_damaged(state, project_id, &key).await? => {
            tracing::warn!(error = %error, "Base illisible : restauration sans copie de l'état actuel");
            (None, OldDb::SetAside)
        }
        Err(error) => return Err(error),
    };
    project_storage::replace_db_with_copy(state, project_id, &path, old).await?;
    prune(&state.data_dir, project_id, load_settings(&state.data_dir).keep())?;

    tracing::info!("Projet restauré depuis une copie de sécurité");
    Ok(safety)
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
