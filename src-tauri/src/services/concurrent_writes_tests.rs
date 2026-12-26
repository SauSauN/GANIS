//! Deux enregistrements partis au même instant, sur deux connexions : chacun
//! modifie un champ différent, et aucun ne doit remettre l'ancienne valeur de
//! l'autre. Projets temporaires uniquement.

use crate::db::app_db::init_app_db;
use crate::db::project_db::init_project_db;
use crate::models::project::{ProjectStatus, ProjectType};
use crate::security::crypto::SecretKey;
use crate::services::note_service::{self, NoteUpdate};
use crate::services::novel_service::{self, EditorialUpdate};
use crate::services::{project_service, structure_service, system_note_service};
use crate::state::Viewer;
use sqlx::SqlitePool;
use std::path::PathBuf;

const ROUNDS: usize = 100;

fn temp_dir() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("ganis-test-concurrent-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

async fn project() -> (PathBuf, SqlitePool) {
    let dir = temp_dir();
    let pool = init_project_db(&dir, &SecretKey::generate()).await.unwrap();
    (dir, pool)
}

async fn finish(dir: PathBuf, pool: SqlitePool, lost: Vec<usize>) {
    pool.close().await;
    crate::utils::remove_dir_eventually(&dir).await;
    assert!(lost.is_empty(), "valeurs perdues : {} tours sur {ROUNDS}", lost.len());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_note_keeps_its_text_when_it_is_pinned_at_the_same_time() {
    let (dir, pool) = project().await;
    let note = note_service::create_note(&pool, None, "Idées").await.unwrap();

    let mut lost = Vec::new();
    for i in 0..ROUNDS {
        let text = format!("Texte {i}");
        let typed = NoteUpdate { excerpt: Some(text.clone()), ..Default::default() };
        let pin = NoteUpdate { pinned: Some(i % 2 == 0), ..Default::default() };
        let (a, b) = tokio::join!(
            note_service::update_note(&pool, &note.id, &typed),
            note_service::update_note(&pool, &note.id, &pin)
        );
        a.unwrap();
        b.unwrap();
        let saved = note_service::get_note(&pool, &note.id).await.unwrap();
        if saved.excerpt != text || saved.pinned != (i % 2 == 0) {
            lost.push(i);
        }
    }
    finish(dir, pool, lost).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_plan_element_keeps_its_title_when_its_summary_is_saved_at_the_same_time() {
    let (dir, pool) = project().await;
    let node = structure_service::create_node(&pool, ProjectType::Novel, None, 0, "Départ", None).await.unwrap();

    let mut lost = Vec::new();
    for i in 0..ROUNDS {
        let (title, summary) = (format!("Titre {i}"), format!("Résumé {i}"));
        let (a, b) = tokio::join!(
            structure_service::update_node(&pool, &node.id, Some(&title), None, None, None),
            structure_service::update_node(&pool, &node.id, None, Some(&summary), None, None)
        );
        a.unwrap();
        b.unwrap();
        let saved = structure_service::find_node(&pool, &node.id).await.unwrap().unwrap();
        if saved.title != title || saved.summary != summary {
            lost.push(i);
        }
    }
    finish(dir, pool, lost).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn the_editorial_file_keeps_two_texts_saved_at_the_same_time() {
    let (dir, pool) = project().await;

    let mut lost = Vec::new();
    for i in 0..ROUNDS {
        let (pitch, long) = (format!("Accroche {i}"), format!("Résumé {i}"));
        let (a, b) = tokio::join!(
            novel_service::update_editorial(
                &pool,
                EditorialUpdate { pitch: Some(pitch.clone()), ..Default::default() }
            ),
            novel_service::update_editorial(
                &pool,
                EditorialUpdate { summary_long: Some(long.clone()), ..Default::default() }
            )
        );
        a.unwrap();
        b.unwrap();
        let saved = novel_service::get_editorial(&pool).await.unwrap();
        if saved.pitch != pitch || saved.summary_long != long {
            lost.push(i);
        }
    }
    finish(dir, pool, lost).await;
}

/// La note d'un personnage n'écrit que deux champs de sa fiche : un autre
/// champ, enregistré depuis la fiche au même moment, doit rester.
#[tokio::test(flavor = "multi_thread")]
async fn a_sheet_keeps_its_other_fields_when_its_note_is_saved_at_the_same_time() {
    let (dir, pool) = project().await;
    sqlx::query(
        "INSERT INTO characters (id, first_name, last_name, fields, created_at, updated_at) \
         VALUES ('c1', 'Aldric', '', '{\"description\":\"Prince\",\"notes\":\"À revoir\"}', 'x', 'x')",
    )
    .execute(&pool)
    .await
    .unwrap();
    system_note_service::set_enabled(&pool, ProjectType::Novel, true, "fr").await.unwrap();
    let id: String = sqlx::query_scalar("SELECT note_id FROM system_notes").fetch_one(&pool).await.unwrap();
    let content = note_service::get_note(&pool, &id).await.unwrap().content;
    assert!(content.contains("À revoir"));

    let mut lost = Vec::new();
    for i in 0..ROUNDS {
        let (note, age) = (format!("Note {i}"), i.to_string());
        let edited = content.replace("À revoir", &note);
        let sheet = sqlx::query("UPDATE characters SET fields = json_set(fields, '$.age', ?) WHERE id = 'c1'")
            .bind(&age)
            .execute(&pool);
        let (a, b) = tokio::join!(system_note_service::update_note(&pool, &id, Some(&edited), None), sheet);
        a.unwrap();
        b.unwrap();
        let (saved_note, saved_age): (Option<String>, Option<String>) =
            sqlx::query_as("SELECT fields ->> '$.notes', fields ->> '$.age' FROM characters WHERE id = 'c1'")
                .fetch_one(&pool)
                .await
                .unwrap();
        if saved_note.as_deref() != Some(note.as_str()) || saved_age.as_deref() != Some(age.as_str()) {
            lost.push(i);
        }
    }
    finish(dir, pool, lost).await;
}

/// Nom et favori d'un projet, public (en clair) puis privé (chiffré).
async fn project_keeps_both_changes(private: bool) {
    let dir = temp_dir();
    let pool = init_app_db(&dir).await.unwrap();
    let account_key = SecretKey::generate();
    let (id, viewer) = if private {
        sqlx::query(
            "INSERT INTO users (id, username, password_hash, password_salt, created_at, updated_at) VALUES ('u1', 'alice', 'x', 'x', 'x', 'x')",
        )
        .execute(&pool)
        .await
        .unwrap();
        let (project, _) =
            project_service::create_project(&pool, "u1", &account_key, "Départ", "", ProjectType::Novel).await.unwrap();
        (project.id, Viewer::Account { user_id: "u1".into(), key: account_key })
    } else {
        let (project, _) =
            project_service::create_public_project(&pool, "Départ", "", ProjectType::Novel).await.unwrap();
        (project.id, Viewer::Guest)
    };

    let mut lost = Vec::new();
    for i in 0..ROUNDS {
        let (name, description, favorite) = (format!("Nom {i}"), format!("Description {i}"), i % 2 == 0);
        let (a, b, c) = tokio::join!(
            project_service::update_for_viewer(&pool, &id, &viewer, Some(&name), None, None, None, None, None),
            project_service::update_for_viewer(&pool, &id, &viewer, None, Some(&description), None, None, None, None),
            project_service::update_for_viewer(
                &pool,
                &id,
                &viewer,
                None,
                None,
                None,
                Some(ProjectStatus::InProgress),
                Some(favorite),
                None
            )
        );
        a.unwrap();
        b.unwrap();
        c.unwrap();
        let saved = project_service::find_for_viewer(&pool, &id, &viewer).await.unwrap().unwrap();
        if saved.name != name || saved.description != description || saved.is_favorite != favorite {
            lost.push(i);
        }
    }
    finish(dir, pool, lost).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_public_project_keeps_changes_saved_at_the_same_time() {
    project_keeps_both_changes(false).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_private_project_keeps_changes_saved_at_the_same_time() {
    project_keeps_both_changes(true).await;
}
