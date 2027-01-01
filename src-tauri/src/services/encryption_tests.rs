//! Tests de bout en bout du chiffrement : comptes, projets, récupération.
//!
//! Chaque test travaille dans un dossier temporaire, avec une vraie base
//! de l'application et de vraies bases de projet chiffrées.

use crate::db::init_app_db;
use crate::db::project_db::{self, open_db, DB_FILE};
use crate::models::project::{ProjectDamage, ProjectType, ProjectVisibility};
use crate::models::user::Role;
use crate::services::{auth_service, keyring_service, project_service, project_storage};
use crate::state::AppState;
use std::path::PathBuf;

struct TestEnv {
    state: AppState,
    dir: PathBuf,
}

impl Drop for TestEnv {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

async fn env() -> TestEnv {
    let dir = std::env::temp_dir().join(format!("ganis-flow-{}", uuid::Uuid::new_v4()));
    let app_db = init_app_db(&dir).await.unwrap();

    TestEnv { state: AppState::new(app_db, dir.clone()), dir }
}

/// Crée le premier compte puis un utilisateur, et lui crée une clé de
/// récupération depuis ses paramètres ; retourne cette clé. L'utilisateur
/// est déconnecté à la fin.
async fn register_alice(env: &TestEnv) -> String {
    auth_service::setup_first_account(&env.state.app_db, "admin", "encre-grise-1234", None).await.unwrap();

    let created = auth_service::register_user(&env.state.app_db, "alice", "plume-violette-1", Some("alice@exemple.fr"))
        .await
        .unwrap();

    // Clé donnée à l'inscription seulement si l'option est activée.
    assert_eq!(created.recovery_key.is_some(), keyring_service::RECOVERY_KEY_ON_SIGNUP);

    login(env, "alice", "plume-violette-1").await;
    let key = auth_service::regenerate_recovery_key(&env.state, "plume-violette-1").await.unwrap().display();
    auth_service::logout_user(&env.state).await.unwrap();

    key
}

async fn login(env: &TestEnv, username: &str, password: &str) -> Option<String> {
    auth_service::login_user(&env.state, username, password)
        .await
        .map(|outcome| outcome.recovery_key.map(|key| key.display()))
        .unwrap()
}

/// Crée un projet et écrit un texte dans son synopsis.
async fn create_project_with_text(env: &TestEnv, name: &str, text: &str) -> String {
    let (user, account_key) = env.state.require_session().await.unwrap();

    let (project, project_key) = project_service::create_project(
        &env.state.app_db,
        &user.id,
        &account_key,
        name,
        "Une description",
        ProjectType::Novel,
    )
    .await
    .unwrap();

    project_storage::create_storage(&env.state, &project.id, &project_key).await.unwrap();

    let pool = project_storage::pool_for_user(&env.state, &project.id, &user.id).await.unwrap();

    sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&pool).await.unwrap();

    project.id
}

async fn read_text(env: &TestEnv, project_id: &str) -> String {
    let user = env.state.require_user().await.unwrap();
    let pool = project_storage::pool_for_user(&env.state, project_id, &user.id).await.unwrap();

    sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap()
}

fn db_path(env: &TestEnv, project_id: &str) -> PathBuf {
    project_storage::project_dir(&env.state, project_id).unwrap().join(DB_FILE)
}

/// Vrai si `needle` apparaît en clair dans le fichier.
fn file_contains(path: &PathBuf, needle: &str) -> bool {
    let bytes = std::fs::read(path).unwrap_or_default();
    bytes.windows(needle.len()).any(|window| window == needle.as_bytes())
}

/// Vrai si `needle` apparaît en clair dans la base de l'application
/// (fichier principal et journal WAL).
fn app_db_contains(env: &TestEnv, needle: &str) -> bool {
    ["app.db", "app.db-wal"].iter().any(|name| file_contains(&env.dir.join(name), needle))
}

// ----------------------------------------------------------------------------

#[tokio::test]
async fn project_data_is_encrypted_on_disk_and_readable_after_login() {
    let env = env().await;
    register_alice(&env).await;

    assert_eq!(login(&env, "alice", "plume-violette-1").await, None);

    let id = create_project_with_text(&env, "Mon roman secret", "Le trésor est sous le chêne").await;

    auth_service::logout_user(&env.state).await.unwrap();

    // Sur le disque : rien de lisible.
    let path = db_path(&env, &id);
    assert!(!project_db::is_plaintext_sqlite(&path));
    assert!(!file_contains(&path, "trésor"));
    assert!(!app_db_contains(&env, "Mon roman secret"));
    assert!(!app_db_contains(&env, "alice@exemple.fr"));

    // Une fois déconnecté, la clé n'est plus en mémoire.
    assert!(env.state.require_account_key().await.is_err());

    login(&env, "alice", "plume-violette-1").await;

    assert_eq!(read_text(&env, &id).await, "Le trésor est sous le chêne");

    let (user, key) = env.state.require_session().await.unwrap();
    assert_eq!(user.email.as_deref(), Some("alice@exemple.fr"));

    let projects = project_service::list_projects_for_user(&env.state.app_db, &user.id, &key).await.unwrap();
    assert_eq!(projects[0].name, "Mon roman secret");
    assert_eq!(projects[0].description, "Une description");
}

#[tokio::test]
async fn another_account_cannot_open_the_project() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Projet", "Texte").await;
    auth_service::logout_user(&env.state).await.unwrap();

    auth_service::register_user(&env.state.app_db, "bob", "plume-violette-2", None).await.unwrap();
    login(&env, "bob", "plume-violette-2").await;

    let bob = env.state.require_user().await.unwrap();
    assert!(project_storage::pool_for_user(&env.state, &id, &bob.id).await.is_err());

    // Même en contournant la vérification de propriétaire, la clé de Bob
    // n'ouvre pas la clé du projet d'Alice.
    let stored: Option<String> = sqlx::query_scalar("SELECT wrapped_key FROM projects WHERE id = ?")
        .bind(&id)
        .fetch_one(&env.state.app_db)
        .await
        .unwrap();
    let bob_key = env.state.require_account_key().await.unwrap();
    assert!(project_service::unwrap_project_key(&bob_key, &id, &stored.unwrap()).is_err());
}

#[tokio::test]
async fn forgotten_password_is_recovered_with_the_recovery_key() {
    let env = env().await;
    let recovery_key = register_alice(&env).await;

    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Projet", "Rien n'est perdu").await;
    auth_service::logout_user(&env.state).await.unwrap();

    // Mauvaise clé : refus.
    let wrong = "000000-000000-000000-000000-000000-000000";
    assert!(auth_service::recover_account(&env.state, "alice", wrong, "encre-sepia-123").await.is_err());

    // Compte inconnu : même refus.
    assert!(auth_service::recover_account(&env.state, "inconnu", &recovery_key, "encre-sepia-123").await.is_err());

    // Bonne clé, saisie en minuscules et sans tirets.
    let typed = recovery_key.replace('-', " ").to_lowercase();
    auth_service::recover_account(&env.state, "alice", &typed, "encre-sepia-123").await.unwrap();

    // L'ancien mot de passe ne fonctionne plus, le nouveau oui.
    assert!(auth_service::login_user(&env.state, "alice", "plume-violette-1").await.is_err());
    login(&env, "alice", "encre-sepia-123").await;

    assert_eq!(read_text(&env, &id).await, "Rien n'est perdu");

    // La clé de récupération reste valable.
    auth_service::logout_user(&env.state).await.unwrap();
    auth_service::recover_account(&env.state, "alice", &recovery_key, "encre-noire-123").await.unwrap();
    login(&env, "alice", "encre-noire-123").await;
    assert_eq!(read_text(&env, &id).await, "Rien n'est perdu");
}

#[tokio::test]
async fn changing_password_keeps_projects_and_recovery_key() {
    let env = env().await;
    let recovery_key = register_alice(&env).await;

    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Projet", "Toujours là").await;

    assert!(auth_service::change_password(&env.state, "faux12345", "encre-sepia-123").await.is_err());
    auth_service::change_password(&env.state, "plume-violette-1", "encre-sepia-123").await.unwrap();
    auth_service::logout_user(&env.state).await.unwrap();

    login(&env, "alice", "encre-sepia-123").await;
    assert_eq!(read_text(&env, &id).await, "Toujours là");
    auth_service::logout_user(&env.state).await.unwrap();

    auth_service::recover_account(&env.state, "alice", &recovery_key, "encre-bleue-1234").await.unwrap();
    login(&env, "alice", "encre-bleue-1234").await;
    assert_eq!(read_text(&env, &id).await, "Toujours là");
}

#[tokio::test]
async fn regenerated_recovery_key_replaces_the_old_one() {
    let env = env().await;
    let old_key = register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Projet", "Contenu").await;

    assert!(auth_service::regenerate_recovery_key(&env.state, "mauvais123").await.is_err());

    let new_key = auth_service::regenerate_recovery_key(&env.state, "plume-violette-1").await.unwrap().display();
    assert_ne!(new_key, old_key);

    auth_service::logout_user(&env.state).await.unwrap();

    assert!(auth_service::recover_account(&env.state, "alice", &old_key, "encre-sepia-123").await.is_err());
    auth_service::recover_account(&env.state, "alice", &new_key, "encre-sepia-123").await.unwrap();

    login(&env, "alice", "encre-sepia-123").await;
    assert_eq!(read_text(&env, &id).await, "Contenu");
}

