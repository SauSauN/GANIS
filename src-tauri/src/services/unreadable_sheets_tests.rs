//! Fiches aux champs illisibles : rien ne doit les remplacer par des champs
//! vides, ni la fiche elle-même, ni la note qui lui est liée.

use crate::db::migrations::{run_migrations, PROJECT_MIGRATOR};
use crate::error::AppError;
use crate::models::project::ProjectType;
use crate::services::character_service::{self, CharacterInput};
use crate::services::location_service::{self, LocationInput};
use crate::services::world_service::{self, Module, WorldEntryInput};
use crate::services::{history_service, note_service, system_note_service};
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

/// JSON coupé, et JSON valable mais qui n'est pas une fiche.
const BROKEN: [&str; 2] = [r#"{"description":"Roi du phare","notes":"Ne do"#, r#"["Roi du phare"]"#];

async fn pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
    sqlx::query("PRAGMA foreign_keys = ON").execute(&pool).await.unwrap();
    run_migrations(&pool, &PROJECT_MIGRATOR).await.unwrap();
    pool
}

fn character(name: &str) -> CharacterInput {
    serde_json::from_value(serde_json::json!({
        "firstName": name, "lastName": "", "role": "main", "status": "alive",
        "fields": { "description": "Roi du phare" }
    }))
    .unwrap()
}

fn location(name: &str) -> LocationInput {
    serde_json::from_value(serde_json::json!({
        "name": name, "type": "city", "fields": { "description": "Ville du phare" }
    }))
    .unwrap()
}

fn entry(name: &str, kind: &str) -> WorldEntryInput {
    serde_json::from_value(serde_json::json!({ "name": name, "type": kind, "nature": "species" })).unwrap()
}

async fn damage(pool: &SqlitePool, table: &str, id: &str, raw: &str) {
    sqlx::query(&format!("UPDATE {table} SET fields = ? WHERE id = ?")).bind(raw).bind(id).execute(pool).await.unwrap();
}

async fn stored(pool: &SqlitePool, table: &str, id: &str) -> String {
    sqlx::query_scalar(&format!("SELECT fields FROM {table} WHERE id = ?")).bind(id).fetch_one(pool).await.unwrap()
}

fn assert_refused<T>(result: Result<T, AppError>, what: &str) {
    let error = result.err().unwrap_or_else(|| panic!("{what} : écriture acceptée par-dessus une fiche illisible"));
    assert_eq!(error.key, Some("sheet.unreadable"), "{what}");
}

#[tokio::test]
async fn a_character_with_unreadable_fields_is_never_overwritten() {
    let pool = pool().await;
    let id = character_service::create_character(&pool, &character("Lina")).await.unwrap().id;
    for raw in BROKEN {
        damage(&pool, "characters", &id, raw).await;
        let result = character_service::update_character(&pool, &id, &character("Lina")).await;
        assert_eq!(stored(&pool, "characters", &id).await, raw);
        assert_refused(result, "personnage");
    }
}

#[tokio::test]
async fn a_place_with_unreadable_fields_is_never_overwritten() {
    let pool = pool().await;
    let id = location_service::create_location(&pool, &location("Brume")).await.unwrap().id;
    for raw in BROKEN {
        damage(&pool, "locations", &id, raw).await;
        let result = location_service::update_location(&pool, &id, &location("Brume")).await;
        assert_eq!(stored(&pool, "locations", &id).await, raw);
        assert_refused(result, "lieu");
    }
}

#[tokio::test]
async fn a_world_sheet_with_unreadable_fields_is_never_overwritten() {
    let pool = pool().await;
    for (module, kind) in [(Module::Item, "sword"), (Module::Species, "mammal")] {
        let id = world_service::create_entry(&pool, module, &entry("Croc", kind)).await.unwrap().id;
        for raw in BROKEN {
            damage(&pool, module.table(), &id, raw).await;
            let result = world_service::update_entry(&pool, module, &id, &entry("Croc", kind)).await;
            assert_eq!(stored(&pool, module.table(), &id).await, raw);
            assert_refused(result, module.table());
        }
    }
}

/// La note liée garde la dernière bonne copie du texte : ni l'ouverture des
/// notes, ni l'épingle, ni une modification ne la vident.
#[tokio::test]
async fn the_linked_note_keeps_its_text_when_the_sheet_is_unreadable() {
    let pool = pool().await;
    let id = character_service::create_character(&pool, &character("Lina")).await.unwrap().id;
    system_note_service::set_enabled(&pool, ProjectType::Novel, true, "fr").await.unwrap();
    system_note_service::sync(&pool, ProjectType::Novel, Some("fr")).await.unwrap();
    let note: String = sqlx::query_scalar("SELECT note_id FROM system_notes WHERE entity_id = ?")
        .bind(&id)
        .fetch_one(&pool)
        .await
        .unwrap();
    let before = note_service::get_note(&pool, &note).await.unwrap().content;
    assert!(before.contains("Roi du phare"));
    damage(&pool, "characters", &id, BROKEN[0]).await;

    system_note_service::sync(&pool, ProjectType::Novel, Some("fr")).await.unwrap();
    assert_eq!(note_service::get_note(&pool, &note).await.unwrap().content, before, "ouverture des notes");

    let pinned = system_note_service::update_note(&pool, &note, None, Some(true)).await.unwrap();
    assert!(pinned.pinned);
    assert_eq!(pinned.content, before, "épingle");

    let edited = before.replace("Roi du phare", "Reine");
    let result = system_note_service::update_note(&pool, &note, Some(&edited), None).await;
    assert_eq!(stored(&pool, "characters", &id).await, BROKEN[0]);
    assert_refused(result, "note liée");
    assert_eq!(note_service::get_note(&pool, &note).await.unwrap().content, before, "modification refusée");
}

/// Une fiche illisible n'empêche pas de supprimer les autres.
#[tokio::test]
async fn an_unreadable_sheet_does_not_block_other_deletions() {
    let pool = pool().await;
    let lina = character_service::create_character(&pool, &character("Lina")).await.unwrap().id;
    let other = character_service::create_character(&pool, &character("Aldric")).await.unwrap().id;
    let brume = location_service::create_location(&pool, &location("Brume")).await.unwrap().id;
    let harbor = location_service::create_location(&pool, &location("Port")).await.unwrap().id;
    damage(&pool, "characters", &lina, BROKEN[0]).await;
    damage(&pool, "locations", &brume, BROKEN[0]).await;

    location_service::delete_location(&pool, &harbor).await.expect("supprimer un lieu");
    character_service::delete_character(&pool, &other).await.expect("supprimer un personnage");
    assert_eq!(stored(&pool, "characters", &lina).await, BROKEN[0]);
    assert_eq!(stored(&pool, "locations", &brume).await, BROKEN[0]);
}

/// Réparer : une ancienne version de la fiche se remet, puis tout s'écrit
/// de nouveau.
#[tokio::test]
async fn an_older_version_repairs_an_unreadable_sheet() {
    let pool = pool().await;
    let id = character_service::create_character(&pool, &character("Lina")).await.unwrap().id;
    let version = history_service::create_named_version(&pool, "character", &id, "Bonne").await.unwrap().id;
    let mut changed = character("Lina");
    changed.fields.insert("description".into(), "Reine du phare".into());
    damage(&pool, "characters", &id, BROKEN[0]).await;

    history_service::restore_version(&pool, &version).await.unwrap();

    let repaired = character_service::get_character(&pool, &id).await.unwrap();
    assert_eq!(repaired.fields["description"], "Roi du phare");
    character_service::update_character(&pool, &id, &changed).await.unwrap();
}
