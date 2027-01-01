//! Données gardées en JSON dans une colonne : réglages, liens du glossaire,
//! fiche du film, dépouillement.
//!
//! Une donnée illisible (abîmée) n'est pas une donnée vide : l'écran le
//! signale (`damaged`) et rien ne s'écrit par-dessus. Même principe que
//! `sheet_fields.rs` pour les fiches.

use serde::de::DeserializeOwned;

use crate::error::{AppError, AppResult, ErrorCode};

/// Valeur à afficher, et vrai si elle est illisible (alors vide).
pub fn read<T: DeserializeOwned + Default>(raw: &str) -> (T, bool) {
    match serde_json::from_str(raw) {
        Ok(value) => (value, false),
        Err(_) => (T::default(), true),
    }
}

pub fn unreadable() -> AppError {
    AppError::new(ErrorCode::Database, "Ces données sont illisibles, car abîmées. Rien n'a été modifié.")
        .with_key("stored.unreadable")
}

/// Réglages illisibles d'un module (`lists`, `customTypes`).
pub fn damaged_settings(parts: &[(&'static str, bool)]) -> Vec<&'static str> {
    parts.iter().filter(|(_, damaged)| *damaged).map(|(name, _)| *name).collect()
}

/// À appeler avant de remplacer un réglage.
pub fn ensure_readable(damaged: &[&'static str], part: &'static str) -> AppResult<()> {
    if damaged.contains(&part) {
        return Err(unreadable());
    }
    Ok(())
}

/// Texte à écrire quand toute la ligne est enregistrée d'un coup : une
/// partie illisible reste telle quelle si l'écran n'y met rien ; la
/// remplacer est refusé.
pub fn keep_or_refuse(damaged: Option<String>, empty: bool, next: String) -> AppResult<String> {
    match damaged {
        None => Ok(next),
        Some(raw) if empty => Ok(raw),
        Some(_) => Err(unreadable()),
    }
}