#[tokio::test]
async fn duplicated_project_has_its_own_key() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Original", "Texte copié").await;

    let (user, key) = env.state.require_session().await.unwrap();
    let (copy, copy_key) = project_service::duplicate_project(&env.state.app_db, &id, &user.id, &key).await.unwrap();
    let viewer = env.state.viewer().await;
    project_storage::duplicate_storage(&env.state, &id, &copy.id, &viewer, &copy_key).await.unwrap();

    assert_eq!(copy.name, "Original (copie)");
    assert_eq!(read_text(&env, &copy.id).await, "Texte copié");

    let wrapped: Vec<Option<String>> =
        sqlx::query_scalar("SELECT wrapped_key FROM projects").fetch_all(&env.state.app_db).await.unwrap();
    assert_eq!(wrapped.len(), 2);
    assert_ne!(wrapped[0], wrapped[1]);
    assert!(!project_db::is_plaintext_sqlite(&db_path(&env, &copy.id)));
}

/// Compte et projet créés par une version antérieure au chiffrement.
async fn insert_legacy_project(env: &TestEnv, owner_id: &str, name: &str, text: &str) -> String {
    let id = uuid::Uuid::new_v4().to_string();

    sqlx::query(
        "INSERT INTO projects (id, owner_id, name, description, project_type, status, \
         is_favorite, is_archived, created_at, updated_at, db_ready) \
         VALUES (?, ?, ?, 'Ancienne description', 'novel', 'preparing', 0, 0, 'x', 'x', 1)",
    )
    .bind(&id)
    .bind(owner_id)
    .bind(name)
    .execute(&env.state.app_db)
    .await
    .unwrap();

    let path = db_path(env, &id);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();

    let plain = open_db(&path, None).await.unwrap();
    sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&plain).await.unwrap();
    plain.close().await;

    assert!(project_db::is_plaintext_sqlite(&path));
    id
}

#[tokio::test]
async fn legacy_account_and_projects_are_encrypted_at_first_login() {
    let env = env().await;

    auth_service::setup_first_account(&env.state.app_db, "admin", "encre-grise-1234", None).await.unwrap();

    // Compte sans trousseau, e-mail en clair : comme avant le chiffrement.
    let legacy = auth_service::create_account_without_keyring(
        &env.state.app_db,
        "ancien",
        "plume-violette-1",
        Some("ancien@exemple.fr"),
        Role::User,
    )
    .await
    .unwrap();

    let id = insert_legacy_project(&env, &legacy.id, "Vieux projet", "Écrit avant").await;

    // E-mail en clair dans sa colonne ; le fichier `app.db`, lui, est déjà
    // chiffré par la clé d'appareil.
    let stored: Option<String> = sqlx::query_scalar("SELECT email FROM users WHERE id = ?")
        .bind(&legacy.id)
        .fetch_one(&env.state.app_db)
        .await
        .unwrap();
    assert_eq!(stored.as_deref(), Some("ancien@exemple.fr"));
    assert!(!app_db_contains(&env, "ancien@exemple.fr"));

    // Première connexion : le trousseau est créé. La clé de récupération
    // n'est donnée (une seule fois) que si l'option est activée.
    let given = login(&env, "ancien", "plume-violette-1").await;
    assert_eq!(given.is_some(), keyring_service::RECOVERY_KEY_ON_SIGNUP);
    auth_service::logout_user(&env.state).await.unwrap();

    // Le projet et l'e-mail sont chiffrés.
    let path = db_path(&env, &id);
    assert!(!project_db::is_plaintext_sqlite(&path));
    assert!(!file_contains(&path, "Écrit avant"));
    assert!(!path.with_file_name("project.db.encrypting").exists());

    let (name, email): (String, Option<String>) =
        sqlx::query_as("SELECT p.name, u.email FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = ?")
            .bind(&id)
            .fetch_one(&env.state.app_db)
            .await
            .unwrap();
    assert_eq!(name, "");
    assert_eq!(email, None);

    // Plus aucune trace en clair dans la base de l'application, même dans
    // l'espace libéré par les anciennes valeurs.
    sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)").execute(&env.state.app_db).await.unwrap();
    assert!(!app_db_contains(&env, "ancien@exemple.fr"));
    assert!(!app_db_contains(&env, "Vieux projet"));

    // Connexion suivante : plus de clé à montrer, données intactes.
    assert_eq!(login(&env, "ancien", "plume-violette-1").await, None);
    assert_eq!(read_text(&env, &id).await, "Écrit avant");

    let (user, key) = env.state.require_session().await.unwrap();
    assert_eq!(user.email.as_deref(), Some("ancien@exemple.fr"));
    let project = project_service::find_by_id_for_user(&env.state.app_db, &id, &user.id, &key).await.unwrap().unwrap();
    assert_eq!(project.name, "Vieux projet");
    assert_eq!(project.description, "Ancienne description");

    // Une clé de récupération créée ensuite fonctionne pour ce compte.
    let recovery_key = auth_service::regenerate_recovery_key(&env.state, "plume-violette-1").await.unwrap().display();
    auth_service::logout_user(&env.state).await.unwrap();
    auth_service::recover_account(&env.state, "ancien", &recovery_key, "encre-sepia-123").await.unwrap();
    login(&env, "ancien", "encre-sepia-123").await;
    assert_eq!(read_text(&env, &id).await, "Écrit avant");
}

#[tokio::test]
async fn interrupted_encryption_is_completed() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let user = env.state.require_user().await.unwrap();
    let id = create_project_with_text(&env, "Projet", "Survit à la panne").await;

    // Simule un arrêt entre les étapes 2 et 3 : la clé est enregistrée, la
    // copie chiffrée est prête à côté, et `project.db` est encore « l'ancienne ».
    env.state.close_project_pools().await;
    let path = db_path(&env, &id);
    let encrypting = path.with_file_name("project.db.encrypting");
    // Windows peut garder la base ouverte un instant après la fermeture.
    project_storage::retry_locked(|| std::fs::rename(&path, &encrypting)).unwrap();
    std::fs::write(&path, b"ancienne base en clair").unwrap();

    let pool = project_storage::pool_for_user(&env.state, &id, &user.id).await.unwrap();
    let text: String =
        sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap();

    assert_eq!(text, "Survit à la panne");
    assert!(!encrypting.exists());
}

#[tokio::test]
async fn recovery_attempts_are_limited() {
    let env = env().await;
    let recovery_key = register_alice(&env).await;
    let wrong = "000000-000000-000000-000000-000000-000000";

    for _ in 0..5 {
        let _ = auth_service::recover_account(&env.state, "alice", wrong, "encre-sepia-123").await;
    }

    // Bloqué, même avec la bonne clé.
    let error = auth_service::recover_account(&env.state, "alice", &recovery_key, "encre-sepia-123").await.unwrap_err();
    assert_eq!(error.code, crate::error::ErrorCode::Forbidden);
}

#[tokio::test]
async fn account_without_recovery_key_cannot_be_recovered() {
    let env = env().await;

    auth_service::setup_first_account(&env.state.app_db, "admin", "encre-grise-1234", None).await.unwrap();
    auth_service::register_user(&env.state.app_db, "bob", "plume-violette-2", None).await.unwrap();

    if keyring_service::RECOVERY_KEY_ON_SIGNUP {
        return;
    }

    // Aucune clé n'existe : toute clé est refusée, avec le message habituel.
    let any_key = crate::security::recovery_key::RecoveryKey::generate().display();
    let error = auth_service::recover_account(&env.state, "bob", &any_key, "encre-sepia-123").await.unwrap_err();
    assert_eq!(error.key, Some("recovery.invalid"));

    // Le mot de passe d'origine fonctionne toujours.
    assert_eq!(login(&env, "bob", "plume-violette-2").await, None);
}
#[tokio::test]
async fn an_unreadable_project_does_not_hide_the_others() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let damaged = create_project_with_text(&env, "Abîmé", "Texte").await;
    create_project_with_text(&env, "Intact", "Texte").await;

    // Nom chiffré altéré : il ne se déchiffre plus.
    sqlx::query("UPDATE projects SET name_sealed = 'v1.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.AAAA' WHERE id = ?")
        .bind(&damaged)
        .execute(&env.state.app_db)
        .await
        .unwrap();

    let (user, key) = env.state.require_session().await.unwrap();
    let projects = project_service::list_projects_for_user(&env.state.app_db, &user.id, &key).await.unwrap();

    let mut listed: Vec<_> = projects.iter().map(|p| (p.name.clone(), p.damage)).collect();
    listed.sort_by(|a, b| a.0.cmp(&b.0));
    let replaced = format!("Projet {}", &damaged[..8]);
    assert_eq!(listed, [("Intact".to_owned(), None), (replaced, Some(ProjectDamage::Details))]);
}

const BROKEN_SEAL: &str = "v1.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.AAAA";

