//! Mise à jour intégrée.
//!
//! GANIS n'installe une nouvelle version que si l'utilisateur le demande.
//! Dans l'ordre : copie de sécurité vérifiée des projets, téléchargement,
//! contrôle de la signature, fermeture normale des documents, puis
//! installateur. Un échec à n'importe quelle étape n'installe rien.
//!
//! La signature est contrôlée avec la clé publique de `tauri.conf.json` ;
//! elle couvre aussi le numéro de version (`requireSignedVersion`) : un
//! ancien installateur ne peut pas se faire passer pour une nouvelle version.
//! Sans clé publique, l'installation intégrée est désactivée et l'interface
//! garde seulement la page de téléchargement.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use futures_util::future::{select, Either};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};
use tokio::sync::{Mutex, Notify};

use crate::error::{AppError, AppResult, ErrorCode};
use crate::services::{app_backup_service, backup_service, project_service, project_storage};
use crate::state::AppState;

/// Avancement envoyé à l'interface.
pub const PROGRESS_EVENT: &str = "ganis://update-progress";

const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
/// Silence du serveur pendant le téléchargement au-delà duquel on abandonne
/// (et non durée totale : une connexion lente doit pouvoir finir).
const READ_TIMEOUT: Duration = Duration::from_secs(45);

/// Une seule installation à la fois, et demande d'annulation.
#[derive(Default)]
pub struct UpdateControl {
    running: Mutex<()>,
    cancel: Notify,
}

impl UpdateControl {
    /// Interrompt le téléchargement en cours ; sans effet sinon.
    pub fn cancel(&self) {
        self.cancel.notify_waiters();
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "step")]
enum Progress {
    Backup,
    Download { percent: Option<u8> },
    Install,
}

/// Valeur préparée par les tests de bout en bout (serveur et clé
/// temporaires). Absente de la version publiée.
#[cfg(debug_assertions)]
fn prepared(variable: &str) -> Option<String> {
    std::env::var(variable).ok().filter(|value| !value.is_empty())
}

#[cfg(not(debug_assertions))]
fn prepared(_: &str) -> Option<String> {
    None
}

/// Clé publique qui contrôle les mises à jour ; `None` si elle n'est pas
/// encore renseignée.
fn public_key(app: &AppHandle) -> Option<String> {
    prepared("GANIS_TEST_UPDATE_KEY").or_else(|| {
        let key = app.config().plugins.0.get("updater")?.get("pubkey")?.as_str()?.trim();
        (!key.is_empty()).then(|| key.to_owned())
    })
}

/// Vrai si GANIS peut installer lui-même une mise à jour.
pub fn can_install(app: &AppHandle) -> bool {
    cfg!(windows) && public_key(app).is_some()
}

fn failure(key: &'static str, message: &str) -> AppError {
    AppError::new(ErrorCode::Io, message).with_key(key)
}

/// Message clair pour chaque cause d'échec du module de mise à jour.
fn explain(error: UpdaterError) -> AppError {
    let known = match &error {
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion
        | UpdaterError::InvalidUpdaterFormat => failure(
            "update.untrusted",
            "Le fichier reçu n'est pas une version authentique de GANIS : il n'a pas été installé.",
        ),
        UpdaterError::Reqwest(_) | UpdaterError::Network(_) => failure(
            "update.network",
            "Le téléchargement n'a pas abouti : connexion interrompue ou serveur injoignable. Rien n'a été installé.",
        ),
        UpdaterError::ReleaseNotFound
        | UpdaterError::Serialization(_)
        | UpdaterError::TargetNotFound(_)
        | UpdaterError::TargetsNotFound(_) => unavailable(),
        _ => failure("update.failed", "La mise à jour n'a pas pu être installée."),
    };
    known.with_detail(error)
}

fn unavailable() -> AppError {
    failure("update.unavailable", "Cette version ne peut pas être installée depuis GANIS.")
}

/// Copie `app.db` et les projets accessibles qui ont changé depuis leur
/// dernière copie. Une copie impossible arrête la mise à jour.
///
/// Un projet que GANIS n'arrive déjà plus à ouvrir est passé : ses fichiers
/// ne sont pas touchés, ses copies existantes restent, et il ne doit pas
/// empêcher d'installer la version qui saurait le réparer.
pub async fn backup_before_update(state: &AppState) -> AppResult<()> {
    app_backup_service::backup_if_needed(&state.app_db, &state.data_dir).await.map_err(|error| {
        failure("update.appBackup", "La copie de sécurité de vos données a échoué : rien n'a été installé.")
            .with_detail(format!("{error} {}", error.detail().unwrap_or_default()))
    })?;

    let viewer = state.viewer().await;
    for project in project_service::list_for_viewer(&state.app_db, &viewer).await? {
        if let Err(error) = project_storage::pool_for_viewer(state, &project.id, &viewer).await {
            tracing::warn!(error = %error, "Mise à jour : projet déjà illisible, non copié");
            continue;
        }
        let copied = match backup_service::backup_due(state, &project.id, Duration::ZERO) {
            Ok(false) => continue,
            Ok(true) => backup_service::backup_project(state, &project.id, &viewer).await.map(|_| ()),
            Err(error) => Err(error),
        };
        copied.map_err(|error| {
            failure("update.projectBackup", "La copie de sécurité d'un projet a échoué : rien n'a été installé.")
                .with_param("name", project.name.clone())
                .with_detail(format!("{error} {}", error.detail().unwrap_or_default()))
        })?;
    }
    Ok(())
}

