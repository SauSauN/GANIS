//! Gestion des bases de données de projet.
//!
//! Chaque projet dispose de son propre fichier SQLite (`project.db`)
//! dans un répertoire dédié, garantissant l'isolation des données.
//!
//! Les bases sont chiffrées avec SQLCipher, chacune avec la clé de son
//! projet : sans cette clé, le fichier est illisible, y compris par un
//! outil externe.

use crate::db::migrations::{run_migrations, PROJECT_MIGRATOR};
use crate::error::{AppError, AppResult};
use crate::security::crypto::SecretKey;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;
use std::path::Path;

/// Nom du fichier de base de données d'un projet.
pub const DB_FILE: &str = "project.db";

/// Ouvre (ou crée) une base SQLite et lui applique les migrations.
///
/// - `Some(clé)` : base chiffrée avec cette clé (SQLCipher) ;
/// - `None` : base en clair. Ne sert qu'à lire une base d'avant le
///   chiffrement, pour la chiffrer.
///
/// Une mauvaise clé fait échouer l'ouverture (« file is not a database »).
pub async fn open_db(db_path: &Path, key: Option<&SecretKey>) -> AppResult<SqlitePool> {
    // Chemin passé tel quel (et non sous forme d'URL « sqlite://… ») : une
    // URL échoue dès que le chemin contient « % » ou « ? ».
    let mut options = SqliteConnectOptions::new().filename(db_path);

    // La clé doit être la toute première instruction envoyée à SQLCipher :
    // sqlx garantit que le pragma `key` passe avant tous les autres.
    if let Some(key) = key {
        options = options.pragma("key", key.sqlcipher_pragma().to_string());
    }

    let options = options
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal)
        // Données supprimées mises à zéro dans le fichier.
        .pragma("secure_delete", "ON");

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await
        .map_err(|e| AppError::database(e).with_detail("Impossible de se connecter à la base du projet"))?;

    // Base existante en retard sur les migrations : copie de sécurité
    // vérifiée d'abord. Sans elle, la migration n'est pas tentée (une
    // migration ratée ne doit jamais laisser un projet sans retour).
    if let Some(key) = key {
        if let Err(error) = crate::services::backup_service::backup_before_migration(&pool, db_path, key).await {
            close_db(&pool).await;
            return Err(error);
        }
    }

    if let Err(error) = run_migrations(&pool, &PROJECT_MIGRATOR).await {
        close_db(&pool).await;
        return Err(error);
    }

    Ok(pool)
}