/// Abîme une colonne de la fiche d'un projet.
async fn break_column(env: &TestEnv, id: &str, column: &str) {
    sqlx::query(&format!("UPDATE projects SET {column} = ? WHERE id = ?"))
        .bind(BROKEN_SEAL)
        .bind(id)
        .execute(&env.state.app_db)
        .await
        .unwrap();
}

async fn column(env: &TestEnv, id: &str, column: &str) -> String {
    sqlx::query_scalar(&format!("SELECT {column} FROM projects WHERE id = ?"))
        .bind(id)
        .fetch_one(&env.state.app_db)
        .await
        .unwrap()
}

/// Nom illisible : le projet reste au tableau de bord, son texte s'ouvre,
/// un favori n'écrase rien, et un nouveau nom le répare.
#[tokio::test]
async fn project_with_unreadable_name_stays_listed_opens_and_can_be_renamed() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Abîmé", "Texte précieux").await;
    break_column(&env, &id, "name_sealed").await;
    break_column(&env, &id, "description_sealed").await;

    let db = &env.state.app_db;
    let viewer = env.state.viewer().await;
    let listed = project_service::list_for_viewer(db, &viewer).await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].damage, Some(ProjectDamage::Details));
    assert_eq!(read_text(&env, &id).await, "Texte précieux");
    project_service::mark_opened_for_viewer(db, &id, &viewer).await.unwrap();

    // Favori : ni le nom ni la description illisibles ne sont remplacés.
    let update = |name: Option<&'static str>, description: Option<&'static str>, favorite: Option<bool>| {
        let (id, viewer) = (id.clone(), viewer.clone());
        async move {
            project_service::update_for_viewer(db, &id, &viewer, name, description, None, None, favorite, None).await
        }
    };
    let starred = update(None, None, Some(true)).await.unwrap();
    assert!(starred.is_favorite);
    assert_eq!(column(&env, &id, "name_sealed").await, BROKEN_SEAL);
    assert_eq!(column(&env, &id, "description_sealed").await, BROKEN_SEAL);

    // Rendre public écrirait un nom de remplacement : refusé, rien ne change.
    let (user, key) = env.state.require_session().await.unwrap();
    let refused = project_service::set_visibility(db, &id, &user.id, &key, ProjectVisibility::Public, None, None).await;
    assert_eq!(refused.unwrap_err().key, Some("project.detailsUnreadable"));
    assert_eq!(column(&env, &id, "name_sealed").await, BROKEN_SEAL);

    // Corbeille et retour : toujours visible et signalé.
    project_service::trash_for_viewer(db, &id, &viewer, None).await.unwrap();
    let trash = project_service::list_trash_for_viewer(db, &viewer).await.unwrap();
    assert_eq!(trash.len(), 1);
    assert_eq!(trash[0].damage, Some(ProjectDamage::Details));
    project_service::restore_for_viewer(db, &id, &viewer).await.unwrap();

    let renamed = update(Some("Retrouvé"), None, None).await.unwrap();
    assert_eq!((renamed.name.as_str(), renamed.damage), ("Retrouvé", Some(ProjectDamage::Details)));
    assert_eq!(column(&env, &id, "description_sealed").await, BROKEN_SEAL);
    assert_eq!(update(None, Some("Résumé"), None).await.unwrap().damage, None);
    assert_eq!(read_text(&env, &id).await, "Texte précieux");
}

/// Clé illisible : le projet reste visible, son ouverture dit pourquoi elle
/// est impossible, et son fichier n'est pas touché.
#[tokio::test]
async fn project_with_unreadable_key_stays_listed_and_explains_why() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let private = create_project_with_text(&env, "Sans clé", "Texte").await;
    let public = create_public_project_with_text(&env, "Public sans clé", "Texte").await;
    env.state.close_project_pools().await;
    break_column(&env, &private, "wrapped_key").await;
    break_column(&env, &public, "public_key").await;

    let viewer = env.state.viewer().await;
    let mut listed: Vec<_> = project_service::list_for_viewer(&env.state.app_db, &viewer)
        .await
        .unwrap()
        .into_iter()
        .map(|p| (p.name, p.damage))
        .collect();
    listed.sort_by(|a, b| a.0.cmp(&b.0));
    let key = Some(ProjectDamage::Key);
    assert_eq!(listed, [("Public sans clé".to_owned(), key), ("Sans clé".to_owned(), key)]);

    for id in [&private, &public] {
        let before = std::fs::read(db_path(&env, id)).unwrap();
        let error = project_storage::pool_for_viewer(&env.state, id, &viewer).await.unwrap_err();
        assert_eq!(error.key, Some("project.keyUnreadable"));
        assert_eq!(std::fs::read(db_path(&env, id)).unwrap(), before);
    }
}

#[tokio::test]
async fn ganix_export_then_import_gives_a_new_encrypted_project() {
    use crate::services::ganix_service;

    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Exporté", "Texte voyageur").await;

    // Export : fichier lisible par tout GANIS, donc non chiffré.
    let (user, key) = env.state.require_session().await.unwrap();
    let project = project_service::find_by_id_for_user(&env.state.app_db, &id, &user.id, &key).await.unwrap().unwrap();
    let pool = project_storage::pool_for_user(&env.state, &id, &user.id).await.unwrap();
    let file = env.dir.join(ganix_service::suggested_file_name(&project.name));
    ganix_service::write_ganix(&pool, &project, &file, &ganix_service::work_dir(&env.dir)).await.unwrap();
    assert!(file.ends_with("Exporté.ganix"));

    // Import par le même compte : copie, nouvel identifiant.
    let preview = ganix_service::stage_import(&env.dir, &env.state.app_db, &user.id, &file).await.unwrap();
    assert!(preview.already_owned);
    assert_eq!(preview.name, "Exporté");

    let outcome =
        ganix_service::confirm_import(&env.state, &user.id, &key, &preview.staging_id, ganix_service::ImportMode::Copy)
            .await
            .unwrap();
    assert!(outcome.backup.is_none());
    let copy = outcome.project;
    assert_ne!(copy.id, id);
    assert_eq!(copy.name, "Exporté (importé)");
    assert_eq!(read_text(&env, &copy.id).await, "Texte voyageur");
    assert!(!project_db::is_plaintext_sqlite(&db_path(&env, &copy.id)));
    assert!(!file_contains(&db_path(&env, &copy.id), "voyageur"));

    // La zone d'attente a disparu : on ne peut pas confirmer deux fois.
    assert!(ganix_service::confirm_import(&env.state, &user.id, &key, &preview.staging_id, Default::default())
        .await
        .is_err());

    // Une zone d'attente n'est confirmable que par son propriétaire.
    let preview = ganix_service::stage_import(&env.dir, &env.state.app_db, &user.id, &file).await.unwrap();
    assert!(ganix_service::confirm_import(
        &env.state,
        "quelqu-un-d-autre",
        &key,
        &preview.staging_id,
        Default::default()
    )
    .await
    .is_err());
    ganix_service::cancel_import(&env.dir, &preview.staging_id).unwrap();
    assert!(!env.dir.join("staging").join(&preview.staging_id).exists());

    // Remplacement : l'original reçoit le contenu du fichier, même
    // identifiant, après une sauvegarde automatique.
    sqlx::query("UPDATE synopsis SET content = 'Modifié depuis' WHERE id = 'default'").execute(&pool).await.unwrap();
    project_service::update_project(
        &env.state.app_db,
        &id,
        &user.id,
        &key,
        Some("Renommé"),
        None,
        None,
        None,
        None,
        None,
    )
    .await
    .unwrap();

    let preview = ganix_service::stage_import(&env.dir, &env.state.app_db, &user.id, &file).await.unwrap();
    let outcome = ganix_service::confirm_import(
        &env.state,
        &user.id,
        &key,
        &preview.staging_id,
        ganix_service::ImportMode::Replace,
    )
    .await
    .unwrap();

    assert_eq!(outcome.project.id, id);
    assert_eq!(outcome.project.name, "Exporté");
    assert_eq!(read_text(&env, &id).await, "Texte voyageur");
    assert!(!project_db::is_plaintext_sqlite(&db_path(&env, &id)));

    // La sauvegarde est une copie chiffrée de l'état d'avant, dans la
    // corbeille des projets ; aucun .ganix en clair n'est écrit.
    let backup_id = outcome.backup.unwrap().id;
    assert!(!ganix_service::legacy_backup_dir(&env.dir).exists());
    assert!(!project_db::is_plaintext_sqlite(&db_path(&env, &backup_id)));

    let viewer = crate::state::Viewer::Account { user_id: user.id.clone(), key: key.clone() };
    let trash = project_service::list_trash_for_viewer(&env.state.app_db, &viewer).await.unwrap();
    let backup = trash.iter().find(|p| p.id == backup_id).expect("sauvegarde dans la corbeille");
    assert!(backup.name.starts_with("Renommé (avant import du "));

    project_service::restore_for_viewer(&env.state.app_db, &backup_id, &viewer).await.unwrap();
    assert_eq!(read_text(&env, &backup_id).await, "Modifié depuis");

    // Aucun dossier de travail laissé à côté des projets.
    let leftovers: Vec<_> = std::fs::read_dir(env.dir.join("projets"))
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().contains('.'))
        .collect();
    assert!(leftovers.is_empty());
}

