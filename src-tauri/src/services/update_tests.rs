//! Copies de sécurité faites avant une mise à jour. Le téléchargement et la
//! signature sont vérifiés sur la vraie application (`tests/update.spec.ts`).

use super::*;
use crate::db::app_db::init_app_db;
use crate::models::project::ProjectType;
use crate::state::Viewer;
use std::path::PathBuf;

async fn install() -> (AppState, PathBuf) {
    let dir = std::env::temp_dir().join(format!("ganis-update-{}", uuid::Uuid::new_v4()));
    (AppState::new(init_app_db(&dir).await.unwrap(), dir.clone()), dir)
}

async fn project(state: &AppState, name: &str) -> String {
    let (project, key) =
        project_service::create_public_project(&state.app_db, name, "", ProjectType::Novel).await.unwrap();
    project_storage::create_storage(state, &project.id, &key).await.unwrap();
    project.id
}

async fn write(state: &AppState, id: &str, text: &str) {
    let pool = project_storage::pool_for_viewer(state, id, &Viewer::Guest).await.unwrap();
    sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&pool).await.unwrap();
}

fn copies(state: &AppState, id: &str) -> usize {
    backup_service::list_backups(&state.data_dir, id).unwrap().len()
}

async fn close(state: AppState, dir: PathBuf) {
    state.close_project_pools().await;
    state.app_db.close().await;
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test(flavor = "multi_thread")]
async fn every_changed_project_is_copied_before_an_update() {
    let (state, dir) = install().await;
    let ids = [project(&state, "Un").await, project(&state, "Deux").await];
    for id in &ids {
        write(&state, id, "Texte récent").await;
    }
    // Un projet fermé compte aussi : pas seulement ceux de la séance.
    state.close_project_pools().await;

    backup_before_update(&state).await.unwrap();

    for id in &ids {
        assert_eq!(copies(&state, id), 1);
    }
    assert!(!app_backup_service::list(&state.data_dir).is_empty());
    close(state, dir).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_failed_copy_stops_the_update_and_names_the_project() {
    let (state, dir) = install().await;
    let id = project(&state, "Roman du phare").await;
    write(&state, &id, "Texte récent").await;
    // Un fichier à la place du dossier des copies : écriture impossible.
    let folder = backup_service::backup_dir(&state.data_dir, &id).unwrap();
    std::fs::create_dir_all(folder.parent().unwrap()).unwrap();
    std::fs::write(&folder, b"x").unwrap();

    let error = backup_before_update(&state).await.unwrap_err();

    assert_eq!(error.key, Some("update.projectBackup"));
    assert_eq!(error.params, vec![("name", "Roman du phare".into())]);
    close(state, dir).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_project_already_unreadable_does_not_block_the_update() {
    let (state, dir) = install().await;
    let (broken, healthy) = (project(&state, "Abîmé").await, project(&state, "Sain").await);
    write(&state, &healthy, "Texte récent").await;
    state.close_project_pools().await;
    let db = project_storage::project_dir(&state, &broken).unwrap().join("project.db");
    std::fs::write(&db, b"abime").unwrap();

    backup_before_update(&state).await.unwrap();

    assert_eq!(copies(&state, &healthy), 1);
    assert_eq!(std::fs::read(&db).unwrap(), b"abime");
    close(state, dir).await;
}

#[test]
fn a_file_that_fails_its_check_is_never_called_a_network_problem() {
    for error in [
        UpdaterError::MissingSignedVersion,
        UpdaterError::SignedVersionMismatch { signed: "1.0.0".into(), announced: "9.0.0".into() },
        UpdaterError::InvalidUpdaterFormat,
    ] {
        assert_eq!(explain(error).key, Some("update.untrusted"));
    }
    assert_eq!(explain(UpdaterError::Network("500".into())).key, Some("update.network"));
    assert_eq!(explain(UpdaterError::ReleaseNotFound).key, Some("update.unavailable"));
}
