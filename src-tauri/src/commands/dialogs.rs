//! Fenêtres natives « Ouvrir » et « Enregistrer sous ».
//!
//! Les chemins de fichiers ne viennent jamais de l'interface : l'utilisateur
//! les choisit dans ces fenêtres. La fenêtre répond par un rappel ; ces
//! fonctions l'ouvrent tout de suite et renvoient une attente qui donne le
//! chemin choisi, ou `None` si l'utilisateur a annulé.
//!
//! L'attente ne garde que le canal de réponse (et pas la fenêtre), pour que
//! les commandes Tauri qui l'attendent restent `Send`.

use std::future::Future;
use std::path::PathBuf;

use tauri::Runtime;
use tauri_plugin_dialog::{FileDialogBuilder, FilePath};
use tokio::sync::oneshot;

use crate::error::{AppError, AppResult};

/// Réponse préparée par les tests de bout en bout, qui ne peuvent pas piloter
/// les fenêtres de Windows. Absente de la version publiée.
#[cfg(debug_assertions)]
fn prepared(variable: &str) -> Option<PathBuf> {
    std::env::var_os(variable).filter(|path| !path.is_empty()).map(PathBuf::from)
}

#[cfg(not(debug_assertions))]
fn prepared(_: &str) -> Option<PathBuf> {
    None
}

/// Titre de fenêtre reçu de l'interface, borné à 100 caractères.
pub fn title(title: &str) -> String {
    title.chars().take(100).collect()
}

/// « Enregistrer sous » : chemin choisi, ou `None` si l'utilisateur a annulé.
pub fn save_file<R: Runtime>(dialog: FileDialogBuilder<R>) -> impl Future<Output = AppResult<Option<PathBuf>>> {
    let (sender, receiver) = oneshot::channel();
    match prepared("GANIS_TEST_SAVE_AS") {
        Some(path) => drop(sender.send(Some(FilePath::Path(path)))),
        None => dialog.save_file(move |path| {
            let _ = sender.send(path);
        }),
    }
    async move { into_path(wait(receiver).await?) }
}

/// « Choisir un dossier » : chemin choisi, ou `None` si l'utilisateur a annulé.
pub fn pick_folder<R: Runtime>(dialog: FileDialogBuilder<R>) -> impl Future<Output = AppResult<Option<PathBuf>>> {
    let (sender, receiver) = oneshot::channel();
    match prepared("GANIS_TEST_FOLDER") {
        Some(path) => drop(sender.send(Some(FilePath::Path(path)))),
        None => dialog.pick_folder(move |path| {
            let _ = sender.send(path);
        }),
    }
    async move { into_path(wait(receiver).await?) }
}

/// « Ouvrir » (un fichier) : chemin choisi, ou `None` si l'utilisateur a annulé.
pub fn pick_file<R: Runtime>(dialog: FileDialogBuilder<R>) -> impl Future<Output = AppResult<Option<PathBuf>>> {
    let (sender, receiver) = oneshot::channel();
    dialog.pick_file(move |path| {
        let _ = sender.send(path);
    });
    async move { into_path(wait(receiver).await?) }
}

/// « Ouvrir » (plusieurs fichiers) : chemins choisis, ou `None` si
/// l'utilisateur a annulé.
pub fn pick_files<R: Runtime>(dialog: FileDialogBuilder<R>) -> impl Future<Output = AppResult<Option<Vec<PathBuf>>>> {
    let (sender, receiver) = oneshot::channel();
    dialog.pick_files(move |paths| {
        let _ = sender.send(paths);
    });
    async move {
        let Some(paths) = wait(receiver).await? else {
            return Ok(None);
        };
        paths.into_iter().map(file_path).collect::<AppResult<Vec<_>>>().map(Some)
    }
}

/// Réponse de la fenêtre (une fenêtre fermée de force compte comme une erreur).
async fn wait<T>(receiver: oneshot::Receiver<Option<T>>) -> AppResult<Option<T>> {
    receiver.await.map_err(|e| AppError::internal(e).with_detail("Fenêtre de fichier interrompue"))
}

fn into_path(path: Option<FilePath>) -> AppResult<Option<PathBuf>> {
    path.map(file_path).transpose()
}

fn file_path(path: FilePath) -> AppResult<PathBuf> {
    path.into_path().map_err(|e| AppError::io(e).with_detail("Emplacement choisi invalide"))
}