/// Cherche la version publiée. `on_exit` est appelée juste avant que GANIS
/// laisse la place à l'installateur.
async fn find(app: &AppHandle, on_exit: impl Fn() + Send + Sync + 'static) -> AppResult<Update> {
    let key = public_key(app).ok_or_else(unavailable)?;
    let mut builder = app
        .updater_builder()
        .pubkey(key)
        .configure_client(|client| client.connect_timeout(CONNECT_TIMEOUT).read_timeout(READ_TIMEOUT))
        .on_before_exit(on_exit);
    if let Some(url) = prepared("GANIS_TEST_UPDATE_URL") {
        let url = url.parse().map_err(AppError::internal)?;
        builder = builder.endpoints(vec![url]).map_err(explain)?;
    }
    let updater = builder.build().map_err(explain)?;

    // Le délai ne couvre que cette question, pas le téléchargement.
    let found = tokio::time::timeout(CHECK_TIMEOUT, updater.check())
        .await
        .map_err(|e| failure("update.network", "Le serveur ne répond pas.").with_detail(e))?
        .map_err(explain)?;
    let update = found.ok_or_else(unavailable)?;

    if !cfg!(debug_assertions) && update.download_url.scheme() != "https" {
        return Err(unavailable().with_detail("Adresse de téléchargement non sécurisée"));
    }
    Ok(update)
}

/// Télécharge et contrôle la signature ; `None` si l'utilisateur a annulé.
async fn download(app: &AppHandle, update: &Update, cancel: &Notify) -> AppResult<Option<Vec<u8>>> {
    let mut received: u64 = 0;
    let mut shown = None;
    let on_chunk = |size: usize, total: Option<u64>| {
        received += size as u64;
        let percent = total.filter(|total| *total > 0).map(|total| (received.min(total) * 100 / total) as u8);
        if percent != shown {
            shown = percent;
            let _ = app.emit(PROGRESS_EVENT, Progress::Download { percent });
        }
    };

    let cancelled = std::pin::pin!(cancel.notified());
    let running = std::pin::pin!(update.download(on_chunk, || {}));
    match select(cancelled, running).await {
        Either::Left(_) => Ok(None),
        Either::Right((bytes, _)) => bytes.map(Some).map_err(explain),
    }
}

/// Installe la dernière version publiée. En cas de réussite, GANIS se ferme
/// (l'installateur le relance) : cette fonction ne revient donc qu'en cas
/// d'échec, ou avec `false` si l'utilisateur a annulé.
///
/// `close` ferme proprement les documents et la session, comme à la
/// fermeture normale.
pub async fn install(app: &AppHandle, close: fn(&AppHandle)) -> AppResult<bool> {
    let control = app.state::<UpdateControl>();
    let _running = control
        .running
        .try_lock()
        .map_err(|_| AppError::conflict("Une mise à jour est déjà en cours.").with_key("update.running"))?;

    let closed = Arc::new(AtomicBool::new(false));
    let update = {
        let (app, closed) = (app.clone(), closed.clone());
        let handle = app.clone();
        find(&handle, move || {
            closed.store(true, Ordering::SeqCst);
            close(&app);
        })
        .await?
    };

    let _ = app.emit(PROGRESS_EVENT, Progress::Backup);
    backup_before_update(&app.state::<AppState>()).await?;

    let _ = app.emit(PROGRESS_EVENT, Progress::Download { percent: None });
    let Some(bytes) = download(app, &update, &control.cancel).await? else {
        return Ok(false);
    };

    let _ = app.emit(PROGRESS_EVENT, Progress::Install);
    tracing::info!(version = %update.version, "Installation d'une mise à jour");
    // Hors du fil asynchrone : la fermeture des documents attend des écritures.
    let outcome =
        tauri::async_runtime::spawn_blocking(move || update.install(bytes)).await.map_err(AppError::internal)?;

    // Toujours là : l'installateur n'a pas démarré. La session a pu être
    // fermée entre-temps ; l'interface doit alors le montrer.
    if closed.load(Ordering::SeqCst) {
        let _ = app.emit(crate::commands::auth::SESSION_EXPIRED_EVENT, ());
    }
    outcome.map_err(explain)?;
    Err(failure("update.failed", "La mise à jour n'a pas pu être installée."))
}

#[cfg(test)]
#[path = "update_tests.rs"]
mod tests;