#[test]
fn interrupted_replacement_is_undone_at_startup() {
    use crate::services::ganix_service;

    let dir = std::env::temp_dir().join(format!("ganis-replace-{}", uuid::Uuid::new_v4()));
    let projects = dir.join("projets");
    let id = uuid::Uuid::new_v4().to_string();

    // Arrêt entre les deux renommages : seul l'ancien dossier existe.
    std::fs::create_dir_all(projects.join(format!("{id}.replaced"))).unwrap();
    std::fs::write(projects.join(format!("{id}.replaced")).join("project.db"), b"ancien").unwrap();
    std::fs::create_dir_all(projects.join(format!("{id}.import"))).unwrap();

    ganix_service::clean_leftovers(&dir);

    assert_eq!(std::fs::read(projects.join(&id).join("project.db")).unwrap(), b"ancien");
    assert!(!projects.join(format!("{id}.replaced")).exists());
    assert!(!projects.join(format!("{id}.import")).exists());

    std::fs::remove_dir_all(dir).unwrap();
}
// ----------------------------------------------------------------------------
// Projets publics (créés sans connexion)
// ----------------------------------------------------------------------------

/// Crée un projet public (sans connexion) et écrit un texte dans son synopsis.
async fn create_public_project_with_text(env: &TestEnv, name: &str, text: &str) -> String {
    let (project, project_key) =
        project_service::create_public_project(&env.state.app_db, name, "Projet ouvert", ProjectType::Manga)
            .await
            .unwrap();

    project_storage::create_storage(&env.state, &project.id, &project_key).await.unwrap();

    let pool = project_storage::pool_for_request(&env.state, &project.id).await.unwrap();

    sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&pool).await.unwrap();

    project.id
}

async fn read_text_as_viewer(env: &TestEnv, project_id: &str) -> Option<String> {
    let pool = project_storage::pool_for_request(&env.state, project_id).await.ok()?;

    sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.ok()
}

#[tokio::test]
async fn guest_creates_and_reopens_a_public_project_without_account() {
    let env = env().await;

    // Aucun compte n'existe : un invité crée un projet.
    let id = create_public_project_with_text(&env, "Projet libre", "Chapitre un").await;

    // Fermeture des connexions (comme au redémarrage) puis réouverture.
    env.state.close_project_pools().await;
    assert_eq!(read_text_as_viewer(&env, &id).await.as_deref(), Some("Chapitre un"));

    let viewer = env.state.viewer().await;
    let listed = project_service::list_for_viewer(&env.state.app_db, &viewer).await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "Projet libre");
    assert!(listed[0].is_public());

    // Renommage par l'invité : le nom reste en clair.
    let renamed = project_service::update_for_viewer(
        &env.state.app_db,
        &id,
        &viewer,
        Some("Projet renommé"),
        None,
        None,
        None,
        Some(true),
        None,
    )
    .await
    .unwrap();
    assert_eq!(renamed.name, "Projet renommé");
    assert!(renamed.is_favorite);
}

#[tokio::test]
async fn private_projects_stay_hidden_from_guests_and_public_ones_are_shared() {
    let env = env().await;
    register_alice(&env).await;

    let public_id = create_public_project_with_text(&env, "Commun", "Texte public").await;

    login(&env, "alice", "plume-violette-1").await;
    let private_id = create_project_with_text(&env, "Secret d'Alice", "Texte privé").await;

    // Connectée : Alice voit son projet privé et le projet public.
    let viewer = env.state.viewer().await;
    let mut names: Vec<String> = project_service::list_for_viewer(&env.state.app_db, &viewer)
        .await
        .unwrap()
        .into_iter()
        .map(|p| p.name)
        .collect();
    names.sort();
    assert_eq!(names, vec!["Commun".to_owned(), "Secret d'Alice".to_owned()]);
    assert_eq!(read_text_as_viewer(&env, &public_id).await.as_deref(), Some("Texte public"));

    auth_service::logout_user(&env.state).await.unwrap();

    // Invité : seulement le projet public, le privé est introuvable.
    let guest = env.state.viewer().await;
    let listed = project_service::list_for_viewer(&env.state.app_db, &guest).await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, public_id);
    assert!(read_text_as_viewer(&env, &private_id).await.is_none());
    assert!(project_service::delete_for_viewer(&env.state.app_db, &private_id, &guest).await.is_err());

    // Le projet privé reste chiffré sur le disque.
    assert!(!file_contains(&db_path(&env, &private_id), "Texte privé"));
    assert!(!app_db_contains(&env, "Secret d'Alice"));
}

#[tokio::test]
async fn public_project_can_become_private_and_back() {
    let env = env().await;
    register_alice(&env).await;

    let id = create_public_project_with_text(&env, "À adopter", "Contenu conservé").await;

    login(&env, "alice", "plume-violette-1").await;
    let (user, key) = env.state.require_session().await.unwrap();

    // Public → privé : rattaché à Alice, nom chiffré, données intactes.
    // Sans le nom retapé, rien ne change : le projet reste public.
    let refused =
        project_service::set_visibility(&env.state.app_db, &id, &user.id, &key, ProjectVisibility::Private, None, None)
            .await;
    assert!(refused.is_err());
    let refused = project_service::set_visibility(
        &env.state.app_db,
        &id,
        &user.id,
        &key,
        ProjectVisibility::Private,
        Some("autre nom"),
        None,
    )
    .await;
    assert!(refused.is_err());
    assert!(project_service::find_for_viewer(&env.state.app_db, &id, &env.state.viewer().await)
        .await
        .unwrap()
        .unwrap()
        .is_public());

    let private = project_service::set_visibility(
        &env.state.app_db,
        &id,
        &user.id,
        &key,
        ProjectVisibility::Private,
        Some("  à ADOPTER "),
        None,
    )
    .await
    .unwrap();
    assert!(!private.is_public());
    assert_eq!(private.name, "À adopter");
    env.state.close_project_pools().await;
    assert_eq!(read_text(&env, &id).await, "Contenu conservé");

    auth_service::logout_user(&env.state).await.unwrap();
    assert!(read_text_as_viewer(&env, &id).await.is_none());

    // Privé → public : de nouveau ouvrable sans connexion.
    login(&env, "alice", "plume-violette-1").await;
    let (user, key) = env.state.require_session().await.unwrap();
    project_service::set_visibility(&env.state.app_db, &id, &user.id, &key, ProjectVisibility::Public, None, None)
        .await
        .unwrap();
    auth_service::logout_user(&env.state).await.unwrap();

    assert_eq!(read_text_as_viewer(&env, &id).await.as_deref(), Some("Contenu conservé"));
}
#[tokio::test]
async fn public_project_made_private_gets_a_new_key() {
    let env = env().await;
    register_alice(&env).await;

    let id = create_public_project_with_text(&env, "Secret partagé", "Texte à protéger").await;

    // Clé publique, telle qu'une ancienne copie de `app.db` la contient.
    let stored = project_service::find_stored_for_viewer(&env.state.app_db, &id, &env.state.viewer().await)
        .await
        .unwrap()
        .unwrap();
    let old_key = crate::security::crypto::SecretKey::from_base64(stored.public_key.as_deref().unwrap()).unwrap();
    assert!(project_db::opens_with_key(&db_path(&env, &id), &old_key).await);

    login(&env, "alice", "plume-violette-1").await;

    // Sans le nom retapé : refusé, la base garde sa clé.
    assert!(project_storage::change_visibility(&env.state, &id, ProjectVisibility::Private, None).await.is_err());
    assert!(project_db::opens_with_key(&db_path(&env, &id), &old_key).await);

    let private =
        project_storage::change_visibility(&env.state, &id, ProjectVisibility::Private, Some("secret partagé"))
            .await
            .unwrap();
    assert!(!private.project.is_public());

    // L'ancienne clé n'ouvre plus rien ; les données sont intactes.
    assert!(!project_db::opens_with_key(&db_path(&env, &id), &old_key).await);
    assert!(!db_path(&env, &id).with_file_name("project.db.rekeying").exists());
    env.state.close_project_pools().await;
    assert_eq!(read_text(&env, &id).await, "Texte à protéger");
}

/// Rendre privé change la clé : les copies d'avant ne se restaurent plus.
/// Une copie utilisable doit exister aussitôt, sans effacer les anciennes.
#[tokio::test]
async fn a_project_made_private_has_a_usable_backup_at_once() {
    let env = env().await;
    register_alice(&env).await;
    let id = create_public_project_with_text(&env, "Partagé", "Texte à garder").await;
    login(&env, "alice", "plume-violette-1").await;
    let viewer = env.state.viewer().await;

    // Autant d'anciennes copies que GANIS en garde.
    for _ in 0..backup_service::KEEP_BACKUPS {
        backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    }
    let before = backup_service::list_backups(&env.dir, &id).unwrap();

    let change =
        project_storage::change_visibility(&env.state, &id, ProjectVisibility::Private, Some("Partagé")).await.unwrap();
    assert!(!change.backup_failed);

    let after = backup_service::list_backups(&env.dir, &id).unwrap();
    let error = backup_service::restore_backup(&env.state, &id, &before[0].file_name, &viewer).await.unwrap_err();
    assert_eq!(error.key, Some("backup.wrongKey"));
    assert_eq!(after.len(), before.len() + 1);
    assert!(before.iter().all(|old| after.iter().any(|new| new.file_name == old.file_name)));

    // La plus récente ramène le projet, même si sa base disparaît.
    env.state.close_project_pools().await;
    std::fs::remove_file(db_path(&env, &id)).unwrap();
    backup_service::restore_backup(&env.state, &id, &after[0].file_name, &viewer).await.unwrap();
    assert_eq!(read_text(&env, &id).await, "Texte à garder");
}

