//! Copies de sécurité de la base de l'application (`app.db`).
//!
//! `app.db` contient les comptes et les clés de tous les projets : sans
//! elle, leurs fichiers ne s'ouvrent plus. Ses copies, chiffrées avec la clé
//! d'appareil et vérifiées, sont dans `copies-de-securite/application/`.
//!
//! Une ancienne copie accepte encore les clés qu'elle contient. Quand une
//! clé a été retirée (mot de passe changé, projet rendu privé, compte
//! supprimé), les copies qui la contiennent sont donc effacées, mais
//! seulement une fois une copie neuve vérifiée.

use crate::db::app_db::{self, app_db_path, APP_DB_FILE};
use crate::db::project_db::{close_db, export_encrypted, has_content, opens_with_key};
use crate::error::{AppError, AppResult};
use crate::security::crypto::SecretKey;
use crate::security::device_key;
use crate::services::backup_service::{self, BackupInfo, BACKUP_DIR};
use crate::services::project_storage::{retry_locked, PROJECTS_DIR};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqliteConnection, SqlitePool};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// Dossier des copies d'`app.db`, à côté de ceux des projets.
const APP_BACKUPS: &str = "application";

/// Nombre de copies gardées (les plus récentes).
pub const KEEP: usize = 10;

/// Écart minimal entre deux copies quand aucune clé n'a changé.
const MINOR_INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Copie en cours de remise en place.
const RESTORING_FILE: &str = "app.db.restoring";

fn dir_of(data_dir: &Path) -> PathBuf {
    data_dir.join(BACKUP_DIR).join(APP_BACKUPS)
}

/// Copies présentes, de la plus récente à la plus ancienne.
pub fn list(data_dir: &Path) -> Vec<BackupInfo> {
    backup_service::list_dir(&dir_of(data_dir))
}

/// Copies que cette clé ouvre : les seules qui peuvent être restaurées.
pub async fn list_usable(data_dir: &Path, key: &SecretKey) -> Vec<BackupInfo> {
    let mut usable = Vec::new();
    for backup in list(data_dir) {
        if opens_with_key(&dir_of(data_dir).join(&backup.file_name), key).await {
            usable.push(backup);
        }
    }
    usable
}

/// Vrai s'il existe des projets : `app.db` devrait donc exister aussi.
pub fn has_projects(data_dir: &Path) -> bool {
    std::fs::read_dir(data_dir.join(PROJECTS_DIR))
        .is_ok_and(|dirs| dirs.flatten().any(|dir| has_content(&dir.path().join(crate::db::project_db::DB_FILE))))
}

// ----------------------------------------------------------------------------
// Contenu essentiel : les clés
// ----------------------------------------------------------------------------

/// Clés contenues dans une base de l'application.
#[derive(Debug, Default, PartialEq, Eq)]
struct Keys {
    /// Verrous des comptes (un par mot de passe ou clé de récupération).
    accounts: BTreeSet<String>,
    /// Projets : identifiant, clé enfermée, clé en clair (projet public).
    projects: BTreeSet<(String, String, String)>,
}

impl Keys {
    async fn read(conn: &mut SqliteConnection) -> Result<Self, sqlx::Error> {
        let mut accounts: BTreeSet<String> = sqlx::query_scalar::<_, String>("SELECT wrapped_key FROM user_key_slots")
            .fetch_all(&mut *conn)
            .await?
            .into_iter()
            .collect();
        // Comptes d'avant les verrous.
        accounts.extend(
            sqlx::query_scalar::<_, String>("SELECT password_hash FROM users WHERE password_hash <> ''")
                .fetch_all(&mut *conn)
                .await?,
        );
        let projects = sqlx::query_as("SELECT id, coalesce(wrapped_key, ''), coalesce(public_key, '') FROM projects")
            .fetch_all(&mut *conn)
            .await?
            .into_iter()
            .collect();
        Ok(Self { accounts, projects })
    }

    async fn of_copy(path: &Path, key: &SecretKey) -> Result<Self, sqlx::Error> {
        let mut conn = SqliteConnectOptions::new()
            .filename(path)
            .pragma("key", key.sqlcipher_pragma().to_string())
            .create_if_missing(false)
            .read_only(true)
            .connect()
            .await?;
        let keys = Self::read(&mut conn).await;
        let _ = conn.close().await;
        keys
    }

    /// Vrai si `old` contient une clé qui a été retirée depuis. Un projet
    /// supprimé n'en est pas une : ses données n'existent plus.
    fn revokes(&self, old: &Self) -> bool {
        !old.accounts.is_subset(&self.accounts)
            || old.projects.iter().any(|(id, _, public)| {
                !public.is_empty() && self.projects.iter().any(|(other, _, now)| other == id && now != public)
            })
    }
}

// ----------------------------------------------------------------------------
// Copier
// ----------------------------------------------------------------------------

fn modified(path: &Path) -> Option<SystemTime> {
    std::fs::metadata(path).ok()?.modified().ok()
}

