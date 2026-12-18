//! Commandes Tauri des paquets `.ganixpkg` (modèles et réglages
//! réutilisables, voir `services::ganix_service::package`).
//!
//! Comme pour le `.ganix`, les fenêtres de fichier s'ouvrent côté Rust :
//! l'interface ne donne jamais de chemin. Elle fournit le contenu choisi à
//! l'export, et reçoit le contenu contrôlé à l'ouverture ; elle l'applique
//! ensuite au projet par les commandes habituelles, qui revalident tout.

use super::dialogs;
use crate::error::{AppError, AppResult};
use crate::services::ganix_service::{self, PackageDraft, PackageFile, PACKAGE_EXTENSION};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::State;
use tauri_plugin_dialog::DialogExt;

const FILTER_NAME: &str = "Paquet GANIS";

/// Événement envoyé à l'interface quand un `.ganixpkg` est ouvert alors que
/// GANIS tourne déjà.
pub const OPENED_EVENT: &str = "ganixpkg-opened";

fn has_package_extension(path: &Path) -> bool {
    path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case(PACKAGE_EXTENSION))
}

/// Écrit un paquet avec les éléments choisis, dans un fichier choisi par
/// l'utilisateur (nom proposé : `<nom du paquet>.ganixpkg`). Retourne le
/// chemin écrit, ou `None` si l'utilisateur a annulé.
#[tauri::command]
pub async fn export_package(
    app: tauri::AppHandle,
    draft: PackageDraft,
    dialog_title: String,
) -> AppResult<Option<String>> {
    // Contrôlé avant d'ouvrir la fenêtre : un paquet vide ou invalide
    // n'arrive jamais jusqu'au choix de l'emplacement.
    let package = draft.into_file().cleaned();
    if package.content.is_empty() {
        return Err(
            AppError::validation("Choisissez au moins un élément à mettre dans le paquet.").with_key("ganixpkg.empty")
        );
    }
    ganix_service::validate_package(&package)?;

    let Some(mut target) = dialogs::save_file(
        app.dialog()
            .file()
            .set_title(dialogs::title(&dialog_title))
            .set_file_name(ganix_service::suggested_package_file_name(&package.info.name))
            .add_filter(FILTER_NAME, &[PACKAGE_EXTENSION]),
    )
    .await?
    else {
        return Ok(None);
    };

    // Extension imposée (certaines fenêtres la retirent).
    if !has_package_extension(&target) {
        let mut name = target.file_name().unwrap_or_default().to_os_string();
        name.push(".");
        name.push(PACKAGE_EXTENSION);
        target.set_file_name(name);
    }

    let written = target.clone();
    tokio::task::spawn_blocking(move || ganix_service::write_package(&package, &written))
        .await
        .map_err(AppError::internal)??;

    tracing::info!("Paquet .ganixpkg exporté");
    Ok(Some(super::exports::remember(&target)))
}

/// Fait choisir un `.ganixpkg` et le contrôle. Retourne son contenu (rien
/// n'est encore appliqué), ou `None` si l'utilisateur a annulé.
#[tauri::command]
pub async fn open_package(app: tauri::AppHandle, dialog_title: String) -> AppResult<Option<PackageFile>> {
    let Some(source) = dialogs::pick_file(
        app.dialog().file().set_title(dialogs::title(&dialog_title)).add_filter(FILTER_NAME, &[PACKAGE_EXTENSION]),
    )
    .await?
    else {
        return Ok(None);
    };

    read(source).await.map(Some)
}

async fn read(source: PathBuf) -> AppResult<PackageFile> {
    tokio::task::spawn_blocking(move || ganix_service::read_package(&source)).await.map_err(AppError::internal)?
}

// ----------------------------------------------------------------------------
// Paquet ouvert depuis Windows (double-clic)
// ----------------------------------------------------------------------------

/// `.ganixpkg` reçu du système, en attente d'être montré. Le chemin vient
/// de la ligne de commande donnée par Windows, jamais de l'interface.
#[derive(Default)]
pub struct OpenedPackage(pub Mutex<Option<PathBuf>>);

impl OpenedPackage {
    pub fn set(&self, path: PathBuf) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
    }

    fn take(&self) -> Option<PathBuf> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    fn is_pending(&self) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).is_some()
    }
}

/// Un paquet ouvert depuis Windows attend-il d'être montré ? (Il n'est pas
/// retiré : il s'affichera à l'ouverture d'un projet.)
#[tauri::command]
pub fn has_opened_package(opened: State<'_, OpenedPackage>) -> bool {
    opened.is_pending()
}

/// Premier `.ganixpkg` existant parmi les arguments d'un lancement (le
/// programme lui-même est ignoré). Un chemin relatif est lu depuis `cwd`.
pub fn package_in_args(args: impl IntoIterator<Item = String>, cwd: Option<&Path>) -> Option<PathBuf> {
    args.into_iter()
        .skip(1)
        .map(PathBuf::from)
        .map(|path| match cwd {
            Some(cwd) if path.is_relative() => cwd.join(path),
            _ => path,
        })
        .find(|path| has_package_extension(path) && path.is_file())
}

/// Paquet ouvert depuis Windows : contrôlé et retourné, ou `None` s'il n'y
/// en a pas.
#[tauri::command]
pub async fn take_opened_package(opened: State<'_, OpenedPackage>) -> AppResult<Option<PackageFile>> {
    match opened.take() {
        Some(source) => read(source).await.map(Some),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::package_in_args;

    #[test]
    fn trouve_le_paquet_parmi_les_arguments() {
        let dir = std::env::temp_dir().join(format!("ganis-pkg-args-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Modèles.GANIXPKG"), b"x").unwrap();
        std::fs::write(dir.join("Roman.ganix"), b"x").unwrap();
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();

        let found = package_in_args(args(&["ganis.exe", "Roman.ganix", "Modèles.GANIXPKG"]), Some(&dir));
        assert_eq!(found, Some(dir.join("Modèles.GANIXPKG")));
        assert_eq!(package_in_args(args(&["ganis.exe", "Roman.ganix"]), Some(&dir)), None);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