/// La copie échoue : le projet est quand même privé et lisible, et
/// l'interface le sait pour prévenir.
#[tokio::test]
async fn a_failed_backup_after_making_private_is_reported() {
    let env = env().await;
    register_alice(&env).await;
    let id = create_public_project_with_text(&env, "Partagé", "Texte à garder").await;
    login(&env, "alice", "plume-violette-1").await;

    // Un fichier à la place du dossier des copies : y écrire est impossible.
    let dir = backup_service::backup_dir(&env.dir, &id).unwrap();
    std::fs::create_dir_all(dir.parent().unwrap()).unwrap();
    std::fs::write(&dir, b"").unwrap();

    let change =
        project_storage::change_visibility(&env.state, &id, ProjectVisibility::Private, Some("Partagé")).await.unwrap();
    assert!(change.backup_failed);
    assert!(!change.project.is_public());
    assert_eq!(read_text(&env, &id).await, "Texte à garder");
}

#[tokio::test]
async fn interrupted_rekey_is_finished_or_dropped() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;

    let id = create_project_with_text(&env, "Projet", "Contenu").await;
    let dir = project_storage::project_dir(&env.state, &id).unwrap();

    // Copie abandonnée (clé jamais enregistrée) : supprimée, base intacte.
    let stray = crate::security::crypto::SecretKey::generate();
    let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
    project_db::export_encrypted(&pool, &dir.join("project.db.rekeying"), &stray).await.unwrap();
    env.state.close_project_pools().await;

    assert_eq!(read_text(&env, &id).await, "Contenu");
    assert!(!dir.join("project.db.rekeying").exists());
}

#[tokio::test]
async fn deleted_project_goes_to_trash_then_can_be_restored_or_purged() {
    let env = env().await;
    register_alice(&env).await;

    login(&env, "alice", "plume-violette-1").await;
    let kept = create_project_with_text(&env, "À restaurer", "Texte gardé").await;
    let gone = create_project_with_text(&env, "À effacer", "Texte effacé").await;
    let viewer = env.state.viewer().await;
    let db = &env.state.app_db;

    // Corbeille : le projet quitte la liste, ses données restent.
    project_service::trash_for_viewer(db, &kept, &viewer, None).await.unwrap();
    project_service::trash_for_viewer(db, &gone, &viewer, None).await.unwrap();
    assert!(project_service::list_for_viewer(db, &viewer).await.unwrap().is_empty());
    assert!(project_service::find_for_viewer(db, &kept, &viewer).await.unwrap().is_none());

    let trash = project_service::list_trash_for_viewer(db, &viewer).await.unwrap();
    assert_eq!(trash.len(), 2);
    assert!(trash.iter().all(|p| p.deleted_at.is_some()));
    assert!(db_path(&env, &kept).exists());

    // Restauration : de retour, données intactes.
    let restored = project_service::restore_for_viewer(db, &kept, &viewer).await.unwrap();
    assert_eq!(restored.name, "À restaurer");
    assert!(restored.deleted_at.is_none());
    env.state.close_project_pools().await;
    assert_eq!(read_text(&env, &kept).await, "Texte gardé");

    // Un projet actif ne peut pas être effacé directement.
    assert!(project_service::purge_for_viewer(db, &kept, &viewer, false).await.is_err());

    // Suppression définitive : la ligne et le dossier disparaissent.
    project_service::purge_for_viewer(db, &gone, &viewer, false).await.unwrap();
    project_storage::delete_storage(&env.state, &gone).await;
    assert!(project_service::list_trash_for_viewer(db, &viewer).await.unwrap().is_empty());
    assert!(!db_path(&env, &gone).exists());

    // Un invité ne voit pas la corbeille d'Alice.
    project_service::trash_for_viewer(db, &kept, &viewer, None).await.unwrap();
    auth_service::logout_user(&env.state).await.unwrap();
    let guest = env.state.viewer().await;
    assert!(project_service::list_trash_for_viewer(db, &guest).await.unwrap().is_empty());
    assert!(project_service::restore_for_viewer(db, &kept, &guest).await.is_err());
}

#[tokio::test]
async fn public_project_purge_needs_explicit_confirmation() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Partagé", "Texte commun").await;
    let guest = env.state.viewer().await;
    let db = &env.state.app_db;

    // Mise à la corbeille : refusée sans le nom du projet, qui reste en place.
    for typed in [None, Some(""), Some("Autre")] {
        let refused = project_service::trash_for_viewer(db, &id, &guest, typed).await.unwrap_err();
        assert_eq!(refused.key, Some("project.trashPublicConfirm"));
        assert!(project_service::find_for_viewer(db, &id, &guest).await.unwrap().is_some());
    }
    project_service::trash_for_viewer(db, &id, &guest, Some(" partagé ")).await.unwrap();

    // Effacement sans confirmation : refusé, le projet reste dans la corbeille.
    let refused = project_service::purge_for_viewer(db, &id, &guest, false).await;
    assert!(refused.is_err());
    assert_eq!(project_service::list_trash_for_viewer(db, &guest).await.unwrap().len(), 1);

    // Confirmé : effacé.
    project_service::purge_for_viewer(db, &id, &guest, true).await.unwrap();
    assert!(project_service::list_trash_for_viewer(db, &guest).await.unwrap().is_empty());
}

#[test]
fn project_name_confirmation_ignores_case_and_outer_spaces() {
    assert!(project_service::name_confirmed("La Rose de lune", Some("  la rose DE LUNE ")));
    assert!(!project_service::name_confirmed("La Rose de lune", Some("La Rose")));
    assert!(!project_service::name_confirmed("La Rose de lune", None));
    assert!(!project_service::name_confirmed("   ", Some("")));
}

