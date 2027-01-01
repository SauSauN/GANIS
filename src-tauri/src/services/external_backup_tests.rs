//! Copies externes de bout en bout : un projet privé copié dans un dossier,
//! puis retrouvé entier dans une seconde installation vide.

use super::*;
use crate::db::app_db::init_app_db;
use crate::models::project::ProjectType;
use crate::services::auth_service;

const PASSWORD: &str = "lanterne-bleue-7";
const TEXT: &str = "Il était une fois un phare — « seul », au bout du monde.";

/// Une installation de GANIS avec un compte connecté.
struct Install {
    state: AppState,
    dir: PathBuf,
}

impl Install {
    async fn new(username: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("ganis-external-{}", uuid::Uuid::new_v4()));
        let state = AppState::new(init_app_db(&dir).await.unwrap(), dir.clone());
        auth_service::setup_first_account(&state.app_db, username, "encre-grise-1234", None).await.unwrap();
        auth_service::login_user(&state, username, "encre-grise-1234").await.unwrap();
        Self { state, dir }
    }

    async fn project(&self, name: &str) -> String {
        let (user, key) = self.state.require_session().await.unwrap();
        let (project, project_key) =
            project_service::create_project(&self.state.app_db, &user.id, &key, name, "Secrète", ProjectType::Novel)
                .await
                .unwrap();
        project_storage::create_storage(&self.state, &project.id, &project_key).await.unwrap();
        self.write(&project.id, TEXT).await;
        project.id
    }

    async fn write(&self, id: &str, text: &str) {
        let pool = project_storage::pool_for_viewer(&self.state, id, &self.state.viewer().await).await.unwrap();
        sqlx::query("UPDATE synopsis SET content = ? WHERE id = 'default'").bind(text).execute(&pool).await.unwrap();
    }

    async fn read(&self, id: &str) -> String {
        let pool = project_storage::pool_for_viewer(&self.state, id, &self.state.viewer().await).await.unwrap();
        sqlx::query_scalar("SELECT content FROM synopsis WHERE id = 'default'").fetch_one(&pool).await.unwrap()
    }

    /// Active les copies dans un « disque externe » temporaire.
    async fn enable(&self) -> PathBuf {
        let disk = std::env::temp_dir().join(format!("ganis-disk-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&disk).unwrap();
        enable(&self.state, &disk, Zeroizing::new(PASSWORD.to_owned())).await.unwrap();
        disk
    }

    async fn status(&self) -> ExternalBackupStatus {
        status(&self.state).await.unwrap().unwrap()
    }

    async fn stage(&self, file: &Path, password: Option<&str>) -> AppResult<ganix_service::ImportPreview> {
        let user = self.state.require_user().await.unwrap();
        ganix_service::stage_import_reporting(
            &self.state.data_dir,
            &self.state.app_db,
            &user.id,
            file,
            password.map(|text| Zeroizing::new(text.to_owned())),
            &ganix_service::no_progress,
        )
        .await
    }

    async fn close(self) {
        self.state.close_session().await;
        crate::db::project_db::close_db(&self.state.app_db).await;
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn files(disk: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(disk.join(FOLDER_NAME))
        .unwrap()
        .flatten()
        .map(|entry| entry.file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

fn only_file(disk: &Path) -> PathBuf {
    let names = files(disk);
    assert_eq!(names.len(), 1, "{names:?}");
    disk.join(FOLDER_NAME).join(&names[0])
}

fn is_empty(dir: &Path) -> bool {
    std::fs::read_dir(dir).map(|mut entries| entries.next().is_none()).unwrap_or(true)
}

#[tokio::test]
async fn a_private_project_is_found_whole_in_another_empty_ganis() {
    let first = Install::new("alice").await;
    let id = first.project("Le Phare").await;
    let disk = first.enable().await;
    let report = copy_all(&first.state).await.unwrap();
    assert_eq!(report, ExternalBackupReport { copied: 1, ..Default::default() });

    // Rien de lisible dans le fichier ; aucun reste en clair dans GANIS.
    let file = only_file(&disk);
    let bytes = std::fs::read(&file).unwrap();
    for needle in ["Le Phare", "Secrète", "project.xml", "PK\u{3}\u{4}"] {
        assert!(!bytes.windows(needle.len()).any(|w| w == needle.as_bytes()), "{needle} en clair");
    }
    assert!(is_empty(&first.dir.join("tmp")));

    // L'ordinateur d'origine a disparu : dossier de données compris.
    first.close().await;

    let second = Install::new("autre").await;
    for (password, key) in [(None, "ganix.passwordRequired"), (Some("lanterne-bleue-8"), "ganix.wrongPassword")] {
        assert_eq!(second.stage(&file, password).await.unwrap_err().key, Some(key));
        assert!(is_empty(&second.dir.join("staging")), "essai raté : rien ne reste");
    }

    let preview = second.stage(&file, Some(PASSWORD)).await.unwrap();
    assert_eq!(preview.name, "Le Phare");
    assert_eq!(preview.size_bytes, bytes.len() as u64);
    assert!(!second.dir.join("staging").join(&preview.staging_id).join("unlocked.ganix").exists());

    let (user, key) = second.state.require_session().await.unwrap();
    let imported =
        ganix_service::confirm_import(&second.state, &user.id, &key, &preview.staging_id, Default::default())
            .await
            .unwrap()
            .project;
    assert_eq!((imported.id.as_str(), imported.description.as_str()), (id.as_str(), "Secrète"));
    assert_eq!(second.read(&imported.id).await, TEXT);

    second.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[tokio::test]
async fn copies_are_made_once_a_day_only_when_the_project_changed() {
    let app = Install::new("alice").await;
    let id = app.project("Roman").await;
    let now = Utc::now();
    let tomorrow = now + Duration::days(1);

    // Pas activées : rien ne se passe.
    copy_open_projects_at(&app.state, now).await.unwrap();
    let disk = app.enable().await;

    copy_open_projects_at(&app.state, now).await.unwrap();
    let first = only_file(&disk);
    app.write(&id, "Suite").await;
    copy_open_projects_at(&app.state, now).await.unwrap();
    assert_eq!(only_file(&disk), first, "déjà copié aujourd'hui");

    // Renommée comme une copie plus ancienne : la suivante s'y ajoute.
    let older = first.with_file_name(format!("Roman{}2020-01-01T00-00-00Z.ganix", marker(&id)));
    std::fs::rename(&first, &older).unwrap();
    copy_open_projects_at(&app.state, tomorrow).await.unwrap();
    assert_eq!(files(&disk).len(), 2);

    // Inchangé depuis : pas de nouvelle copie, ni automatique ni demandée.
    sqlx::query("UPDATE external_backup_projects SET last_copy_at = ?")
        .bind((now + Duration::hours(1)).to_rfc3339())
        .execute(&app.state.app_db)
        .await
        .unwrap();
    copy_open_projects_at(&app.state, now + Duration::days(3)).await.unwrap();
    assert_eq!(copy_all(&app.state).await.unwrap().unchanged, 1);
    assert_eq!(files(&disk).len(), 2);

    // Copies effacées du dossier : « Copier maintenant » en refait une.
    for name in files(&disk) {
        std::fs::remove_file(disk.join(FOLDER_NAME).join(name)).unwrap();
    }
    assert_eq!(copy_all(&app.state).await.unwrap().copied, 1);

    app.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[tokio::test]
async fn only_our_oldest_copies_are_removed() {
    let app = Install::new("alice").await;
    let id = app.project("Roman").await;
    let disk = app.enable().await;
    copy_all(&app.state).await.unwrap();
    let copy = only_file(&disk);
    let folder = disk.join(FOLDER_NAME);
    let named = |day: usize| folder.join(format!("Roman{}2020-01-0{day}T00-00-00Z.ganix", marker(&id)));

    for day in 2..=8 {
        std::fs::copy(&copy, named(day)).unwrap();
    }
    // À ne jamais toucher : nom de copie mais autre contenu, fichier
    // personnel, copie d'un autre mot de passe, copie d'un autre projet.
    std::fs::write(named(1), b"pas une copie").unwrap();
    std::fs::write(folder.join("photo.jpg"), b"photo").unwrap();
    std::fs::copy(&copy, folder.join("Roman final.ganix")).unwrap();
    std::fs::copy(&copy, folder.join("Autre (00000000) 2020-01-01T00-00-00Z.ganix")).unwrap();
    // Reste d'une copie interrompue.
    std::fs::write(folder.join(format!("Roman{}2020-01-01T00-00-00Z.ganix.part", marker(&id))), b"x").unwrap();

    // Modification marquée après la dernière copie, même à l'horloge près.
    std::thread::sleep(std::time::Duration::from_millis(1100));
    app.write(&id, "Suite").await;
    copy_all(&app.state).await.unwrap();

    let names = files(&disk);
    let config = current(&app.state).await.unwrap().unwrap();
    assert_eq!(copies_of(&config, &id).len(), KEEP);
    assert!(named(8).exists() && !named(5).exists(), "les plus récentes restent : {names:?}");
    for kept in ["photo.jpg", "Roman final.ganix", "Autre (00000000) 2020-01-01T00-00-00Z.ganix"] {
        assert!(names.iter().any(|name| name == kept), "{kept} effacé");
    }
    assert!(named(1).exists());
    assert!(!names.iter().any(|name| name.ends_with(".part")));

    // Nouveau mot de passe : les anciennes copies ne sont plus triées.
    enable(&app.state, &folder, Zeroizing::new("autre-lanterne-9".to_owned())).await.unwrap();
    assert_eq!(app.status().await.folder, folder.to_string_lossy(), "pas de dossier imbriqué");
    // Le nom d'une copie est à la seconde près : la suivante a le sien.
    std::thread::sleep(std::time::Duration::from_millis(1100));
    copy_all(&app.state).await.unwrap();
    assert_eq!(files(&disk).len(), names.len() + 1);

    app.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[tokio::test]
async fn an_unplugged_disk_never_stops_the_work_and_is_reported_after_a_week() {
    let app = Install::new("alice").await;
    let id = app.project("Roman").await;
    let disk = app.enable().await;
    let folder = disk.join(FOLDER_NAME);
    let away = disk.join("parti");
    std::fs::rename(&folder, &away).unwrap();

    let now = Utc::now();
    copy_open_projects_at(&app.state, now - Duration::days(6)).await.unwrap();
    copy_open_projects_at(&app.state, now).await.unwrap();
    let status = app.status().await;
    assert!(!status.available && status.pending && !status.overdue);
    assert!(!folder.exists(), "rien n'est recréé ailleurs");
    assert_eq!(copy_all(&app.state).await.unwrap_err().key, Some("externalBackup.unavailable"));
    app.write(&id, "Le travail continue").await;

    sqlx::query("UPDATE external_backup_projects SET pending_since = ?")
        .bind((now - Duration::days(7)).to_rfc3339())
        .execute(&app.state.app_db)
        .await
        .unwrap();
    assert!(app.status().await.overdue);

    // Disque rebranché : la copie se fait à la minute suivante.
    std::fs::rename(&away, &folder).unwrap();
    copy_open_projects_at(&app.state, now).await.unwrap();
    let status = app.status().await;
    assert!(status.available && !status.pending && !status.overdue && status.last_copy_at.is_some());
    assert_eq!(files(&disk).len(), 1);

    app.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[tokio::test]
async fn a_failed_copy_leaves_nothing_and_keeps_the_previous_ones() {
    let app = Install::new("alice").await;
    let id = app.project("Roman").await;
    let disk = app.enable().await;
    copy_all(&app.state).await.unwrap();
    let copy = only_file(&disk);

    // Écriture impossible (comme un disque plein) : un dossier occupe la
    // place du fichier temporaire de chaque seconde à venir.
    app.write(&id, "Suite").await;
    let folder = disk.join(FOLDER_NAME);
    let project =
        project_service::find_for_viewer(&app.state.app_db, &id, &app.state.viewer().await).await.unwrap().unwrap();
    // Une seule lecture de l'heure : relue à chaque tour, elle pouvait sauter
    // une seconde, et la copie tombait dans ce trou.
    let now = Utc::now();
    for second in 0..600 {
        let name = file_name(&project, now + Duration::seconds(second));
        std::fs::create_dir_all(folder.join(format!("{name}.part"))).unwrap();
    }

    let report = copy_all(&app.state).await.unwrap();
    assert_eq!((report.copied, report.failed), (0, vec!["Roman".to_owned()]));
    assert!(app.status().await.pending);
    assert!(copy.exists());
    assert_eq!(files(&disk).iter().filter(|name| name.ends_with(".ganix")).count(), 1);
    assert!(is_empty(&app.dir.join("tmp")), "aucune version en clair ne reste");

    // Échec tout récent : pas de nouvel essai chaque minute.
    let row = ProjectRow { last_copy_at: None, failed_at: Some(Utc::now().to_rfc3339()) };
    assert!(!due(&row, true, Utc::now()));
    assert!(due(&row, true, Utc::now() + Duration::minutes(RETRY_MINUTES + 1)));

    app.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[tokio::test]
async fn the_setting_belongs_to_the_account_and_hides_its_secrets() {
    let app = Install::new("alice").await;
    app.project("Roman").await;

    // Mot de passe faible, dossier de GANIS lui-même : refusés.
    let try_enable = |path: PathBuf, password: &str| {
        let password = Zeroizing::new(password.to_owned());
        let state = &app.state;
        async move { enable(state, &path, password).await.unwrap_err().key }
    };
    assert_eq!(try_enable(std::env::temp_dir(), "court1").await, Some("auth.passwordTooShort"));
    assert_eq!(try_enable(app.dir.clone(), PASSWORD).await, Some("externalBackup.insideData"));
    assert_eq!(try_enable(app.dir.join("absent"), PASSWORD).await, Some("externalBackup.unavailable"));
    assert!(status(&app.state).await.unwrap().is_none());

    let disk = app.enable().await;
    let folder = app.status().await.folder;
    let (sealed, key): (String, String) = sqlx::query_as("SELECT folder_sealed, key_sealed FROM external_backups")
        .fetch_one(&app.state.app_db)
        .await
        .unwrap();
    assert!(!sealed.contains(&folder) && !key.contains(PASSWORD));

    // Un autre compte de l'ordinateur ne les voit pas et ne copie rien.
    auth_service::register_user(&app.state.app_db, "bob", "plume-violette-1", None).await.unwrap();
    auth_service::logout_user(&app.state).await.unwrap();
    assert!(status(&app.state).await.is_err(), "sans compte");
    copy_open_projects_at(&app.state, Utc::now()).await.unwrap();
    auth_service::login_user(&app.state, "bob", "plume-violette-1").await.unwrap();
    assert!(status(&app.state).await.unwrap().is_none());
    copy_open_projects_at(&app.state, Utc::now()).await.unwrap();
    assert!(files(&disk).is_empty());

    // De retour chez Alice : toujours là, puis arrêtées sans rien effacer.
    auth_service::logout_user(&app.state).await.unwrap();
    auth_service::login_user(&app.state, "alice", "encre-grise-1234").await.unwrap();
    copy_all(&app.state).await.unwrap();
    disable(&app.state).await.unwrap();
    assert!(status(&app.state).await.unwrap().is_none());
    assert_eq!(files(&disk).len(), 1);

    // Compte supprimé : plus aucune trace du réglage.
    enable(&app.state, &disk, Zeroizing::new(PASSWORD.to_owned())).await.unwrap();
    auth_service::delete_own_account(&app.state, "encre-grise-1234").await.unwrap();
    let left: i64 =
        sqlx::query_scalar("SELECT count(*) FROM external_backups").fetch_one(&app.state.app_db).await.unwrap();
    assert_eq!(left, 0);

    app.close().await;
    std::fs::remove_dir_all(disk).unwrap();
}

#[test]
fn copy_names_are_recognised_exactly() {
    let id = "1a2b3c4d-0000-4000-8000-000000000000";
    assert_eq!(stamp_in("A (b) (1a2b3c4d) 2026-12-25T10-11-12Z.ganix", id), Some("2026-12-25T10-11-12Z"));
    for name in [
        "A (1a2b3c4d) 2026-12-25T10-11-12Z.ganix.part",
        "A (1a2b3c4d) 2026-13-25T10-11-12Z.ganix",
        "A (1a2b3c4d) copie.ganix",
        "A (ffffffff) 2026-12-25T10-11-12Z.ganix",
        "A.ganix",
    ] {
        assert_eq!(stamp_in(name, id), None, "{name}");
    }
}
