//! Copies des projets dans un dossier choisi par l'utilisateur : clé USB,
//! disque externe, dossier synchronisé (ADR 0008).
//!
//! Contrairement aux copies de `backup_service`, lisibles seulement sur cet
//! ordinateur, celles-ci sont des `.ganix` complets protégés par un mot de
//! passe : elles s'importent dans n'importe quel GANIS.
//!
//! - Réglage propre à chaque compte : la clé tirée du mot de passe est
//!   enfermée par la clé du compte, le mot de passe n'est jamais gardé.
//! - Copie automatique : un projet ouvert qui a changé, une fois par jour.
//! - Dossier absent (clé débranchée) : rien n'est écrit ailleurs, la copie
//!   est notée en attente et se fait au retour du dossier.
//! - Seuls les fichiers écrits avec la clé actuelle sont triés : jamais un
//!   autre fichier du dossier, même au nom ressemblant.

use crate::error::{AppError, AppResult};
use crate::models::project::Project;
use crate::security::aad;
use crate::security::crypto::{self, KdfParams, SecretKey};
use crate::services::{backup_service, ganix_service, project_service, project_storage};
use crate::state::{AppState, Viewer};
use chrono::{DateTime, Duration, Local, Utc};
use ganix_service::FileLock;
use serde::Serialize;
use sqlx::SqlitePool;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use zeroize::Zeroizing;

/// Sous-dossier créé dans le dossier choisi. S'il a disparu, le dossier est
/// considéré comme absent (une autre clé USB a pu prendre la même lettre).
pub const FOLDER_NAME: &str = "Copies GANIS";

/// Copies gardées par projet.
pub const KEEP: usize = 5;

/// Délai avant de réessayer après un échec d'écriture.
const RETRY_MINUTES: i64 = 30;

/// Retard à partir duquel l'utilisateur est prévenu.
const OVERDUE_DAYS: i64 = 7;

/// Date dans le nom d'une copie (UTC).
const STAMP: &str = "%Y-%m-%dT%H-%M-%SZ";
const STAMP_LEN: usize = "2026-01-01T00-00-00Z".len();

/// État montré dans les paramètres.
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalBackupStatus {
    /// Dossier des copies.
    pub folder: String,
    /// Le dossier est accessible en ce moment.
    pub available: bool,
    /// Copies gardées par projet.
    pub keep: u32,
    /// Dernière copie réussie, tous projets confondus (RFC 3339).
    pub last_copy_at: Option<String>,
    /// Des copies attendues n'ont pas pu être faites.
    pub pending: bool,
    /// Elles attendent depuis plusieurs jours : l'utilisateur est prévenu.
    pub overdue: bool,
}

/// Résultat de « Copier maintenant ».
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalBackupReport {
    pub copied: u32,
    /// Projets inchangés, dont la dernière copie est toujours là.
    pub unchanged: u32,
    /// Noms des projets qui n'ont pas pu être copiés.
    pub failed: Vec<String>,
}

struct Config {
    user_id: String,
    folder: PathBuf,
    lock: FileLock,
}

#[derive(sqlx::FromRow)]
struct ConfigRow {
    folder_sealed: String,
    key_sealed: String,
    kdf_salt: String,
    kdf_memory_kib: u32,
    kdf_iterations: u32,
    kdf_parallelism: u32,
}

#[derive(Default, sqlx::FromRow)]
struct ProjectRow {
    last_copy_at: Option<String>,
    failed_at: Option<String>,
}

fn unavailable() -> AppError {
    AppError::validation("Le dossier des copies est introuvable.").with_key("externalBackup.unavailable")
}

fn folder_aad(user_id: &str) -> String {
    aad::field("external_backups", "folder", user_id)
}

fn key_aad(user_id: &str) -> String {
    aad::field("external_backups", "key", user_id)
}

fn parse(date: Option<&str>) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(date?).ok().map(|date| date.with_timezone(&Utc))
}

// ----------------------------------------------------------------------------
// Réglage
// ----------------------------------------------------------------------------