#[tokio::test]
async fn projects_older_than_thirty_days_in_trash_are_purged() {
    let env = env().await;
    let public_id = create_public_project_with_text(&env, "Ancien", "Vieux texte").await;
    let recent_id = create_public_project_with_text(&env, "Récent", "Texte récent").await;
    let guest = env.state.viewer().await;
    let db = &env.state.app_db;

    project_service::trash_for_viewer(db, &public_id, &guest, Some("Ancien")).await.unwrap();
    project_service::trash_for_viewer(db, &recent_id, &guest, Some("Récent")).await.unwrap();

    // Le premier a été supprimé il y a 31 jours.
    let old = (chrono::Utc::now() - chrono::Duration::days(31)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    sqlx::query("UPDATE projects SET deleted_at = ? WHERE id = ?")
        .bind(&old)
        .bind(&public_id)
        .execute(db)
        .await
        .unwrap();

    crate::commands::projects::purge_expired_projects(&env.state).await;

    let trash = project_service::list_trash_for_viewer(db, &guest).await.unwrap();
    assert_eq!(trash.len(), 1);
    assert_eq!(trash[0].id, recent_id);
    assert!(!db_path(&env, &public_id).exists());
}

/// Régression (audit du 26/11, point 3.2) : un projet expiré mais restauré
/// juste avant la purge n'est pas effacé, et son dossier reste en place.
/// Seuls les identifiants réellement supprimés par la requête (`RETURNING`)
/// voient leur dossier supprimé.
#[tokio::test]
async fn project_restored_before_the_purge_keeps_its_folder() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Sauvé", "Texte à garder").await;
    let guest = env.state.viewer().await;
    let db = &env.state.app_db;

    project_service::trash_for_viewer(db, &id, &guest, Some("Sauvé")).await.unwrap();
    let old = (chrono::Utc::now() - chrono::Duration::days(31)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    sqlx::query("UPDATE projects SET deleted_at = ? WHERE id = ?").bind(&old).bind(&id).execute(db).await.unwrap();

    // Restauré entre l'expiration et la purge.
    project_service::restore_for_viewer(db, &id, &guest).await.unwrap();
    crate::commands::projects::purge_expired_projects(&env.state).await;

    let projects = project_service::list_for_viewer(db, &guest).await.unwrap();
    assert!(projects.iter().any(|p| p.id == id));
    assert!(db_path(&env, &id).exists());
}

#[tokio::test]
async fn user_can_delete_own_account_with_projects() {
    let env = env().await;
    register_alice(&env).await;

    login(&env, "alice", "plume-violette-1").await;
    let kept = create_project_with_text(&env, "Projet d'Alice", "Texte").await;
    let trashed = create_project_with_text(&env, "Dans la corbeille", "Texte").await;
    let viewer = env.state.viewer().await;
    project_service::trash_for_viewer(&env.state.app_db, &trashed, &viewer, None).await.unwrap();

    // Mauvais mot de passe : rien n'est supprimé.
    assert!(auth_service::delete_own_account(&env.state, "mauvais1").await.is_err());
    assert!(env.state.current_user().await.is_some());

    let ids = auth_service::delete_own_account(&env.state, "plume-violette-1").await.unwrap();
    assert_eq!(ids.len(), 2);
    assert!(ids.contains(&kept) && ids.contains(&trashed));
    assert!(env.state.current_user().await.is_none());

    for id in &ids {
        project_storage::delete_storage(&env.state, id).await;
        assert!(!db_path(&env, id).exists());
    }

    // Le compte n'existe plus : connexion impossible.
    assert!(auth_service::login_user(&env.state, "alice", "plume-violette-1").await.is_err());
}

#[tokio::test]
async fn email_recovery_keeps_the_projects() {
    let env = env().await;
    register_alice(&env).await;

    // Activée juste après l'inscription, sans session (mot de passe vérifié).
    let escrow = auth_service::enable_email_recovery(&env.state, "alice", "plume-violette-1").await.unwrap();
    assert!(auth_service::enable_email_recovery(&env.state, "alice", "mauvais123").await.is_err());
    // Secret déposé sur le serveur : le verrou en attente devient actif.
    auth_service::confirm_email_recovery(&env.state, &escrow.user_id, &escrow.secret).await.unwrap();

    login(&env, "alice", "plume-violette-1").await;
    assert!(auth_service::has_email_recovery(&env.state).await.unwrap());
    let id = create_project_with_text(&env, "Projet", "Gardé par e-mail").await;
    auth_service::logout_user(&env.state).await.unwrap();

    // Un secret étranger (autre compte sur la même adresse) est ignoré.
    let other = crate::security::crypto::SecretKey::generate().to_base64().to_string();
    let secrets = vec![other.clone(), escrow.secret.to_string()];

    auth_service::recover_with_email(&env.state, "alice", &secrets, "encre-sepia-123").await.unwrap();
    login(&env, "alice", "encre-sepia-123").await;
    assert_eq!(read_text(&env, &id).await, "Gardé par e-mail");

    // Désactivée : le secret du serveur n'ouvre plus rien.
    auth_service::disable_email_recovery(&env.state).await.unwrap();
    auth_service::logout_user(&env.state).await.unwrap();
    let error = auth_service::recover_with_email(&env.state, "alice", &secrets, "encre-noire-123").await.unwrap_err();
    assert_eq!(error.key, Some("emailRecovery.invalid"));

    // Mauvais secrets seulement : refusé, mot de passe inchangé.
    let error = auth_service::recover_with_email(&env.state, "alice", &[other], "encre-noire-123").await.unwrap_err();
    assert_eq!(error.key, Some("emailRecovery.invalid"));
    login(&env, "alice", "encre-sepia-123").await;
}

#[tokio::test]
async fn first_account_is_a_plain_user_and_anyone_can_register() {
    let env = env().await;

    // Inscription possible sans configuration préalable : pas d'administrateur.
    let created = auth_service::register_user(&env.state.app_db, "bea", "plume-violette-1", None).await.unwrap();
    assert_eq!(created.user.role, Role::User);

    // Le premier compte n'est plus possible une fois un compte créé.
    assert!(auth_service::setup_first_account(&env.state.app_db, "autre", "plume-violette-1", None).await.is_err());
}

// ----------------------------------------------------------------------------
// Copies de sécurité automatiques
// ----------------------------------------------------------------------------

use crate::services::backup_service;
use std::time::Duration;

/// Lit le synopsis d'une copie de sécurité, ouverte en lecture seule avec
/// la clé donnée ; `None` si elle ne s'ouvre pas.
async fn read_backup_text(path: &std::path::Path, key: &crate::security::crypto::SecretKey) -> Option<String> {
    use sqlx::{ConnectOptions, Connection};

    let mut conn = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(path)
        .pragma("key", key.sqlcipher_pragma().to_string())
        .read_only(true)
        .connect()
        .await
        .ok()?;
    let text = sqlx::query_scalar::<_, String>("SELECT content FROM synopsis WHERE id = 'default'")
        .fetch_one(&mut conn)
        .await
        .ok();
    let _ = conn.close().await;
    text
}

async fn project_key(env: &TestEnv, project_id: &str) -> crate::security::crypto::SecretKey {
    let viewer = env.state.viewer().await;
    let project =
        project_service::find_stored_for_viewer(&env.state.app_db, project_id, &viewer).await.unwrap().unwrap();
    project_service::project_key_for_viewer(&project, &viewer).unwrap()
}

#[tokio::test]
async fn backup_is_encrypted_verified_and_holds_the_project() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Copié", "Texte à protéger").await;
    let viewer = env.state.viewer().await;

    let backup = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    let path = backup_service::backup_dir(&env.dir, &id).unwrap().join(&backup.file_name);

    // Chiffrée : ni en-tête SQLite en clair, ni ouverture avec une autre clé.
    assert!(!project_db::is_plaintext_sqlite(&path));
    let other = crate::security::crypto::SecretKey::generate();
    assert!(!project_db::opens_with_key(&path, &other).await);

    // Avec la clé du projet : le contenu est là, et la copie passe la vérification.
    let key = project_key(&env, &id).await;
    assert_eq!(read_backup_text(&path, &key).await.as_deref(), Some("Texte à protéger"));
    backup_service::verify_backup(&path, &key).await.unwrap();

    let listed = backup_service::list_backups(&env.dir, &id).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].file_name, backup.file_name);
    // Aucun reste de copie inachevée, et jamais l'ancien dossier en clair.
    assert_eq!(std::fs::read_dir(backup_service::backup_dir(&env.dir, &id).unwrap()).unwrap().count(), 1);
    assert!(!env.dir.join("sauvegardes").exists());
}

#[tokio::test]
async fn damaged_backup_fails_verification() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Abîmé", "Texte").await;
    let key = project_key(&env, &id).await;

    let path = env.dir.join("abimee.db");
    std::fs::write(&path, vec![7u8; 8192]).unwrap();
    assert!(backup_service::verify_backup(&path, &key).await.is_err());
}

#[tokio::test]
async fn only_the_latest_backups_are_kept() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Souvent copié", "Texte").await;
    let viewer = env.state.viewer().await;

    let mut names = Vec::new();
    for _ in 0..backup_service::KEEP_BACKUPS + 2 {
        names.push(backup_service::backup_project(&env.state, &id, &viewer).await.unwrap().file_name);
        tokio::time::sleep(Duration::from_millis(5)).await;
    }

    let kept: Vec<String> =
        backup_service::list_backups(&env.dir, &id).unwrap().into_iter().map(|b| b.file_name).collect();
    assert_eq!(kept.len(), backup_service::KEEP_BACKUPS);
    // Les plus récentes, de la plus récente à la plus ancienne.
    let expected: Vec<String> = names.iter().rev().take(backup_service::KEEP_BACKUPS).cloned().collect();
    assert_eq!(kept, expected);
}

#[tokio::test]
async fn backup_settings_are_kept_and_checked() {
    let env = env().await;

    // Sans fichier : réglages par défaut.
    let defaults = backup_service::load_settings(&env.dir);
    assert_eq!(defaults, backup_service::BackupSettings::default());
    assert_eq!(defaults.interval(), Some(backup_service::BACKUP_INTERVAL));

    let settings = backup_service::BackupSettings { interval_minutes: 30, keep: 3 };
    backup_service::save_settings(&env.dir, settings).unwrap();
    assert_eq!(backup_service::load_settings(&env.dir), settings);

    // Copies régulières coupées.
    let off = backup_service::BackupSettings { interval_minutes: 0, keep: 3 };
    backup_service::save_settings(&env.dir, off).unwrap();
    assert_eq!(backup_service::load_settings(&env.dir).interval(), None);

    // Valeurs hors limites : refusées, l'ancien réglage reste.
    for bad in [
        backup_service::BackupSettings { interval_minutes: 1, keep: 3 },
        backup_service::BackupSettings { interval_minutes: 30, keep: 0 },
        backup_service::BackupSettings { interval_minutes: 30, keep: 500 },
    ] {
        let error = backup_service::save_settings(&env.dir, bad).unwrap_err();
        assert_eq!(error.key, Some("backup.invalidSettings"));
    }
    assert_eq!(backup_service::load_settings(&env.dir), off);

    // Fichier abîmé : réglages par défaut.
    std::fs::write(env.dir.join("reglages-copies.json"), b"{ pas du json").unwrap();
    assert_eq!(backup_service::load_settings(&env.dir), backup_service::BackupSettings::default());
}

#[tokio::test]
async fn the_number_of_kept_backups_follows_the_settings() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Peu de copies", "Texte").await;
    let viewer = env.state.viewer().await;
    backup_service::save_settings(&env.dir, backup_service::BackupSettings { interval_minutes: 60, keep: 2 }).unwrap();

    for _ in 0..4 {
        backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
        tokio::time::sleep(Duration::from_millis(5)).await;
    }

    assert_eq!(backup_service::list_backups(&env.dir, &id).unwrap().len(), 2);
}

