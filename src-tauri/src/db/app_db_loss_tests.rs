//! `app.db` disparue ou abîmée : GANIS s'arrête sur une alerte et ne crée
//! rien. Chaque test travaille dans un dossier temporaire.

use super::app_db::*;
use crate::security::device_key;
use std::path::PathBuf;

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Données avec un compte et la base d'un projet, GANIS refermé.
async fn data() -> Dir {
    let dir = Dir(std::env::temp_dir().join(format!("ganis-app-loss-{}", uuid::Uuid::new_v4())));
    let pool = init_app_db(&dir.0).await.unwrap();
    sqlx::query(
        "INSERT INTO users (id, username, password_hash, password_salt, role, created_at, updated_at) \
         VALUES ('u1', 'alice', '', '', 'user', 'now', 'now')",
    )
    .execute(&pool)
    .await
    .unwrap();
    crate::db::project_db::close_db(&pool).await;
    let project = dir.0.join("projets").join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&project).unwrap();
    std::fs::write(project.join("project.db"), b"base du projet").unwrap();
    dir
}

#[tokio::test]
async fn a_missing_app_db_is_not_silently_replaced() {
    let dir = data().await;
    std::fs::remove_file(app_db_path(&dir.0)).unwrap();
    assert!(!matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Ready(_)));
    assert!(!app_db_path(&dir.0).exists());
}

#[tokio::test]
async fn an_emptied_app_db_is_not_silently_replaced() {
    let dir = data().await;
    std::fs::write(app_db_path(&dir.0), b"").unwrap();
    assert!(!matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Ready(_)));
}

#[tokio::test]
async fn losing_app_db_and_its_key_never_creates_a_new_key() {
    let dir = data().await;
    std::fs::remove_file(app_db_path(&dir.0)).unwrap();
    std::fs::remove_file(device_key::key_path(&dir.0)).unwrap();
    assert!(!matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Ready(_)));
    assert!(!device_key::key_path(&dir.0).exists());
}

// ----------------------------------------------------------------------------
// Copies et restauration
// ----------------------------------------------------------------------------

use crate::security::crypto::SecretKey;
use crate::security::device_key::DeviceKeyIssue;
use crate::services::app_backup_service as copies;
use sqlx::SqlitePool;

async fn ready(dir: &Dir) -> SqlitePool {
    match open_app_db(&dir.0).await.unwrap() {
        AppDbOpen::Ready(pool) => pool,
        _ => panic!("base non ouverte"),
    }
}

async fn exec(pool: &SqlitePool, sql: &str) {
    sqlx::query(sql).execute(pool).await.unwrap();
}

async fn close(pool: SqlitePool) {
    crate::db::project_db::close_db(&pool).await;
}

/// Données dont `app.db` a une copie.
async fn data_with_copy() -> Dir {
    let dir = data().await;
    let pool = ready(&dir).await;
    assert!(copies::backup_if_needed(&pool, &dir.0).await.unwrap());
    close(pool).await;
    dir
}

async fn usernames(dir: &Dir) -> Vec<String> {
    let pool = ready(dir).await;
    let names = sqlx::query_scalar("SELECT username FROM users ORDER BY id").fetch_all(&pool).await.unwrap();
    close(pool).await;
    names
}

/// Fichiers `app.db.illisible-…` (sans les journaux).
fn set_aside(dir: &Dir) -> Vec<PathBuf> {
    std::fs::read_dir(&dir.0)
        .unwrap()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            name.starts_with("app.db.illisible-") && name.ends_with('Z')
        })
        .collect()
}

#[tokio::test]
async fn a_missing_app_db_is_restored_from_its_copy() {
    let dir = data_with_copy().await;
    std::fs::remove_file(app_db_path(&dir.0)).unwrap();
    assert!(matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Lost(AppDbLoss::Missing)));

    copies::restore(&dir.0, &copies::list(&dir.0)[0].file_name).await.unwrap();
    assert_eq!(usernames(&dir).await, ["alice"]);
}

#[tokio::test]
async fn a_damaged_app_db_is_reported_as_damaged_and_kept_aside() {
    // Début abîmé (accusait la clé), puis milieu abîmé.
    for from in [0usize, 4096] {
        let dir = data_with_copy().await;
        let mut bytes = std::fs::read(app_db_path(&dir.0)).unwrap();
        bytes[from..from + 4096 * 4].fill(0xa5);
        std::fs::write(app_db_path(&dir.0), &bytes).unwrap();
        assert!(matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Lost(AppDbLoss::Damaged)));

        copies::restore(&dir.0, &copies::list(&dir.0)[0].file_name).await.unwrap();
        assert_eq!(usernames(&dir).await, ["alice"]);
        assert_eq!(set_aside(&dir).len(), 1);
        assert_eq!(std::fs::read(&set_aside(&dir)[0]).unwrap(), bytes);
    }
}

#[tokio::test]
async fn a_damaged_copy_is_refused_without_touching_anything() {
    let dir = data_with_copy().await;
    let name = copies::list(&dir.0)[0].file_name.clone();
    std::fs::write(dir.0.join("copies-de-securite/application").join(&name), vec![7u8; 8192]).unwrap();
    assert!(copies::restore(&dir.0, &name).await.is_err());
    assert!(copies::restore(&dir.0, "../../app.db").await.is_err());
    assert_eq!(usernames(&dir).await, ["alice"]);
    assert!(set_aside(&dir).is_empty());
}