async fn load(pool: &SqlitePool, user_id: &str, account_key: &SecretKey) -> AppResult<Option<Config>> {
    let Some(row) = sqlx::query_as::<_, ConfigRow>(
        "SELECT folder_sealed, key_sealed, kdf_salt, kdf_memory_kib, kdf_iterations, kdf_parallelism \
         FROM external_backups WHERE user_id = ?",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    else {
        return Ok(None);
    };

    let key = crypto::unwrap_key(account_key, &key_aad(user_id), &row.key_sealed)?
        .ok_or_else(|| AppError::internal("Clé des copies externes illisible"))?;

    Ok(Some(Config {
        user_id: user_id.to_owned(),
        folder: PathBuf::from(crypto::open_text(account_key, &folder_aad(user_id), &row.folder_sealed)?),
        lock: FileLock {
            key,
            salt: row.kdf_salt,
            params: KdfParams {
                memory_kib: row.kdf_memory_kib,
                iterations: row.kdf_iterations,
                parallelism: row.kdf_parallelism,
            },
        },
    }))
}

/// Réglage du compte connecté.
async fn current(state: &AppState) -> AppResult<Option<Config>> {
    let (user, key) = state.require_session().await?;
    load(&state.app_db, &user.id, &key).await
}

/// État des copies externes du compte connecté ; `None` : pas activées.
pub async fn status(state: &AppState) -> AppResult<Option<ExternalBackupStatus>> {
    let Some(config) = current(state).await? else {
        return Ok(None);
    };

    let (last_copy_at, pending_since): (Option<String>, Option<String>) =
        sqlx::query_as("SELECT max(last_copy_at), min(pending_since) FROM external_backup_projects WHERE user_id = ?")
            .bind(&config.user_id)
            .fetch_one(&state.app_db)
            .await?;
    let pending = parse(pending_since.as_deref());

    Ok(Some(ExternalBackupStatus {
        available: config.folder.is_dir(),
        folder: config.folder.to_string_lossy().into_owned(),
        keep: KEEP as u32,
        last_copy_at,
        pending: pending.is_some(),
        overdue: pending.is_some_and(|since| Utc::now() - since >= Duration::days(OVERDUE_DAYS)),
    }))
}

/// Active les copies dans `chosen` (ou change de dossier et de mot de
/// passe). Les copies déjà faites restent où elles sont, avec leur ancien
/// mot de passe.
pub async fn enable(state: &AppState, chosen: &Path, password: Zeroizing<String>) -> AppResult<()> {
    let (user, account_key) = state.require_session().await?;
    crate::services::auth_service::validate_new_password(&password, &user.username)?;

    let folder = if chosen.file_name().is_some_and(|name| name == FOLDER_NAME) {
        chosen.to_owned()
    } else {
        chosen.join(FOLDER_NAME)
    };

    // Dans le dossier de données, la copie disparaîtrait avec l'original.
    let real = |path: &Path| std::fs::canonicalize(path).map_err(|e| unavailable().with_detail(e));
    if real(chosen)?.starts_with(real(&state.data_dir)?) {
        return Err(AppError::validation("Choisissez un dossier hors des données de GANIS.")
            .with_key("externalBackup.insideData"));
    }
    let Some(folder_text) = folder.to_str() else {
        return Err(unavailable().with_detail("chemin non UTF-8"));
    };

    // Dossier en lecture seule : mieux vaut le savoir maintenant.
    let probe = folder.join(format!("{}.part", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&folder)
        .and_then(|()| std::fs::write(&probe, b"GANIS"))
        .and_then(|()| std::fs::remove_file(&probe))
        .map_err(|e| {
            AppError::io(&e).with_key("externalBackup.notWritable").with_detail(format!("Dossier des copies : {e}"))
        })?;

    let lock = FileLock::from_password(password).await?;
    let _running = state.external_backups.lock().await;

    let mut tx = state.app_db.begin().await?;
    sqlx::query(
        "INSERT OR REPLACE INTO external_backups \
         (user_id, folder_sealed, key_sealed, kdf_salt, kdf_memory_kib, kdf_iterations, kdf_parallelism) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&user.id)
    .bind(crypto::seal_text(&account_key, &folder_aad(&user.id), folder_text)?)
    .bind(crypto::wrap_key(&account_key, &key_aad(&user.id), &lock.key)?)
    .bind(&lock.salt)
    .bind(lock.params.memory_kib)
    .bind(lock.params.iterations)
    .bind(lock.params.parallelism)
    .execute(&mut *tx)
    .await?;
    // Nouveau dossier ou nouveau mot de passe : tout est à recopier.
    sqlx::query("DELETE FROM external_backup_projects WHERE user_id = ?").bind(&user.id).execute(&mut *tx).await?;
    tx.commit().await?;

    tracing::info!("Copies externes activées");
    Ok(())
}

/// Arrête les copies externes. Les fichiers déjà copiés restent.
pub async fn disable(state: &AppState) -> AppResult<()> {
    let user = state.require_user().await?;
    let _running = state.external_backups.lock().await;
    forget_account(&state.app_db, &user.id).await
}

/// Oublie le réglage d'un compte (copies arrêtées ou compte supprimé).
pub async fn forget_account(pool: &SqlitePool, user_id: &str) -> AppResult<()> {
    for sql in
        ["DELETE FROM external_backups WHERE user_id = ?", "DELETE FROM external_backup_projects WHERE user_id = ?"]
    {
        sqlx::query(sql).bind(user_id).execute(pool).await?;
    }
    Ok(())
}

/// Oublie un projet supprimé définitivement (ses copies externes restent).
pub async fn forget_project(pool: &SqlitePool, project_id: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM external_backup_projects WHERE project_id = ?").bind(project_id).execute(pool).await?;
    Ok(())
}

// ----------------------------------------------------------------------------
// Fichiers du dossier
// ----------------------------------------------------------------------------

/// Fin du nom des copies d'un projet, avant la date.
fn marker(project_id: &str) -> String {
    format!(" ({}) ", project_id.chars().take(8).collect::<String>())
}

/// `<nom du projet> (<début de l'identifiant>) <date>.ganix`.
fn file_name(project: &Project, at: DateTime<Utc>) -> String {
    let suggested = ganix_service::suggested_file_name(&project.name);
    let name: String = suggested.trim_end_matches(".ganix").chars().take(80).collect();

    format!("{}{}{}.ganix", name.trim_end(), marker(&project.id), at.format(STAMP))
}

/// Date d'une copie de ce projet d'après son nom (`None` : autre fichier).
fn stamp_in<'a>(file_name: &'a str, project_id: &str) -> Option<&'a str> {
    let (_, stamp) = file_name.strip_suffix(".ganix")?.rsplit_once(&marker(project_id))?;
    (stamp.len() == STAMP_LEN && chrono::NaiveDateTime::parse_from_str(stamp, STAMP).is_ok()).then_some(stamp)
}

/// Copies d'un projet faites avec la clé actuelle, de la plus récente à la
/// plus ancienne.
fn copies_of(config: &Config, project_id: &str) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(&config.folder) else {
        return Vec::new();
    };

    let mut copies: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let stamp = stamp_in(&name, project_id)?.to_owned();
            let ours = ganix_service::salt_of(&entry.path()).is_some_and(|salt| salt == config.lock.salt);
            ours.then(|| (stamp, entry.path()))
        })
        .collect();
    copies.sort_by(|a, b| b.0.cmp(&a.0));

    copies.into_iter().map(|(_, path)| path).collect()
}