#[tokio::test]
async fn a_backup_is_due_only_after_a_change() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Suivi", "Texte").await;
    let viewer = env.state.viewer().await;

    // Aucune copie : due.
    assert!(backup_service::backup_due(&env.state, &id, backup_service::BACKUP_INTERVAL).unwrap());
    backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();

    // Rien n'a changé : pas de nouvelle copie.
    assert!(!backup_service::backup_due(&env.state, &id, Duration::ZERO).unwrap());

    tokio::time::sleep(Duration::from_millis(50)).await;
    let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
    sqlx::query("UPDATE synopsis SET content = 'Nouveau texte' WHERE id = 'default'").execute(&pool).await.unwrap();

    // Modifié : due, mais pas avant l'écart minimal entre deux copies.
    assert!(backup_service::backup_due(&env.state, &id, Duration::ZERO).unwrap());
    assert!(!backup_service::backup_due(&env.state, &id, backup_service::BACKUP_INTERVAL).unwrap());

    // La copie automatique des projets ouverts reprend le nouveau texte.
    backup_service::backup_open_projects(&env.state, Duration::ZERO).await;
    let backups = backup_service::list_backups(&env.dir, &id).unwrap();
    assert_eq!(backups.len(), 2);
    let latest = backup_service::backup_dir(&env.dir, &id).unwrap().join(&backups[0].file_name);
    let key = project_key(&env, &id).await;
    assert_eq!(read_backup_text(&latest, &key).await.as_deref(), Some("Nouveau texte"));
}

#[tokio::test]
async fn logout_backs_up_the_open_private_projects() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Roman d'Alice", "Chapitre secret").await;
    let key = project_key(&env, &id).await;

    auth_service::logout_user(&env.state).await.unwrap();

    let backups = backup_service::list_backups(&env.dir, &id).unwrap();
    assert_eq!(backups.len(), 1);
    let path = backup_service::backup_dir(&env.dir, &id).unwrap().join(&backups[0].file_name);
    assert_eq!(read_backup_text(&path, &key).await.as_deref(), Some("Chapitre secret"));

    // Sans session, un projet privé ne peut pas être copié.
    let guest = env.state.viewer().await;
    assert!(backup_service::backup_project(&env.state, &id, &guest).await.is_err());
}

#[tokio::test]
async fn deleting_a_project_deletes_its_backups() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Effacé", "Texte").await;
    let viewer = env.state.viewer().await;
    backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    assert!(backup_service::backup_dir(&env.dir, &id).unwrap().exists());

    project_storage::delete_storage(&env.state, &id).await;

    assert!(!backup_service::backup_dir(&env.dir, &id).unwrap().exists());
}

#[tokio::test]
async fn unfinished_backups_are_cleaned_at_startup() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Interrompu", "Texte").await;
    let dir = backup_service::backup_dir(&env.dir, &id).unwrap();
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("2026-12-07T10-00-00.000Z.db.partial"), b"inachevee").unwrap();

    backup_service::clean_partial_backups(&env.dir);

    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
}

// ----------------------------------------------------------------------------
// Fermeture de la session pour inactivité (moteur)
// ----------------------------------------------------------------------------

use crate::state::IDLE_GRACE;
use std::time::Instant;

#[tokio::test]
async fn the_engine_closes_an_idle_session_by_itself() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Roman d'Alice", "Texte").await;
    let limit = Duration::from_secs(5 * 60);
    env.state.set_idle_limit(Some(limit));
    let start = Instant::now();

    // Avant le délai et la marge laissée à l'interface : rien ne se passe.
    assert!(!auth_service::expire_idle_session(&env.state, start + limit).await);
    assert!(env.state.session_open().await);

    // Au-delà : clé effacée, projets fermés, une dernière copie de sécurité.
    assert!(auth_service::expire_idle_session(&env.state, start + limit + IDLE_GRACE + Duration::from_secs(1)).await);
    assert!(!env.state.session_open().await);
    assert!(env.state.require_account_key().await.is_err());
    assert!(env.state.project_pools.lock().await.is_empty());
    assert_eq!(backup_service::list_backups(&env.dir, &id).unwrap().len(), 1);

    // Déjà fermée : plus rien à fermer.
    assert!(!auth_service::expire_idle_session(&env.state, start + Duration::from_secs(24 * 3600)).await);
}

#[tokio::test]
async fn a_gesture_pushes_the_idle_closing_back() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let limit = Duration::from_secs(60);
    env.state.set_idle_limit(Some(limit));

    tokio::time::sleep(Duration::from_millis(20)).await;
    let before_touch = Instant::now();
    env.state.touch_activity();

    // Compté depuis le dernier geste, pas depuis le réglage.
    let almost = before_touch + limit + IDLE_GRACE;
    assert!(!auth_service::expire_idle_session(&env.state, almost).await);
    assert!(env.state.session_open().await);
}

#[tokio::test]
async fn never_means_the_session_is_not_closed_for_inactivity() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    env.state.set_idle_limit(None);

    assert!(!auth_service::expire_idle_session(&env.state, Instant::now() + Duration::from_secs(7 * 24 * 3600)).await);
    assert!(env.state.session_open().await);
}

#[tokio::test]
async fn the_default_idle_limit_is_fifteen_minutes() {
    let env = env().await;
    assert_eq!(env.state.idle_state().limit, Some(crate::state::DEFAULT_IDLE_LIMIT));
    assert_eq!(crate::state::DEFAULT_IDLE_LIMIT, Duration::from_secs(15 * 60));
    // Sans session, rien à fermer.
    assert!(!auth_service::expire_idle_session(&env.state, Instant::now() + Duration::from_secs(3600)).await);
}

#[tokio::test]
async fn a_project_behind_on_migrations_is_backed_up_first() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Ancienne version", "Texte d'avant").await;
    let key = project_key(&env, &id).await;

    // Comme une base créée par une version précédente de GANIS : la
    // dernière migration n'y est pas encore appliquée.
    let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
    let latest: i64 = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations").fetch_one(&pool).await.unwrap();
    sqlx::query("DELETE FROM _sqlx_migrations WHERE version = ?").bind(latest).execute(&pool).await.unwrap();
    project_storage::close_pool(&env.state, &id).await;

    // Réouverture : copie d'abord (que la migration réussisse ou non).
    let _ = project_storage::pool_for_request(&env.state, &id).await;

    let backups = backup_service::list_backups(&env.dir, &id).unwrap();
    let before = backups.iter().find(|b| b.file_name.contains("avant-migration")).expect("copie avant migration");
    let path = backup_service::backup_dir(&env.dir, &id).unwrap().join(&before.file_name);
    backup_service::verify_backup(&path, &key).await.unwrap();
    assert_eq!(read_backup_text(&path, &key).await.as_deref(), Some("Texte d'avant"));
}

#[tokio::test]
async fn an_up_to_date_project_is_not_backed_up_on_opening() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "À jour", "Texte").await;
    project_storage::close_pool(&env.state, &id).await;
    project_storage::pool_for_request(&env.state, &id).await.unwrap();

    assert!(backup_service::list_backups(&env.dir, &id).unwrap().is_empty());
}

async fn set_text(env: &TestEnv, id: &str, text: &str) {
    let pool = project_storage::pool_for_request(&env.state, id).await.unwrap();
    sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&pool).await.unwrap();
}

async fn current_text(env: &TestEnv, id: &str) -> String {
    let pool = project_storage::pool_for_request(&env.state, id).await.unwrap();
    sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap()
}

#[tokio::test]
async fn restoring_a_backup_brings_back_its_content_and_keeps_the_current_state() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Restauré", "Version 1").await;
    let viewer = env.state.viewer().await;
    let first = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();

    set_text(&env, &id, "Version 2").await;
    let safety = backup_service::restore_backup(&env.state, &id, &first.file_name, &viewer).await.unwrap().unwrap();

    // Le projet est revenu à la version 1…
    assert_eq!(current_text(&env, &id).await, "Version 1");
    // … et la version 2 est gardée dans une copie, restaurable à son tour.
    let key = project_key(&env, &id).await;
    let safety_path = backup_service::backup_dir(&env.dir, &id).unwrap().join(&safety.file_name);
    assert_eq!(read_backup_text(&safety_path, &key).await.as_deref(), Some("Version 2"));
    backup_service::restore_backup(&env.state, &id, &safety.file_name, &viewer).await.unwrap();
    assert_eq!(current_text(&env, &id).await, "Version 2");
}

#[tokio::test]
async fn the_oldest_backup_can_still_be_restored() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Plein", "La plus ancienne").await;
    let viewer = env.state.viewer().await;

    let oldest = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    set_text(&env, &id, "Plus récent").await;
    for _ in 1..backup_service::KEEP_BACKUPS {
        tokio::time::sleep(Duration::from_millis(5)).await;
        backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    }
    assert_eq!(backup_service::list_backups(&env.dir, &id).unwrap().len(), backup_service::KEEP_BACKUPS);

    // La copie de l'état actuel ne doit pas effacer la copie à restaurer.
    backup_service::restore_backup(&env.state, &id, &oldest.file_name, &viewer).await.unwrap();
    assert_eq!(current_text(&env, &id).await, "La plus ancienne");
}

#[tokio::test]
async fn only_listed_backups_can_be_restored() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Protégé", "Texte").await;
    let viewer = env.state.viewer().await;
    backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();

    for name in [r"..\..\app.db", "../app.db", "inconnue.db", ""] {
        assert!(backup_service::restore_backup(&env.state, &id, name, &viewer).await.is_err());
    }
    assert_eq!(current_text(&env, &id).await, "Texte");
}