/// Copie `app.db` si elle a changé depuis la dernière copie : tout de suite
/// quand un compte, un projet ou une clé a changé, sinon une fois par heure.
pub async fn backup_if_needed(pool: &SqlitePool, data_dir: &Path) -> AppResult<bool> {
    let Some(key) = device_key::load(data_dir).ok().flatten() else {
        return Err(AppError::internal("Clé d'appareil introuvable"));
    };

    if let Some(last) = list(data_dir).first() {
        let path = dir_of(data_dir).join(&last.file_name);
        let db = app_db_path(data_dir);
        let wal = data_dir.join(format!("{APP_DB_FILE}-wal"));
        let (copied, changed) = (modified(&path), modified(&db).max(modified(&wal)));
        if copied > changed {
            return Ok(false);
        }

        let recent = copied.and_then(|at| at.elapsed().ok()).is_some_and(|age| age < MINOR_INTERVAL);
        if recent {
            let mut conn = pool.acquire().await?;
            let now = Keys::read(&mut conn).await?;
            drop(conn);
            // Copie illisible : une neuve est faite.
            if Keys::of_copy(&path, &key).await.is_ok_and(|old| old == now) {
                return Ok(false);
            }
        }
    }

    backup(pool, data_dir, &key, "").await?;
    Ok(true)
}

/// Fait une copie vérifiée, puis le tri des anciennes.
pub async fn backup(pool: &SqlitePool, data_dir: &Path, key: &SecretKey, note: &str) -> AppResult<()> {
    let dir = dir_of(data_dir);
    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Dossier des copies d'app.db : {e}")))?;

    let name = format!("{}{note}.db", stamp());
    let partial = dir.join(format!("{name}.partial"));

    let copied = async {
        export_encrypted(pool, &partial, key).await?;
        backup_service::verify_backup(&partial, key).await?;
        std::fs::rename(&partial, dir.join(&name))
            .map_err(|e| AppError::io(&e).with_detail(format!("Copie d'app.db : {e}")))
    }
    .await;
    if let Err(error) = copied {
        let _ = std::fs::remove_file(&partial);
        return Err(error);
    }

    tidy(&dir, &name, data_dir, key).await;
    tracing::info!("Copie de sécurité d'app.db enregistrée");
    Ok(())
}

/// Efface les copies en trop, et celles qui contiennent une clé retirée.
async fn tidy(dir: &Path, newest: &str, data_dir: &Path, key: &SecretKey) {
    let Ok(now) = Keys::of_copy(&dir.join(newest), key).await else {
        // Base d'avant les verrous des comptes (copie avant mise à jour).
        return;
    };

    let mut kept = 1;
    for backup in list(data_dir).into_iter().filter(|backup| backup.file_name != newest) {
        let path = dir.join(&backup.file_name);
        let revoked = Keys::of_copy(&path, key).await.is_ok_and(|old| now.revokes(&old));
        if !revoked && kept < KEEP {
            kept += 1;
            continue;
        }
        if let Err(e) = retry_locked(|| std::fs::remove_file(&path)) {
            tracing::warn!(error = %e, "Ancienne copie d'app.db non supprimée");
        }
    }
}

fn stamp() -> String {
    chrono::Utc::now().format("%Y-%m-%dT%H-%M-%S%.3fZ").to_string()
}

// ----------------------------------------------------------------------------
// Restaurer
// ----------------------------------------------------------------------------

/// Met de côté la base actuelle, sans l'effacer.
fn set_aside(data_dir: &Path) -> AppResult<()> {
    let stamp = stamp();
    // La base d'abord : son journal ne doit jamais rester sans elle auprès
    // d'une autre base, et l'alerte revient si GANIS s'arrête ici.
    for suffix in ["", "-wal", "-journal", "-shm"] {
        let from = data_dir.join(format!("{APP_DB_FILE}{suffix}"));
        let to = data_dir.join(format!("{APP_DB_FILE}.illisible-{stamp}{suffix}"));
        match retry_locked(|| std::fs::rename(&from, &to)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(AppError::io(&e).with_detail(format!("Mise de côté d'app.db : {e}"))),
        }
    }
    Ok(())
}

/// Remet une copie à la place d'`app.db` (fermée). La copie est vérifiée
/// avant de toucher à quoi que ce soit.
pub async fn restore(data_dir: &Path, file_name: &str) -> AppResult<()> {
    if !list(data_dir).iter().any(|backup| backup.file_name == file_name) {
        return Err(AppError::not_found("Copie de sécurité introuvable.").with_key("backup.notFound"));
    }
    let key =
        device_key::load(data_dir).ok().flatten().ok_or_else(|| AppError::internal("Clé d'appareil introuvable"))?;
    let copy = dir_of(data_dir).join(file_name);
    backup_service::verify_backup(&copy, &key).await?;

    let staging = data_dir.join(RESTORING_FILE);
    std::fs::copy(&copy, &staging).map_err(|e| {
        let _ = std::fs::remove_file(&staging);
        AppError::io(&e).with_detail(format!("Préparation de la restauration d'app.db : {e}"))
    })?;
    set_aside(data_dir)?;
    retry_locked(|| std::fs::rename(&staging, app_db_path(data_dir)))
        .map_err(|e| AppError::io(&e).with_detail(format!("Mise en place de la copie d'app.db : {e}")))?;

    tracing::info!("app.db restaurée depuis une copie de sécurité");
    Ok(())
}

/// Repart d'une base vide, à la demande : rien n'est effacé. L'ancienne
/// base et ses copies sont mises de côté, les projets restent en place.
pub async fn start_over(data_dir: &Path) -> AppResult<()> {
    set_aside(data_dir)?;

    let copies = dir_of(data_dir);
    if copies.exists() {
        let aside = data_dir.join(BACKUP_DIR).join(format!("{APP_BACKUPS}-ancienne-{}", stamp()));
        retry_locked(|| std::fs::rename(&copies, &aside))
            .map_err(|e| AppError::io(&e).with_detail(format!("Mise de côté des copies d'app.db : {e}")))?;
    }

    let pool = app_db::create_app_db(data_dir).await?;
    close_db(&pool).await;
    tracing::warn!("Nouvelle base de l'application créée à la demande");
    Ok(())
}
