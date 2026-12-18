//! Réglages de publication du projet (voir la migration `049_publishing.sql`).
//!
//! Les exports (Word, PDF, EPUB…) sont fabriqués dans l'interface, sur
//! l'ordinateur : rien n'est envoyé ni analysé ici. Ce service garde la mise
//! en page choisie par l'auteur, en un document JSON enregistré d'un bloc.
//! Rust vérifie que c'est un objet JSON de taille raisonnable ; l'interface
//! le met en forme (`normalizePublishingSettings`).

use serde::Serialize;
use serde_json::Value;
use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::utils::now_utc;

/// Taille maximale du document (256 Ko de JSON).
const MAX_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PublishingSettings {
    /// Document JSON (vide : réglages par défaut).
    pub data: String,
    pub updated_at: String,
}

/// Vérifie le document : vide, ou un objet JSON de 256 Ko au plus.
pub fn validate(data: &str) -> AppResult<()> {
    if data.len() > MAX_BYTES {
        return Err(
            AppError::validation("Les réglages de publication dépassent 256 Ko.").with_key("publishing.tooLarge")
        );
    }
    if data.trim().is_empty() {
        return Ok(());
    }
    match serde_json::from_str::<Value>(data) {
        Ok(Value::Object(_)) => Ok(()),
        _ => {
            Err(AppError::validation("Les réglages de publication reçus sont illisibles.")
                .with_key("publishing.invalid"))
        }
    }
}

pub async fn get(pool: &SqlitePool) -> AppResult<PublishingSettings> {
    let row = sqlx::query_as::<_, PublishingSettings>(
        "SELECT data, updated_at FROM publishing_settings WHERE id = 'default'",
    )
    .fetch_optional(pool)
    .await?;
    Ok(row.unwrap_or_else(|| PublishingSettings { data: String::new(), updated_at: now_utc() }))
}

/// Enregistre le document entier ; renvoie l'heure d'enregistrement.
pub async fn save(pool: &SqlitePool, data: &str) -> AppResult<String> {
    validate(data)?;
    let now = now_utc();
    sqlx::query(
        "INSERT INTO publishing_settings (id, data, updated_at) VALUES ('default', ?1, ?2) \
         ON CONFLICT (id) DO UPDATE SET data = ?1, updated_at = ?2",
    )
    .bind(data)
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(now)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations::{run_migrations, PROJECT_MIGRATOR};
    use sqlx::sqlite::SqlitePoolOptions;

    async fn pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
        run_migrations(&pool, &PROJECT_MIGRATOR).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn settings_are_saved_replaced_and_checked() {
        let pool = pool().await;
        assert_eq!(get(&pool).await.unwrap().data, "");

        assert!(save(&pool, "[1]").await.is_err());
        assert!(save(&pool, "pas du json").await.is_err());
        assert!(save(&pool, &format!("{{\"x\":\"{}\"}}", "a".repeat(MAX_BYTES))).await.is_err());

        save(&pool, r#"{"export":{"font":"times"}}"#).await.unwrap();
        save(&pool, r#"{"export":{"font":"sans"}}"#).await.unwrap();
        assert_eq!(get(&pool).await.unwrap().data, r#"{"export":{"font":"sans"}}"#);

        save(&pool, "").await.unwrap();
        assert_eq!(get(&pool).await.unwrap().data, "");
    }
}
