//! Fichiers enregistrés par GANIS pendant la séance (export du manuscrit,
//! d'un projet `.ganix`, d'un document, d'une image…), pour que la
//! notification « Exporté » puisse ouvrir le dossier qui les contient.
//!
//! Seuls les fichiers écrits par ces commandes peuvent être montrés :
//! l'interface ne peut pas faire ouvrir un emplacement quelconque.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::error::{AppError, AppResult};

/// Fichiers écrits pendant la séance (les plus récents à la fin).
static WRITTEN: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// Au-delà, les plus anciens sont oubliés.
const MAX_REMEMBERED: usize = 200;

/// Retient un fichier qui vient d'être écrit ; renvoie son chemin complet
/// (ce que reçoit l'interface).
pub fn remember(path: &Path) -> String {
    if let Ok(mut written) = WRITTEN.lock() {
        written.retain(|known| known != path);
        written.push(path.to_path_buf());
        let excess = written.len().saturating_sub(MAX_REMEMBERED);
        written.drain(..excess);
    }
    path.to_string_lossy().into_owned()
}

fn is_remembered(path: &Path) -> bool {
    WRITTEN.lock().map(|written| written.iter().any(|known| known == path)).unwrap_or(false)
}

/// Ouvre l'explorateur de fichiers sur le dossier d'un fichier exporté,
/// avec ce fichier sélectionné.
#[tauri::command]
pub fn reveal_exported_file(path: String) -> AppResult<()> {
    let path = PathBuf::from(path);
    if !is_remembered(&path) {
        return Err(
            AppError::validation("Ce fichier n'a pas été exporté pendant cette séance.").with_key("exports.unknown")
        );
    }
    if !path.exists() {
        return Err(AppError::not_found("Le fichier n'existe plus à cet emplacement.").with_key("exports.missing"));
    }
    tauri_plugin_opener::reveal_item_in_dir(&path)
        .map_err(|e| AppError::io(e.to_string()).with_key("exports.revealFailed").with_detail(e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuse_un_fichier_inconnu() {
        let unknown = std::env::temp_dir().join("ganis-jamais-exporte.txt");
        assert!(reveal_exported_file(unknown.to_string_lossy().into_owned()).is_err());
    }

    #[test]
    fn retient_les_fichiers_ecrits() {
        let path = std::env::temp_dir().join("ganis-exporte-test.txt");
        assert_eq!(remember(&path), path.to_string_lossy());
        assert!(is_remembered(&path));
    }
}