#[tokio::test]
async fn a_backup_made_with_another_key_is_refused_without_touching_the_project() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Autre clé", "Texte actuel").await;
    let viewer = env.state.viewer().await;

    // Copie chiffrée avec une autre clé (comme avant un changement de visibilité).
    let dir = backup_service::backup_dir(&env.dir, &id).unwrap();
    std::fs::create_dir_all(&dir).unwrap();
    let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
    let other = crate::security::crypto::SecretKey::generate();
    project_db::export_encrypted(&pool, &dir.join("2026-01-01T00-00-00.000Z.db"), &other).await.unwrap();

    assert!(backup_service::restore_backup(&env.state, &id, "2026-01-01T00-00-00.000Z.db", &viewer).await.is_err());
    assert_eq!(current_text(&env, &id).await, "Texte actuel");
}

#[tokio::test]
async fn an_interrupted_restore_is_finished_at_the_next_opening() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Interrompu", "Avant").await;
    let viewer = env.state.viewer().await;
    let copy = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    set_text(&env, &id, "Après").await;
    project_storage::close_pool(&env.state, &id).await;

    // Arrêt pendant la restauration : ancienne base effacée, copie prête.
    let dir = project_storage::project_dir(&env.state, &id).unwrap();
    std::fs::copy(
        backup_service::backup_dir(&env.dir, &id).unwrap().join(&copy.file_name),
        dir.join("project.db.restoring"),
    )
    .unwrap();
    for suffix in ["", "-wal", "-shm"] {
        // Fichier absent (-wal, -shm) : rien à faire ; encore ouvert : réessayé.
        let path = dir.join(format!("project.db{suffix}"));
        for _ in 0..10 {
            let _ = project_storage::retry_locked(|| std::fs::remove_file(&path));
            if !path.exists() {
                break;
            }
        }
        assert!(!path.exists(), "{} encore verrouillé", path.display());
    }

    assert_eq!(current_text(&env, &id).await, "Avant");
    assert!(!dir.join("project.db.restoring").exists());
}

// ----------------------------------------------------------------------------
// Restauration d'un projet dont la base est abîmée ou a disparu
// ----------------------------------------------------------------------------

/// Projet public avec un texte assez long pour occuper plusieurs pages, sa
/// copie de sécurité, et sa base refermée. Rend l'identifiant, le nom de la
/// copie et le chemin de la base.
async fn project_with_copy(env: &TestEnv) -> (String, String, std::path::PathBuf) {
    let id = create_public_project_with_text(env, "Abîmé", &long_text()).await;
    let viewer = env.state.viewer().await;
    let copy = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    // Fermer reporte le journal WAL dans la base.
    project_storage::close_pool(&env.state, &id).await;
    let db = project_storage::project_dir(&env.state, &id).unwrap().join("project.db");
    (id, copy.file_name, db)
}

fn long_text() -> String {
    "Le chapitre que personne ne veut perdre. ".repeat(2_000)
}

/// Écrase une partie de la base avec des octets sans signification.
fn damage(db: &std::path::Path, from: u64, len: usize) {
    use std::io::{Seek, SeekFrom, Write};
    let mut file = std::fs::OpenOptions::new().write(true).open(db).unwrap();
    file.seek(SeekFrom::Start(from)).unwrap();
    file.write_all(&vec![0xA5u8; len]).unwrap();
}

/// Restaure un projet dont la base ne peut pas être copiée d'abord.
async fn restore(env: &TestEnv, id: &str, copy: &str) {
    let viewer = env.state.viewer().await;
    let safety = backup_service::restore_backup(&env.state, id, copy, &viewer).await.unwrap();
    assert!(safety.is_none());
}

/// Fichiers mis de côté par une restauration.
fn set_aside(db: &std::path::Path) -> Vec<std::path::PathBuf> {
    std::fs::read_dir(db.parent().unwrap())
        .unwrap()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.file_name().unwrap().to_string_lossy().starts_with("project.db.illisible-"))
        .collect()
}

#[tokio::test]
async fn a_backup_can_be_restored_when_the_database_is_unreadable() {
    let env = env().await;
    let (id, copy, db) = project_with_copy(&env).await;
    damage(&db, 0, 4096);
    let damaged = std::fs::read(&db).unwrap();
    // L'interface propose alors une copie, au lieu d'une erreur générale.
    let error = project_storage::pool_for_request(&env.state, &id).await.unwrap_err();
    assert_eq!(error.key, Some("project.dataUnreadable"));

    restore(&env, &id, &copy).await;

    assert_eq!(current_text(&env, &id).await, long_text());
    // La base illisible n'est pas effacée : elle est mise de côté, intacte.
    let kept = set_aside(&db);
    assert_eq!(kept.len(), 1);
    assert_eq!(std::fs::read(&kept[0]).unwrap(), damaged);
}

#[tokio::test]
async fn a_backup_can_be_restored_when_the_middle_of_the_database_is_damaged() {
    let env = env().await;
    let (id, copy, db) = project_with_copy(&env).await;
    // Tout sauf la première page : la base s'ouvre peut-être, mais ne se lit plus.
    let size = std::fs::metadata(&db).unwrap().len();
    damage(&db, 4096, (size - 4096) as usize);

    restore(&env, &id, &copy).await;

    assert_eq!(current_text(&env, &id).await, long_text());
    assert_eq!(set_aside(&db).len(), 1);
}

#[tokio::test]
async fn a_backup_can_be_restored_when_the_database_is_gone() {
    let env = env().await;
    let (id, copy, db) = project_with_copy(&env).await;
    std::fs::remove_file(&db).unwrap();
    restore(&env, &id, &copy).await;
    assert_eq!(current_text(&env, &id).await, long_text());

    // Même quand tout le dossier du projet a disparu.
    project_storage::close_pool(&env.state, &id).await;
    crate::utils::remove_dir_eventually(db.parent().unwrap()).await;
    assert!(!db.exists());
    restore(&env, &id, &copy).await;
    assert_eq!(current_text(&env, &id).await, long_text());
}

#[tokio::test]
async fn an_emptied_database_is_reported_and_can_be_restored() {
    let env = env().await;
    let (id, copy, db) = project_with_copy(&env).await;
    // Fichier vidé, comme après une coupure de courant.
    std::fs::write(&db, b"").unwrap();

    // Signalé, au lieu d'ouvrir un projet vide qui masquerait la perte.
    let error = project_storage::pool_for_request(&env.state, &id).await.unwrap_err();
    assert_eq!(error.key, Some("project.dataMissing"));

    restore(&env, &id, &copy).await;
    assert_eq!(current_text(&env, &id).await, long_text());
}

#[tokio::test]
async fn a_private_project_can_be_restored_when_its_database_is_unreadable() {
    let env = env().await;
    register_alice(&env).await;
    login(&env, "alice", "plume-violette-1").await;
    let id = create_project_with_text(&env, "Roman d'Alice", "Chapitre secret").await;
    let viewer = env.state.viewer().await;
    let copy = backup_service::backup_project(&env.state, &id, &viewer).await.unwrap();
    project_storage::close_pool(&env.state, &id).await;
    damage(&project_storage::project_dir(&env.state, &id).unwrap().join("project.db"), 0, 4096);

    restore(&env, &id, &copy.file_name).await;

    assert_eq!(current_text(&env, &id).await, "Chapitre secret");
}

#[tokio::test]
async fn a_healthy_database_is_never_replaced_without_a_copy_of_it() {
    let env = env().await;
    let (id, copy, db) = project_with_copy(&env).await;
    set_text(&env, &id, "Texte plus récent").await;
    // Base saine mais que cette version ne sait pas ouvrir (créée par une
    // version plus récente) : la copie préalable échoue.
    let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
    sqlx::query(
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) \
         VALUES (999999, 'future', 1, x'00', 0)",
    )
    .execute(&pool)
    .await
    .unwrap();
    project_storage::close_pool(&env.state, &id).await;
    // Saine : elle n'est pas annoncée comme abîmée.
    let error = project_storage::pool_for_request(&env.state, &id).await.unwrap_err();
    assert_ne!(error.key, Some("project.dataUnreadable"));

    let viewer = env.state.viewer().await;
    assert!(backup_service::restore_backup(&env.state, &id, &copy, &viewer).await.is_err());

    // Même contenu (les octets, eux, changent quand SQLite reporte son journal).
    let key = project_key(&env, &id).await;
    assert_eq!(project_db::damage_of(&db, &key).await.unwrap(), None);
    assert_eq!(read_backup_text(&db, &key).await.as_deref(), Some("Texte plus récent"));
    assert!(set_aside(&db).is_empty());
}

#[tokio::test]
async fn closing_a_project_really_closes_every_connection() {
    let env = env().await;
    let id = create_public_project_with_text(&env, "Refermé", "Texte").await;

    for round in 0..200 {
        let pool = project_storage::pool_for_request(&env.state, &id).await.unwrap();
        // Connexion rendue juste avant la fermeture, comme après une commande.
        let connection = pool.acquire().await.unwrap();
        drop(connection);
        tokio::task::yield_now().await;
        project_storage::close_pool(&env.state, &id).await;
        assert_eq!(pool.size(), 0, "connexion restée ouverte, essai {round}");
    }
}
