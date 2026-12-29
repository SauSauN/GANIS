//! Champs d'une fiche (personnage, lieu, élément du monde), gardés en JSON
//! dans la colonne `fields`.
//!
//! Des champs illisibles (données abîmées) ne sont pas des champs vides :
//! la fiche s'affiche, signalée par `damaged`, et rien ne s'écrit par-dessus.
//! Une version de l'historique ou une copie de sécurité la répare.

use std::collections::BTreeMap;

use sqlx::SqlitePool;

use crate::error::{AppError, AppResult, ErrorCode};

/// Champs à afficher, et vrai s'ils sont illisibles (alors vides).
pub fn read(raw: &str) -> (BTreeMap<String, String>, bool) {
    match serde_json::from_str(raw) {
        Ok(fields) => (fields, false),
        Err(_) => (BTreeMap::new(), true),
    }
}

pub fn unreadable() -> AppError {
    AppError::new(ErrorCode::Database, "Cette fiche est illisible : ses données sont abîmées. Rien n'a été modifié.")
        .with_key("sheet.unreadable")
}

/// À appeler avant de remplacer les champs d'une fiche. Une fiche absente
/// passe : l'appelant répond qu'elle est introuvable.
pub async fn ensure_readable(pool: &SqlitePool, table: &'static str, id: &str) -> AppResult<()> {
    let raw: Option<String> =
        sqlx::query_scalar(&format!("SELECT fields FROM {table} WHERE id = ?")).bind(id).fetch_optional(pool).await?;
    match raw {
        Some(raw) if read(&raw).1 => Err(unreadable()),
        _ => Ok(()),
    }
}