/// Copies de ce projet restées inachevées (arrêt brutal, clé retirée).
fn clean_partial(config: &Config, project_id: &str) {
    let Ok(entries) = std::fs::read_dir(&config.folder) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.strip_suffix(".part").is_some_and(|name| stamp_in(name, project_id).is_some()) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

// ----------------------------------------------------------------------------
// Copie
// ----------------------------------------------------------------------------

async fn project_row(pool: &SqlitePool, user_id: &str, project_id: &str) -> AppResult<ProjectRow> {
    Ok(sqlx::query_as(
        "SELECT last_copy_at, failed_at FROM external_backup_projects WHERE user_id = ? AND project_id = ?",
    )
    .bind(user_id)
    .bind(project_id)
    .fetch_optional(pool)
    .await?
    .unwrap_or_default())
}

/// Le projet a changé depuis cette copie.
fn changed_since(state: &AppState, project_id: &str, copied: Option<DateTime<Utc>>) -> AppResult<bool> {
    let dir = project_storage::project_dir(state, project_id)?;
    Ok(match (backup_service::last_change(&dir), copied) {
        (None, _) => false,
        (Some(_), None) => true,
        (Some(changed), Some(copied)) => changed > SystemTime::from(copied),
    })
}

/// Copie automatique due : le projet a changé, sa dernière copie n'est pas
/// d'aujourd'hui, et le dernier échec n'est pas tout récent.
fn due(row: &ProjectRow, changed: bool, now: DateTime<Utc>) -> bool {
    let day = |date: DateTime<Utc>| date.with_timezone(&Local).date_naive();
    let copied_today = parse(row.last_copy_at.as_deref()).is_some_and(|date| day(date) == day(now));
    let failed_recently =
        parse(row.failed_at.as_deref()).is_some_and(|date| now - date < Duration::minutes(RETRY_MINUTES));

    changed && !copied_today && !failed_recently
}

/// Une copie attendue n'a pas pu être faite. `failed` : essai raté (et non
/// dossier absent, dont le retour doit déclencher la copie tout de suite).
async fn mark_pending(
    pool: &SqlitePool,
    user_id: &str,
    project_id: &str,
    now: DateTime<Utc>,
    failed: bool,
) -> AppResult<()> {
    let now = now.to_rfc3339();
    sqlx::query(
        "INSERT INTO external_backup_projects (user_id, project_id, failed_at, pending_since) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT (user_id, project_id) DO UPDATE SET \
         failed_at = coalesce(?3, failed_at), pending_since = coalesce(pending_since, ?4)",
    )
    .bind(user_id)
    .bind(project_id)
    .bind(failed.then_some(&now))
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(())
}

/// Copie un projet, note le résultat et ne garde que les plus récentes.
async fn copy(state: &AppState, viewer: &Viewer, config: &Config, project: &Project) -> AppResult<()> {
    // Avant la lecture : une modification faite pendant la copie compte
    // comme un changement à copier la fois suivante.
    let started = Utc::now();
    clean_partial(config, &project.id);

    let written = async {
        let pool = project_storage::pool_for_viewer(state, &project.id, viewer).await?;
        ganix_service::write_protected_ganix(
            &pool,
            project,
            &config.folder.join(file_name(project, started)),
            &ganix_service::work_dir(&state.data_dir),
            &config.lock,
            &ganix_service::no_progress,
        )
        .await
    }
    .await;

    if let Err(error) = written {
        mark_pending(&state.app_db, &config.user_id, &project.id, started, true).await?;
        return Err(error);
    }

    sqlx::query("INSERT OR REPLACE INTO external_backup_projects (user_id, project_id, last_copy_at) VALUES (?, ?, ?)")
        .bind(&config.user_id)
        .bind(&project.id)
        .bind(started.to_rfc3339())
        .execute(&state.app_db)
        .await?;

    for old in copies_of(config, &project.id).into_iter().skip(KEEP) {
        if let Err(e) = std::fs::remove_file(old) {
            tracing::warn!(error = %e, "Ancienne copie externe non supprimée");
        }
    }
    Ok(())
}

/// Copies automatiques des projets ouverts (chaque minute, voir `lib.rs`).
/// Un échec est journalisé, sans gêner le travail en cours.
pub async fn copy_open_projects(state: &AppState) {
    if let Err(error) = copy_open_projects_at(state, Utc::now()).await {
        tracing::error!(error = %error, detail = error.detail().unwrap_or_default(), "Copies externes impossibles");
    }
}

async fn copy_open_projects_at(state: &AppState, now: DateTime<Utc>) -> AppResult<()> {
    let viewer = state.viewer().await;
    let Viewer::Account { user_id, key } = &viewer else {
        return Ok(());
    };
    // Une série déjà en cours s'en charge.
    let Ok(_running) = state.external_backups.try_lock() else {
        return Ok(());
    };
    let Some(config) = load(&state.app_db, user_id, key).await? else {
        return Ok(());
    };

    let ids: Vec<String> = state.project_pools.lock().await.keys().cloned().collect();
    for id in ids {
        let row = project_row(&state.app_db, user_id, &id).await?;
        if !due(&row, changed_since(state, &id, parse(row.last_copy_at.as_deref()))?, now) {
            continue;
        }
        if !config.folder.is_dir() {
            mark_pending(&state.app_db, user_id, &id, now, false).await?;
            continue;
        }
        let Some(project) = project_service::find_for_viewer(&state.app_db, &id, &viewer).await? else {
            continue;
        };
        match copy(state, &viewer, &config, &project).await {
            Ok(()) => tracing::info!("Copie externe d'un projet enregistrée"),
            Err(error) => tracing::error!(
                error = %error,
                detail = error.detail().unwrap_or_default(),
                "Copie externe d'un projet impossible"
            ),
        }
    }
    Ok(())
}

/// « Copier maintenant » : tous les projets accessibles au compte, même
/// jamais ouverts, sauf ceux dont la dernière copie est à jour.
pub async fn copy_all(state: &AppState) -> AppResult<ExternalBackupReport> {
    let _running = state.external_backups.lock().await;
    let config = current(state)
        .await?
        .ok_or_else(|| AppError::validation("Choisissez d'abord un dossier.").with_key("externalBackup.notEnabled"))?;
    if !config.folder.is_dir() {
        return Err(unavailable());
    }

    let viewer = state.viewer().await;
    let mut report = ExternalBackupReport::default();

    for project in project_service::list_for_viewer(&state.app_db, &viewer).await? {
        // Session fermée ou changée entre-temps : on s'arrête là.
        if state.require_user().await?.id != config.user_id {
            return Err(AppError::unauthorized());
        }

        let row = project_row(&state.app_db, &config.user_id, &project.id).await?;
        let copied = parse(row.last_copy_at.as_deref());
        if copied.is_some()
            && !changed_since(state, &project.id, copied)?
            && !copies_of(&config, &project.id).is_empty()
        {
            report.unchanged += 1;
            continue;
        }

        match copy(state, &viewer, &config, &project).await {
            Ok(()) => report.copied += 1,
            Err(error) => {
                tracing::error!(
                    error = %error,
                    detail = error.detail().unwrap_or_default(),
                    "Copie externe d'un projet impossible"
                );
                report.failed.push(project.name);
            }
        }
    }

    Ok(report)
}

#[cfg(test)]
#[path = "external_backup_tests.rs"]
mod tests;