#[tokio::test]
async fn the_rescue_key_is_accepted_when_only_the_copies_remain() {
    let dir = data_with_copy().await;
    let key = device_key::load(&dir.0).unwrap().unwrap();
    std::fs::remove_file(app_db_path(&dir.0)).unwrap();
    std::fs::remove_file(device_key::key_path(&dir.0)).unwrap();
    assert!(matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Locked(DeviceKeyIssue::Missing)));

    assert!(!key_opens_app_db(&dir.0, &SecretKey::generate()).await);
    assert!(key_opens_app_db(&dir.0, &key).await);
    device_key::save(&dir.0, &key).unwrap();
    assert!(matches!(open_app_db(&dir.0).await.unwrap(), AppDbOpen::Lost(AppDbLoss::Missing)));
}

#[tokio::test]
async fn starting_over_erases_nothing() {
    let dir = data_with_copy().await;
    std::fs::write(app_db_path(&dir.0), vec![7u8; 8192]).unwrap();
    copies::start_over(&dir.0).await.unwrap();

    assert!(usernames(&dir).await.is_empty());
    assert_eq!(set_aside(&dir).len(), 1);
    assert!(copies::has_projects(&dir.0));
    let old = std::fs::read_dir(dir.0.join("copies-de-securite"))
        .unwrap()
        .flatten()
        .find(|entry| entry.file_name().to_string_lossy().starts_with("application-ancienne-"))
        .unwrap();
    assert_eq!(std::fs::read_dir(old.path()).unwrap().count(), 1);
}

#[tokio::test]
async fn a_new_account_or_key_is_copied_at_once_and_other_changes_wait() {
    let dir = data_with_copy().await;
    let pool = ready(&dir).await;
    // Sans changement de clé : pas de copie à chaque minute.
    exec(&pool, "UPDATE users SET updated_at = 'plus tard'").await;
    assert!(!copies::backup_if_needed(&pool, &dir.0).await.unwrap());

    exec(&pool, &project("p1", "public", "cle-1")).await;
    assert!(copies::backup_if_needed(&pool, &dir.0).await.unwrap());
    assert!(!copies::backup_if_needed(&pool, &dir.0).await.unwrap());
    assert_eq!(copies::list(&dir.0).len(), 2);

    for i in 0..copies::KEEP + 2 {
        exec(&pool, &project(&format!("n{i}"), "public", "cle")).await;
        assert!(copies::backup_if_needed(&pool, &dir.0).await.unwrap());
    }
    assert_eq!(copies::list(&dir.0).len(), copies::KEEP);
    close(pool).await;
}

fn project(id: &str, visibility: &str, key: &str) -> String {
    let (owner, wrapped, public) = if visibility == "public" {
        ("NULL".to_owned(), "NULL".to_owned(), format!("'{key}'"))
    } else {
        ("'u1'".to_owned(), format!("'{key}'"), "NULL".to_owned())
    };
    format!(
        "INSERT OR REPLACE INTO projects (id, owner_id, name, project_type, visibility, wrapped_key, public_key, created_at, updated_at) \
         VALUES ('{id}', {owner}, 'P', 'novel', '{visibility}', {wrapped}, {public}, 'now', 'now')"
    )
}

#[tokio::test]
async fn copies_holding_a_revoked_key_are_erased() {
    let dir = data_with_copy().await;
    let pool = ready(&dir).await;
    exec(&pool, &project("p1", "public", "ancienne-cle")).await;
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    assert_eq!(copies::list(&dir.0).len(), 2);

    // Projet rendu privé : seule la copie d'avant sa création reste.
    exec(&pool, &project("p1", "private", "neuve")).await;
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    assert_eq!(copies::list(&dir.0).len(), 2);

    // Projet supprimé : les copies restent.
    exec(&pool, "DELETE FROM projects").await;
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    assert_eq!(copies::list(&dir.0).len(), 3);
    close(pool).await;
}

#[tokio::test]
async fn an_old_password_no_longer_opens_any_copy() {
    use crate::services::auth_service;
    let dir = Dir(std::env::temp_dir().join(format!("ganis-app-loss-{}", uuid::Uuid::new_v4())));
    let pool = init_app_db(&dir.0).await.unwrap();
    let state = crate::state::AppState::new(pool.clone(), dir.0.clone());
    auth_service::setup_first_account(&pool, "alice", "plume-violette-1", None).await.unwrap();
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    let before = copies::list(&dir.0)[0].file_name.clone();

    // Une simple connexion ne fait rien effacer.
    auth_service::login_user(&state, "alice", "plume-violette-1").await.unwrap();
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    assert!(copies::list(&dir.0).iter().any(|copy| copy.file_name == before));

    auth_service::change_password(&state, "plume-violette-1", "encre-grise-5678").await.unwrap();
    copies::backup_if_needed(&pool, &dir.0).await.unwrap();
    let after = copies::list(&dir.0);
    assert_eq!(after.len(), 1);
    assert_ne!(after[0].file_name, before);
}
