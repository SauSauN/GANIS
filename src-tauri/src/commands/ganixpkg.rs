//! Commandes Tauri des paquets `.ganixpkg` : modèles et réglages
//! réutilisables (`services::ganix_service::package`), ou données, c'est-à-
//! dire des fiches choisies (`services::ganix_service::data_package`).
//!
//! Comme pour le `.ganix`, les fenêtres de fichier s'ouvrent côté Rust :
//! l'interface ne donne jamais de chemin. Pour des modèles, elle fournit le
//! contenu choisi à l'export, et reçoit le contenu contrôlé à l'ouverture ;
//! elle l'applique ensuite au projet par les commandes habituelles, qui
//! revalident tout. Pour des données, elle ne reçoit que la liste des fiches
//! et un jeton : [`import_sheets`] relit le fichier ouvert et importe.

use super::dialogs;
use crate::error::{AppError, AppResult};
use crate::services::ganix_service::{
    self, DataExportReport, DataImportReport, DataPackageDraft, PackageDraft, PackageFile, PackageInfo, SheetCatalog,
    SheetRef, PACKAGE_EXTENSION,
};
use crate::services::history_service as history;
use crate::services::project_storage;
use crate::state::AppState;
use crate::utils::new_id;
use serde::Serialize;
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

/// Fait choisir où enregistrer (nom proposé : `<nom du paquet>.ganixpkg`).
async fn choose_target(app: &tauri::AppHandle, dialog_title: &str, name: &str) -> AppResult<Option<PathBuf>> {
    let Some(mut target) = dialogs::save_file(
        app.dialog()
            .file()
            .set_title(dialogs::title(dialog_title))
            .set_file_name(ganix_service::suggested_package_file_name(name))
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
    Ok(Some(target))
}

/// Écrit un paquet de modèles avec les éléments choisis, dans un fichier choisi par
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

    let Some(target) = choose_target(&app, &dialog_title, &package.info.name).await? else {
        return Ok(None);
    };

    let written = target.clone();
    tokio::task::spawn_blocking(move || ganix_service::write_package(&package, &written))
        .await
        .map_err(AppError::internal)??;

    tracing::info!("Paquet .ganixpkg exporté");
    Ok(Some(super::exports::remember(&target)))
}

// ----------------------------------------------------------------------------
// Données : fiches choisies
// ----------------------------------------------------------------------------

/// Fiches du projet à mettre dans un paquet de données, et leurs liens.
#[tauri::command(rename_all = "camelCase")]
pub async fn list_package_sheets(state: State<'_, AppState>, project_id: String) -> AppResult<SheetCatalog> {
    let pool = project_storage::pool_for_request(&state, &project_id).await?;
    ganix_service::project_sheets(&pool).await
}

/// Paquet de données écrit.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedSheets {
    pub path: String,
    pub report: DataExportReport,
}

/// Écrit un paquet avec les fiches choisies, dans un fichier choisi par
/// l'utilisateur (`None` : annulé).
#[tauri::command(rename_all = "camelCase")]
pub async fn export_sheets(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    draft: DataPackageDraft,
    dialog_title: String,
) -> AppResult<Option<ExportedSheets>> {
    let pool = project_storage::pool_for_request(&state, &project_id).await?;
    let info = draft.info()?;
    if draft.sheets.is_empty() {
        return Err(
            AppError::validation("Choisissez au moins un élément à mettre dans le paquet.").with_key("ganixpkg.empty")
        );
    }

    let Some(target) = choose_target(&app, &dialog_title, &info.name).await? else {
        return Ok(None);
    };
    let report = ganix_service::write_data_package(&pool, &info, &draft.sheets, &target).await?;

    tracing::info!("Paquet de données .ganixpkg exporté");
    Ok(Some(ExportedSheets { path: super::exports::remember(&target), report }))
}

/// Paquet de données montré à l'utilisateur, en attente de son choix : jeton,
/// fichier et empreinte de son contenu. Le chemin reste côté Rust.
#[derive(Default)]
pub struct PendingData(Mutex<Option<(String, PathBuf, String)>>);

/// Ajoute au projet les fiches choisies du paquet ouvert (tout, ou rien).
#[tauri::command(rename_all = "camelCase")]
pub async fn import_sheets(
    state: State<'_, AppState>,
    pending: State<'_, PendingData>,
    project_id: String,
    token: String,
    sheets: Vec<SheetRef>,
) -> AppResult<DataImportReport> {
    let pool = project_storage::pool_for_request(&state, &project_id).await?;
    let (path, fingerprint) = pending
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .filter(|(known, ..)| *known == token)
        .map(|(_, path, fingerprint)| (path.clone(), fingerprint.clone()))
        .ok_or_else(|| {
            AppError::validation("Ce paquet n'est plus ouvert : ouvrez-le à nouveau.").with_key("ganixpkg.notOpened")
        })?;

    let report = ganix_service::import_data_package(&pool, &path, &fingerprint, &sheets).await?;
    for sheet in &report.sheets {
        history::record(&pool, "created", &sheet.kind, &sheet.id, &sheet.name, "").await;
    }
    Ok(report)
}

// ----------------------------------------------------------------------------
// Ouverture
// ----------------------------------------------------------------------------

/// Paquet ouvert et contrôlé, selon son contenu.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum OpenedFile {
    Templates { package: PackageFile },
    Data { token: String, info: PackageInfo, catalog: SheetCatalog },
}

/// Fait choisir un `.ganixpkg` et le contrôle. Retourne son contenu (rien
/// n'est encore appliqué), ou `None` si l'utilisateur a annulé.
#[tauri::command]
pub async fn open_package(
    app: tauri::AppHandle,
    pending: State<'_, PendingData>,
    dialog_title: String,
) -> AppResult<Option<OpenedFile>> {
    let Some(source) = dialogs::pick_file(
        app.dialog().file().set_title(dialogs::title(&dialog_title)).add_filter(FILTER_NAME, &[PACKAGE_EXTENSION]),
    )
    .await?
    else {
        return Ok(None);
    };

    read(source, &pending).await.map(Some)
}

async fn read(source: PathBuf, pending: &PendingData) -> AppResult<OpenedFile> {
    let path = source.clone();
    let (file, fingerprint) = tokio::task::spawn_blocking(move || -> AppResult<(OpenedFile, Option<String>)> {
        if !ganix_service::is_data_package(&path)? {
            return Ok((OpenedFile::Templates { package: ganix_service::read_package(&path)? }, None));
        }
        let package = ganix_service::read_data_package(&path)?;
        let file = OpenedFile::Data { token: new_id(), info: package.info, catalog: package.data.catalog() };
        Ok((file, Some(package.fingerprint)))
    })
    .await
    .map_err(AppError::internal)??;

    if let (OpenedFile::Data { token, .. }, Some(fingerprint)) = (&file, fingerprint) {
        *pending.0.lock().unwrap_or_else(|e| e.into_inner()) = Some((token.clone(), source, fingerprint));
    }
    Ok(file)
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
pub async fn take_opened_package(
    opened: State<'_, OpenedPackage>,
    pending: State<'_, PendingData>,
) -> AppResult<Option<OpenedFile>> {
    match opened.take() {
        Some(source) => read(source, &pending).await.map(Some),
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