/// Ferme toutes les connexions à une base de projet.
///
/// `SqlitePool::close` (sqlx 0.8) peut rendre la main alors qu'une connexion,
/// en train d'être rendue, reste ouverte : le fichier ne peut alors être ni
/// remplacé ni supprimé. Un nouvel appel la ferme.
pub async fn close_db(pool: &SqlitePool) {
    /// Au plus 5 secondes, pour ne jamais bloquer GANIS.
    const ATTEMPTS: u32 = 500;

    pool.close().await;
    for _ in 0..ATTEMPTS {
        if pool.size() == 0 {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        pool.close().await;
    }
    tracing::warn!("Connexion à la base d'un projet restée ouverte");
}

/// Vrai si le fichier existe et s'ouvre avec cette clé (lecture seule,
/// rien n'est créé ni modifié).
pub async fn opens_with_key(db_path: &Path, key: &SecretKey) -> bool {
    use sqlx::{ConnectOptions, Connection};

    if !db_path.is_file() {
        return false;
    }

    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .pragma("key", key.sqlcipher_pragma().to_string())
        .create_if_missing(false)
        .read_only(true);

    let Ok(mut conn) = options.connect().await else {
        return false;
    };

    let readable =
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sqlite_master").fetch_one(&mut conn).await.is_ok();

    let _ = conn.close().await;
    readable
}

/// Contrôle le contenu d'une base : `Some(détail)` si elle est abîmée ou a
/// disparu, `None` si elle est saine.
///
/// Ni migration ni création : une base saine que cette version de GANIS ne
/// sait pas ouvrir reste « saine ». Un empêchement qui ne dit rien du
/// contenu (fichier occupé, disque plein, accès refusé) est une erreur.
pub async fn damage_of(db_path: &Path, key: &SecretKey) -> AppResult<Option<String>> {
    use sqlx::{ConnectOptions, Connection};

    // Absente, ou vidée : SQLite prendrait un fichier vide pour une base neuve.
    if !has_content(db_path) {
        return Ok(Some("Fichier absent ou vide".to_owned()));
    }

    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .pragma("key", key.sqlcipher_pragma().to_string())
        .create_if_missing(false);

    let checked = async {
        let mut conn = options.connect().await?;
        let checked = async {
            let integrity: String = sqlx::query_scalar("PRAGMA integrity_check").fetch_one(&mut conn).await?;
            // Une base de projet garde toujours l'historique de ses migrations.
            let migrations: i64 =
                sqlx::query_scalar("SELECT count(*) FROM _sqlx_migrations").fetch_one(&mut conn).await?;
            Ok::<_, sqlx::Error>((integrity, migrations))
        }
        .await;
        let _ = conn.close().await;
        checked
    }
    .await;

    match checked {
        Ok((integrity, migrations)) if integrity == "ok" && migrations > 0 => Ok(None),
        Ok((integrity, migrations)) => Ok(Some(format!("Intégrité : {integrity} ; migrations : {migrations}"))),
        Err(e) if is_about_access(&e) => Err(AppError::database(&e).with_detail(format!("Contrôle de la base : {e}"))),
        Err(e) => Ok(Some(e.to_string())),
    }
}

/// Vrai si le fichier existe et n'est pas vide.
pub fn has_content(db_path: &Path) -> bool {
    std::fs::metadata(db_path).is_ok_and(|meta| meta.is_file() && meta.len() > 0)
}

/// Vrai si l'erreur vient de l'accès au fichier, et non de son contenu.
fn is_about_access(error: &sqlx::Error) -> bool {
    /// Codes SQLite : PERM, BUSY, LOCKED, READONLY, FULL, CANTOPEN, AUTH.
    const ACCESS_CODES: [i64; 7] = [3, 5, 6, 8, 13, 14, 23];

    let Some(database) = error.as_database_error() else {
        return true;
    };

    // Code étendu : le code principal est dans l'octet de poids faible.
    database.code().and_then(|code| code.parse::<i64>().ok()).is_some_and(|code| ACCESS_CODES.contains(&(code & 0xff)))
}

/// Initialise ou ouvre la base chiffrée d'un projet.
///
/// Le fichier `project.db` est créé dans `project_dir` s'il n'existe pas.
/// Les migrations sont exécutées automatiquement.
pub async fn init_project_db(project_dir: &Path, key: &SecretKey) -> AppResult<SqlitePool> {
    std::fs::create_dir_all(project_dir)
        .map_err(|e| AppError::io(e).with_detail("Impossible de créer le répertoire du projet"))?;

    let db_path = project_dir.join(DB_FILE);
    let pool = open_db(&db_path, Some(key)).await?;

    tracing::info!("Base de données du projet ouverte");
    Ok(pool)
}

/// Copie une base ouverte vers un nouveau fichier chiffré avec `key`.
///
/// Utilise `sqlcipher_export`, sur une seule connexion : la base cible est
/// attachée avec sa clé, toutes les tables (y compris l'historique des
/// migrations) y sont recopiées, puis elle est détachée. Les écritures
/// encore dans le journal WAL de la source sont incluses.
///
/// Sert à chiffrer une ancienne base en clair, et à dupliquer un projet
/// avec une nouvelle clé.
pub async fn export_encrypted(source: &SqlitePool, target: &Path, key: &SecretKey) -> AppResult<()> {
    if target.exists() {
        return Err(AppError::internal("Le fichier de destination existe déjà"));
    }

    let mut conn = source.acquire().await?;

    // SQLite relit la structure de la base quand une requête la découvre
    // changée (migrations, autre connexion). `sqlcipher_export` ne le fait
    // pas et échoue (« database schema has changed ») : le faire avant.
    sqlx::query("SELECT count(*) FROM main.sqlite_master")
        .execute(&mut *conn)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Lecture de la base à copier : {e}")))?;

    sqlx::query("ATTACH DATABASE ? AS ganis_export KEY ?")
        .bind(target.to_string_lossy().to_string())
        .bind(key.sqlcipher_raw_key().to_string())
        .execute(&mut *conn)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Préparation de la copie chiffrée : {e}")))?;

    let exported = sqlx::query("SELECT sqlcipher_export('ganis_export')").execute(&mut *conn).await;

    // Détachement dans tous les cas, pour rendre la connexion propre.
    let detached = sqlx::query("DETACH DATABASE ganis_export").execute(&mut *conn).await;

    if let Err(e) = exported {
        let _ = std::fs::remove_file(target);
        return Err(AppError::database(&e).with_detail(format!("Copie chiffrée impossible : {e}")));
    }

    detached.map_err(|e| AppError::database(&e).with_detail(format!("Fin de la copie chiffrée : {e}")))?;

    Ok(())
}

/// Indique si un fichier est une base SQLite en clair (en-tête lisible).
///
/// Une base SQLCipher commence par des octets aléatoires ; une base en
/// clair par « SQLite format 3 ».
pub fn is_plaintext_sqlite(path: &Path) -> bool {
    use std::io::Read;

    let mut header = [0u8; 16];

    std::fs::File::open(path)
        .and_then(|mut file| file.read_exact(&mut header))
        .map(|()| &header == b"SQLite format 3\0")
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("ganis-test-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn encrypted_db_is_unreadable_without_key() {
        let dir = temp_dir("enc");
        let key = SecretKey::generate();

        let pool = init_project_db(&dir, &key).await.unwrap();
        sqlx::query("UPDATE synopsis SET content = 'Un secret bien gardé' WHERE id = 'default'")
            .execute(&pool)
            .await
            .unwrap();
        pool.close().await;

        let db_path = dir.join(DB_FILE);
        assert!(!is_plaintext_sqlite(&db_path));

        let bytes = std::fs::read(&db_path).unwrap();
        let needle = b"secret bien";
        assert!(!bytes.windows(needle.len()).any(|w| w == needle));

        // Sans clé, puis avec une autre clé : refus.
        assert!(open_db(&db_path, None).await.is_err());
        assert!(open_db(&db_path, Some(&SecretKey::generate())).await.is_err());

        // Avec la bonne clé : lisible.
        let pool = init_project_db(&dir, &key).await.unwrap();
        let content: String =
            sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap();
        assert_eq!(content, "Un secret bien gardé");
        pool.close().await;

        crate::utils::remove_dir_eventually(dir).await;
    }

    #[tokio::test]
    async fn unusual_characters_in_the_path_are_accepted() {
        // « % » cassait l'ancienne ouverture par URL (« sqlite://… »).
        let dir = temp_dir("chemin").join("Élodie 100% #1");
        let key = SecretKey::generate();

        let pool = init_project_db(&dir, &key).await.unwrap();
        pool.close().await;

        assert!(dir.join(DB_FILE).exists());
        let pool = init_project_db(&dir, &key).await.unwrap();
        pool.close().await;

        crate::utils::remove_dir_eventually(dir.parent().unwrap()).await;
    }

    #[tokio::test]
    async fn plaintext_db_can_be_exported_encrypted() {
        let dir = temp_dir("export");
        let plain_path = dir.join("plain.db");

        let plain = open_db(&plain_path, None).await.unwrap();
        sqlx::query("UPDATE synopsis SET content = 'Avant' WHERE id = 'default'").execute(&plain).await.unwrap();
        assert!(is_plaintext_sqlite(&plain_path));

        let key = SecretKey::generate();
        let target = dir.join(DB_FILE);
        export_encrypted(&plain, &target, &key).await.unwrap();
        plain.close().await;

        assert!(!is_plaintext_sqlite(&target));

        let pool = init_project_db(&dir, &key).await.unwrap();
        let content: String =
            sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap();
        assert_eq!(content, "Avant");
        pool.close().await;

        crate::utils::remove_dir_eventually(dir).await;
    }

    #[tokio::test]
    async fn encrypted_db_can_be_copied_with_a_new_key() {
        let dir = temp_dir("copy");
        let source_dir = dir.join("a");
        let target_dir = dir.join("b");
        std::fs::create_dir_all(&target_dir).unwrap();

        let key_a = SecretKey::generate();
        let key_b = SecretKey::generate();

        let source = init_project_db(&source_dir, &key_a).await.unwrap();
        sqlx::query("UPDATE synopsis SET content = 'Copie' WHERE id = 'default'").execute(&source).await.unwrap();

        export_encrypted(&source, &target_dir.join(DB_FILE), &key_b).await.unwrap();
        source.close().await;

        assert!(open_db(&target_dir.join(DB_FILE), Some(&key_a)).await.is_err());

        let copy = init_project_db(&target_dir, &key_b).await.unwrap();
        let content: String =
            sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&copy).await.unwrap();
        assert_eq!(content, "Copie");
        copy.close().await;

        crate::utils::remove_dir_eventually(dir).await;
    }

    /// Copie `pool` et relit la copie : elle doit contenir `content`.
    async fn copies(pool: &SqlitePool, dir: &Path, content: &str) {
        let key = SecretKey::generate();
        let target = dir.join(format!("{}.db", uuid::Uuid::new_v4()));
        export_encrypted(pool, &target, &key).await.unwrap();

        let copy = open_db(&target, Some(&key)).await.unwrap();
        let copied: String =
            sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&copy).await.unwrap();
        copy.close().await;
        assert_eq!(copied, content);
    }

    #[tokio::test]
    async fn a_brand_new_project_can_be_copied_at_once() {
        let dir = temp_dir("neuf");
        let pool = init_project_db(&dir, &SecretKey::generate()).await.unwrap();

        copies(&pool, &dir, "").await;

        pool.close().await;
        crate::utils::remove_dir_eventually(dir).await;
    }

    #[tokio::test]
    async fn a_connection_behind_on_the_schema_still_copies() {
        let dir = temp_dir("retard");
        let pool = init_project_db(&dir, &SecretKey::generate()).await.unwrap();
        let mut ahead = pool.acquire().await.unwrap();
        let mut behind = pool.acquire().await.unwrap();
        for conn in [&mut ahead, &mut behind] {
            sqlx::query("SELECT count(*) FROM notes").fetch_one(&mut **conn).await.unwrap();
        }
        sqlx::query("CREATE TABLE nouvelle (id TEXT)").execute(&mut *ahead).await.unwrap();
        sqlx::query("UPDATE synopsis SET content = 'Le phare'").execute(&mut *ahead).await.unwrap();
        // `ahead` reste prise : la copie passe par la connexion en retard.
        drop(behind);

        copies(&pool, &dir, "Le phare").await;

        drop(ahead);
        pool.close().await;
        crate::utils::remove_dir_eventually(dir).await;
    }
}
