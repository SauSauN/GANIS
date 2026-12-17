//! Réglages du moteur de cohérence (voir la migration `048_coherence.sql`).
//!
//! Le moteur tourne dans l'interface (`src/lib/coherence/`), sur les données
//! déjà chargées : rien n'est analysé ici. Ce service garde ce que l'auteur a
//! saisi pour lui — signalements ignorés, règles désactivées, repères datés
//! (naissance, mort, depuis quand un objet est perdu…) et règles de
//! l'univers — en un document JSON enregistré d'un bloc, comme la trame. Rust vérifie
//! que c'est un objet JSON de taille raisonnable ; l'interface le met en
//! forme (`normalizeCoherenceSettings`).

use serde::Serialize;
use serde_json::Value;
use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::utils::now_utc;

/// Taille maximale du document (1 Mo de JSON).
const MAX_BYTES: usize = 1024 * 1024;

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct CoherenceSettings {
    /// Document JSON (vide : aucun réglage encore).
    pub data: String,
    pub updated_at: String,
}

/// Vérifie le document : vide, ou un objet JSON de 1 Mo au plus.
pub fn validate(data: &str) -> AppResult<()> {
    if data.len() > MAX_BYTES {
        return Err(AppError::validation("Les données de cohérence dépassent 1 Mo.").with_key("coherence.tooLarge"));
    }
    if data.trim().is_empty() {
        return Ok(());
    }
    match serde_json::from_str::<Value>(data) {
        Ok(Value::Object(_)) => Ok(()),
        _ => {
            Err(AppError::validation("Les réglages de cohérence reçus sont illisibles.").with_key("coherence.invalid"))
        }
    }
}

pub async fn get(pool: &SqlitePool) -> AppResult<CoherenceSettings> {
    let row =
        sqlx::query_as::<_, CoherenceSettings>("SELECT data, updated_at FROM coherence_settings WHERE id = 'default'")
            .fetch_optional(pool)
            .await?;
    Ok(row.unwrap_or_else(|| CoherenceSettings { data: String::new(), updated_at: now_utc() }))
}

/// Enregistre le document entier ; renvoie l'heure d'enregistrement.
pub async fn save(pool: &SqlitePool, data: &str) -> AppResult<String> {
    validate(data)?;
    let now = now_utc();
    sqlx::query(
        "INSERT INTO coherence_settings (id, data, updated_at) VALUES ('default', ?1, ?2) \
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

        save(&pool, r#"{"dismissed":["a"]}"#).await.unwrap();
        save(&pool, r#"{"dismissed":["b"]}"#).await.unwrap();
        assert_eq!(get(&pool).await.unwrap().data, r#"{"dismissed":["b"]}"#);

        save(&pool, "").await.unwrap();
        assert_eq!(get(&pool).await.unwrap().data, "");
    }
}
