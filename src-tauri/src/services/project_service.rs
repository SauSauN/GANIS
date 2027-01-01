//! Service de gestion des projets narratifs.
//!
//! Les métadonnées des projets sont stockées dans la base applicative.
//! Les données narratives détaillées restent dans la base SQLite propre
//! à chaque projet.
//!
//! Chaque requête filtre sur `owner_id` : un utilisateur ne peut jamais
//! lire ni modifier le projet d'un autre compte.
//!
//! # Chiffrement
//!
//! Le nom et la description sont chiffrés avec la clé du compte
//! (`name_sealed`, `description_sealed`) ; les colonnes en clair restent
//! vides. Chaque projet reçoit aussi sa propre clé, enfermée par la clé du
//! compte (`wrapped_key`), qui chiffre sa base (voir `project_storage`).
//!
//! Les fonctions publiques qui rendent un `Project` le rendent déchiffré.
//! Seul `find_stored` donne la ligne telle qu'elle est en base.
//!
//! # Projets publics
//!
//! Un projet public (créé sans connexion, ou rendu public par son
//! propriétaire) n'appartient à aucun compte : `owner_id` est NULL, nom et
//! description restent en clair, et sa clé est gardée en clair
//! (`public_key`). Les fonctions `*_for_viewer` donnent accès aux projets
//! selon la personne qui utilise l'application (voir `state::Viewer`) :
//! un invité n'atteint que les projets publics, un compte connecté ses
//! projets privés et les projets publics.

use crate::error::{AppError, AppResult, ErrorCode};
use crate::models::project::{Project, ProjectDamage, ProjectStatus, ProjectType, ProjectVisibility};
use crate::security::aad;
use crate::security::crypto::{self, SecretKey};
use crate::state::Viewer;
use sqlx::SqlitePool;
use uuid::Uuid;

const MAX_NAME_CHARS: usize = 200;
const MAX_DESCRIPTION_CHARS: usize = 5000;

/// Colonnes lues pour construire un `Project`.
const COLUMNS: &str = "id, name, description, project_type, status, \
    is_favorite, is_archived, created_at, updated_at, last_opened_at, \
    name_sealed, description_sealed, wrapped_key, visibility, public_key, deleted_at";

/// Condition d'accès d'un visiteur à un projet actif : public, ou
/// appartenant au compte connecté. Le paramètre vaut NULL pour un invité
/// (aucun projet privé ne correspond alors). Un projet dans la corbeille
/// n'est plus accessible (voir `TRASH_ACCESS`).
const VIEWER_ACCESS: &str = "(deleted_at IS NULL AND (visibility = 'public' OR owner_id = ?))";

/// Même condition, pour un projet dans la corbeille.
const TRASH_ACCESS: &str = "(deleted_at IS NOT NULL AND (visibility = 'public' OR owner_id = ?))";

/// Durée de conservation d'un projet dans la corbeille, en jours.
pub const PROJECT_TRASH_DAYS: i64 = 30;

/// Suffixe ajouté au nom d'un projet dupliqué.
const COPY_SUFFIX: &str = " (copie)";

/// Suffixe du nom d'un projet importé alors que l'utilisateur l'a déjà.
pub const IMPORT_SUFFIX: &str = " (importé)";

/// Longueur maximale d'un nom de projet (pour ajouter un suffixe).
pub const MAX_PROJECT_NAME_CHARS: usize = MAX_NAME_CHARS;

fn validate_name(name: &str) -> AppResult<()> {
    if name.is_empty() {
        return Err(AppError::validation("Le nom du projet ne peut pas être vide.").with_key("project.nameEmpty"));
    }

    if name.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::validation("Le nom du projet ne peut pas dépasser 200 caractères.")
            .with_key("project.nameTooLong"));
    }

    Ok(())
}

fn validate_description(description: &str) -> AppResult<()> {
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(AppError::validation("La description du projet ne peut pas dépasser 5000 caractères.")
            .with_key("project.descriptionTooLong"));
    }

    Ok(())
}

fn project_not_found() -> AppError {
    AppError::not_found("Projet non trouvé ou non autorisé.").with_key("project.notFound")
}

// ----------------------------------------------------------------------------
// Chiffrement des champs et de la clé du projet
// ----------------------------------------------------------------------------

/// Nom et description chiffrés, prêts à être écrits.
pub struct SealedText {
    pub name: String,
    pub description: String,
}

/// Chiffre le nom et la description d'un projet avec la clé du compte.
pub fn seal_text(account_key: &SecretKey, project_id: &str, name: &str, description: &str) -> AppResult<SealedText> {
    Ok(SealedText {
        name: crypto::seal_text(account_key, &aad::field("projects", "name", project_id), name)?,
        description: crypto::seal_text(account_key, &aad::field("projects", "description", project_id), description)?,
    })
}

/// Déchiffre le nom et la description d'un projet lu en base.
///
/// Un projet pas encore chiffré garde ses valeurs en clair.
pub fn reveal(mut project: Project, account_key: &SecretKey) -> AppResult<Project> {
    if let Some(sealed) = project.name_sealed.take() {
        project.name = crypto::open_text(account_key, &aad::field("projects", "name", &project.id), &sealed)?;
    }

    if let Some(sealed) = project.description_sealed.take() {
        project.description =
            crypto::open_text(account_key, &aad::field("projects", "description", &project.id), &sealed)?;
    }

    Ok(project)
}

/// Comme `reveal`, sans jamais écarter un projet abîmé : ce qui ne se
/// déchiffre plus est signalé dans `damage`, et un nom de remplacement est
/// donné (« Projet 1a2b3c4d »). Rien n'est écrit : la ligne reste telle
/// quelle tant que l'utilisateur ne la corrige pas.
fn reveal_marked(mut project: Project, account_key: &SecretKey) -> Project {
    let open = |field: &str, sealed: &str| {
        crypto::open_text(account_key, &aad::field("projects", field, &project.id), sealed)
            .inspect_err(|error| log_damage(&project.id, field, error))
            .ok()
    };
    let name = project.name_sealed.as_deref().map(|sealed| open("name", sealed));
    let description = project.description_sealed.as_deref().map(|sealed| open("description", sealed));

    if matches!(name, Some(None)) || matches!(description, Some(None)) {
        project.damage = Some(ProjectDamage::Details);
    }
    if let Some(name) = name {
        project.name = name.unwrap_or_else(|| replacement_name(&project.id));
    }
    if let Some(description) = description {
        project.description = description.unwrap_or_default();
    }
    if let Some(Err(error)) =
        project.wrapped_key.as_deref().map(|wrapped| unwrap_project_key(account_key, &project.id, wrapped))
    {
        log_damage(&project.id, "wrapped_key", &error);
        project.damage = Some(ProjectDamage::Key);
    }

    project.name_sealed = None;
    project.description_sealed = None;
    project
}

/// Nom affiché à la place d'un nom illisible.
fn replacement_name(project_id: &str) -> String {
    format!("Projet {}", project_id.chars().take(8).collect::<String>())
}

fn log_damage(project_id: &str, field: &str, error: &AppError) {
    tracing::error!(
        project = %project_id,
        field,
        error = %error,
        detail = error.detail().unwrap_or_default(),
        "Fiche de projet abîmée"
    );
}

fn key_unreadable(detail: impl std::fmt::Display) -> AppError {
    AppError::new(ErrorCode::Database, "La clé de ce projet est illisible : il ne peut pas s'ouvrir.")
        .with_key("project.keyUnreadable")
        .with_detail(detail)
}

/// Nom ou description (`column`) à écrire, chiffré. `None` : rien à changer,
/// la valeur enregistrée reste telle quelle, même illisible ; changer un
/// favori ne remplace donc jamais un nom. Une valeur encore en clair (projet
/// pas encore chiffré) est chiffrée au passage.
fn sealed_change(
    account_key: &SecretKey,
    project_id: &str,
    column: &str,
    stored: Option<&str>,
    clear: &str,
    given: Option<&str>,
) -> AppResult<Option<String>> {
    if given.is_none() && stored.is_some() {
        return Ok(None);
    }
    let text = given.unwrap_or(clear).trim();
    crypto::seal_text(account_key, &aad::field("projects", column, project_id), text).map(Some)
}

/// Enferme la clé d'un projet avec la clé du compte.
pub fn wrap_project_key(account_key: &SecretKey, project_id: &str, project_key: &SecretKey) -> AppResult<String> {
    crypto::wrap_key(account_key, &aad::project_key(project_id), project_key)
}

/// Ouvre la clé d'un projet. Un échec signale une donnée corrompue : la
/// clé du compte est forcément la bonne à ce stade.
pub fn unwrap_project_key(account_key: &SecretKey, project_id: &str, wrapped: &str) -> AppResult<SecretKey> {
    crypto::unwrap_key(account_key, &aad::project_key(project_id), wrapped)
        .map_err(key_unreadable)?
        .ok_or_else(|| key_unreadable("La clé enregistrée ne s'ouvre pas avec la clé du compte"))
}

// ----------------------------------------------------------------------------
// Création
// ----------------------------------------------------------------------------

/// Crée un nouveau projet appartenant à l'utilisateur indiqué.
///
/// Retourne le projet et sa clé, qui sert à créer sa base chiffrée.
pub async fn create_project(
    pool: &SqlitePool,
    owner_id: &str,
    account_key: &SecretKey,
    name: &str,
    description: &str,
    project_type: ProjectType,
) -> AppResult<(Project, SecretKey)> {
    let name = name.trim();
    let description = description.trim();

    validate_name(name)?;
    validate_description(description)?;

    insert_project(pool, owner_id, account_key, None, name, description, project_type, ProjectStatus::Preparing).await
}

/// Crée la ligne d'un projet importé (.ganix). `id` : identifiant à garder
/// (`None` : nouvel identifiant, quand celui du fichier est déjà pris).
#[allow(clippy::too_many_arguments)]
pub async fn create_imported_project(
    pool: &SqlitePool,
    owner_id: &str,
    account_key: &SecretKey,
    id: Option<&str>,
    name: &str,
    description: &str,
    project_type: ProjectType,
    status: ProjectStatus,
) -> AppResult<(Project, SecretKey)> {
    let name = name.trim();
    let description = description.trim();

    validate_name(name)?;
    validate_description(description)?;

    insert_project(pool, owner_id, account_key, id, name, description, project_type, status).await
}

/// Vrai si un projet (de n'importe quel compte) porte cet identifiant.
pub async fn id_exists(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    let found: Option<String> =
        sqlx::query_scalar("SELECT id FROM projects WHERE id = ?").bind(id).fetch_optional(pool).await?;
    Ok(found.is_some())
}

/// Insère une ligne dans `projects`, avec une nouvelle clé de projet, et
/// retourne le projet créé (déchiffré) et sa clé.
#[allow(clippy::too_many_arguments)]
async fn insert_project(
    pool: &SqlitePool,
    owner_id: &str,
    account_key: &SecretKey,
    id: Option<&str>,
    name: &str,
    description: &str,
    project_type: ProjectType,
    status: ProjectStatus,
) -> AppResult<(Project, SecretKey)> {
    let id = id.map(str::to_owned).unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = crate::utils::now_utc();

    let project_key = SecretKey::generate();
    let wrapped_key = wrap_project_key(account_key, &id, &project_key)?;
    let sealed = seal_text(account_key, &id, name, description)?;

    sqlx::query(
        r#"
        INSERT INTO projects (
            id,
            owner_id,
            name,
            description,
            name_sealed,
            description_sealed,
            wrapped_key,
            project_type,
            status,
            is_favorite,
            is_archived,
            created_at,
            updated_at
        )
        VALUES (?, ?, '', '', ?, ?, ?, ?, ?, 0, 0, ?, ?)
        "#,
    )
    .bind(&id)
    .bind(owner_id)
    .bind(&sealed.name)
    .bind(&sealed.description)
    .bind(&wrapped_key)
    .bind(project_type.as_str())
    .bind(status.as_str())
    .bind(&now)
    .bind(&now)
    .execute(pool)
    .await
    .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la création du projet : {e}")))?;

    let project = find_by_id_for_user(pool, &id, owner_id, account_key)
        .await?
        .ok_or_else(|| AppError::internal("Le projet créé est introuvable."))?;

    Ok((project, project_key))
}

// ----------------------------------------------------------------------------
// Lecture
// ----------------------------------------------------------------------------

/// Ligne du projet telle qu'elle est en base (champs chiffrés, clé
/// enfermée), uniquement s'il appartient à l'utilisateur.
pub async fn find_stored(pool: &SqlitePool, project_id: &str, owner_id: &str) -> AppResult<Option<Project>> {
    let sql = format!("SELECT {COLUMNS} FROM projects WHERE id = ? AND owner_id = ?");

    let project = sqlx::query_as::<_, Project>(&sql)
        .bind(project_id)
        .bind(owner_id)
        .fetch_optional(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la recherche du projet : {e}")))?;

    Ok(project)
}

/// Récupère un projet (déchiffré) uniquement s'il appartient à l'utilisateur.
pub async fn find_by_id_for_user(
    pool: &SqlitePool,
    project_id: &str,
    owner_id: &str,
    account_key: &SecretKey,
) -> AppResult<Option<Project>> {
    Ok(find_stored(pool, project_id, owner_id).await?.map(|project| reveal_marked(project, account_key)))
}

/// Lignes des projets de l'utilisateur, telles qu'elles sont en base.
pub async fn list_stored_for_user(pool: &SqlitePool, owner_id: &str) -> AppResult<Vec<Project>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM projects WHERE owner_id = ? \
         ORDER BY updated_at DESC"
    );

    let projects = sqlx::query_as::<_, Project>(&sql)
        .bind(owner_id)
        .fetch_all(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la liste des projets : {e}")))?;

    Ok(projects)
}

/// Liste uniquement les projets appartenant à l'utilisateur (déchiffrés).
pub async fn list_projects_for_user(
    pool: &SqlitePool,
    owner_id: &str,
    account_key: &SecretKey,
) -> AppResult<Vec<Project>> {
    let stored = list_stored_for_user(pool, owner_id).await?;
    // Une ligne abîmée reste dans la liste, signalée (voir `reveal_marked`) :
    // un projet ne disparaît jamais sans message.
    Ok(stored.into_iter().map(|project| reveal_marked(project, account_key)).collect())
}

/// Identifiants des projets d'un utilisateur (sans rien déchiffrer).
///
/// Sert à la suppression d'un compte : seuls les dossiers à effacer sont
/// nécessaires.
pub async fn list_project_ids_for_user(pool: &SqlitePool, owner_id: &str) -> AppResult<Vec<String>> {
    sqlx::query_scalar("SELECT id FROM projects WHERE owner_id = ?")
        .bind(owner_id)
        .fetch_all(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la liste des projets : {e}")))
}

// ----------------------------------------------------------------------------
// Modification
// ----------------------------------------------------------------------------

/// Met à jour un projet existant de manière partielle.
///
/// Seuls les champs fournis (`Some(...)`) sont modifiés.
/// Les champs `None` conservent leur valeur actuelle en base.
#[allow(clippy::too_many_arguments)]
pub async fn update_project(
    pool: &SqlitePool,
    project_id: &str,
    owner_id: &str,
    account_key: &SecretKey,
    name: Option<&str>,
    description: Option<&str>,
    project_type: Option<ProjectType>,
    status: Option<ProjectStatus>,
    is_favorite: Option<bool>,
    is_archived: Option<bool>,
) -> AppResult<Project> {
    // La lecture vérifie aussi que le projet appartient à l'utilisateur.
    let stored = find_stored(pool, project_id, owner_id).await?.ok_or_else(project_not_found)?;
    if let Some(name) = name {
        validate_name(name.trim())?;
    }
    if let Some(description) = description {
        validate_description(description.trim())?;
    }

    // Toujours écrits chiffrés, même pour un projet pas encore chiffré :
    // son chiffrement complet relira ces valeurs déchiffrées.
    let name_sealed =
        sealed_change(account_key, project_id, "name", stored.name_sealed.as_deref(), &stored.name, name)?;
    let description_sealed = sealed_change(
        account_key,
        project_id,
        "description",
        stored.description_sealed.as_deref(),
        &stored.description,
        description,
    )?;

    let now = crate::utils::now_utc();

    // Seuls les champs reçus changent (voir `update_for_viewer`).
    let result = sqlx::query(
        r#"
        UPDATE projects
        SET
            name = '',
            description = '',
            name_sealed = COALESCE(?, name_sealed),
            description_sealed = COALESCE(?, description_sealed),
            project_type = COALESCE(?, project_type),
            status = COALESCE(?, status),
            is_favorite = COALESCE(?, is_favorite),
            is_archived = COALESCE(?, is_archived),
            updated_at = ?
        WHERE id = ? AND owner_id = ?
        "#,
    )
    .bind(&name_sealed)
    .bind(&description_sealed)
    .bind(project_type.map(|value| value.as_str()))
    .bind(status.map(|value| value.as_str()))
    .bind(is_favorite)
    .bind(is_archived)
    .bind(&now)
    .bind(project_id)
    .bind(owner_id)
    .execute(pool)
    .await
    .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la mise à jour du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    find_by_id_for_user(pool, project_id, owner_id, account_key)
        .await?
        .ok_or_else(|| AppError::internal("Projet introuvable après la mise à jour."))
}

/// Duplique un projet appartenant à l'utilisateur.
///
/// La copie reprend le type et la description, avec le statut
/// « en préparation », sans favori ni archivage. Elle a sa propre clé.
/// L'application passe par `duplicate_for_viewer` ; celle-ci sert aux tests
/// de chiffrement (`encryption_tests.rs`).
#[cfg(test)]
pub async fn duplicate_project(
    pool: &SqlitePool,
    project_id: &str,
    owner_id: &str,
    account_key: &SecretKey,
) -> AppResult<(Project, SecretKey)> {
    let source = find_by_id_for_user(pool, project_id, owner_id, account_key).await?.ok_or_else(project_not_found)?;

    let max_base_chars = MAX_NAME_CHARS - COPY_SUFFIX.chars().count();
    let base: String = source.name.chars().take(max_base_chars).collect();
    let copy_name = format!("{base}{COPY_SUFFIX}");

    insert_project(
        pool,
        owner_id,
        account_key,
        None,
        &copy_name,
        &source.description,
        source.project_type,
        ProjectStatus::Preparing,
    )
    .await
}

/// Supprime un projet de la base des métadonnées.
///
/// Sa clé, enfermée dans cette ligne, disparaît avec elle : même si le
/// dossier du projet ne pouvait pas être effacé, sa base resterait
/// définitivement illisible.
pub async fn delete_project(pool: &SqlitePool, project_id: &str, owner_id: &str) -> AppResult<()> {
    let result = sqlx::query(
        r#"
        DELETE FROM projects
        WHERE id = ? AND owner_id = ?
        "#,
    )
    .bind(project_id)
    .bind(owner_id)
    .execute(pool)
    .await
    .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la suppression du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    Ok(())
}
// ----------------------------------------------------------------------------
// Accès selon le visiteur : projets publics et privés
// ----------------------------------------------------------------------------

/// Ligne d'un projet telle qu'elle est en base, si le visiteur y a accès
/// (projet public, ou projet privé de son compte).
pub async fn find_stored_for_viewer(
    pool: &SqlitePool,
    project_id: &str,
    viewer: &Viewer,
) -> AppResult<Option<Project>> {
    let sql = format!("SELECT {COLUMNS} FROM projects WHERE id = ? AND {VIEWER_ACCESS}");

    sqlx::query_as::<_, Project>(&sql)
        .bind(project_id)
        .bind(viewer.user_id())
        .fetch_optional(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la recherche du projet : {e}")))
}

/// Déchiffre un projet lu en base pour le visiteur : un projet public est
/// déjà en clair ; un projet privé demande la clé du compte connecté.
pub fn reveal_for_viewer(mut project: Project, viewer: &Viewer) -> AppResult<Project> {
    if project.is_public() {
        project.name_sealed = None;
        project.description_sealed = None;
        if let Err(error) = project_key_for_viewer(&project, viewer) {
            log_damage(&project.id, "public_key", &error);
            project.damage = Some(ProjectDamage::Key);
        }
        return Ok(project);
    }

    let key = viewer.account_key().ok_or_else(project_not_found)?;
    Ok(reveal_marked(project, key))
}

/// Clé de la base d'un projet, pour le visiteur.
pub fn project_key_for_viewer(project: &Project, viewer: &Viewer) -> AppResult<SecretKey> {
    if project.is_public() {
        let encoded = project.public_key.as_deref().ok_or_else(|| key_unreadable("Projet public sans clé"))?;
        return SecretKey::from_base64(encoded).map_err(key_unreadable);
    }

    let key = viewer.account_key().ok_or_else(project_not_found)?;
    let wrapped = project.wrapped_key.as_deref().ok_or_else(|| AppError::internal("Projet sans clé"))?;

    unwrap_project_key(key, &project.id, wrapped)
}

/// Projet (déchiffré) si le visiteur y a accès.
pub async fn find_for_viewer(pool: &SqlitePool, project_id: &str, viewer: &Viewer) -> AppResult<Option<Project>> {
    find_stored_for_viewer(pool, project_id, viewer)
        .await?
        .map(|project| reveal_for_viewer(project, viewer))
        .transpose()
}

/// Projets accessibles au visiteur (déchiffrés), du plus récemment modifié
/// au plus ancien : projets publics, et projets privés du compte connecté.
pub async fn list_for_viewer(pool: &SqlitePool, viewer: &Viewer) -> AppResult<Vec<Project>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM projects WHERE {VIEWER_ACCESS} \
         ORDER BY updated_at DESC"
    );

    let stored = sqlx::query_as::<_, Project>(&sql)
        .bind(viewer.user_id())
        .fetch_all(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la liste des projets : {e}")))?;

    // Comme `list_projects_for_user` : une ligne abîmée est signalée, pas écartée.
    stored.into_iter().map(|project| reveal_for_viewer(project, viewer)).collect()
}

/// Insère un projet public : sans propriétaire, nom et description en
/// clair, clé conservée telle quelle. Retourne le projet et sa clé.
async fn insert_public_project(
    pool: &SqlitePool,
    name: &str,
    description: &str,
    project_type: ProjectType,
    status: ProjectStatus,
) -> AppResult<(Project, SecretKey)> {
    let id = Uuid::new_v4().to_string();
    let now = crate::utils::now_utc();
    let project_key = SecretKey::generate();

    sqlx::query(
        r#"
        INSERT INTO projects (
            id, owner_id, name, description,
            project_type, status, is_favorite, is_archived,
            created_at, updated_at, visibility, public_key
        )
        VALUES (?, NULL, ?, ?, ?, ?, 0, 0, ?, ?, 'public', ?)
        "#,
    )
    .bind(&id)
    .bind(name)
    .bind(description)
    .bind(project_type.as_str())
    .bind(status.as_str())
    .bind(&now)
    .bind(&now)
    .bind(project_key.to_base64().as_str())
    .execute(pool)
    .await
    .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la création du projet : {e}")))?;

    let project = find_for_viewer(pool, &id, &Viewer::Guest)
        .await?
        .ok_or_else(|| AppError::internal("Le projet créé est introuvable."))?;

    Ok((project, project_key))
}

/// Crée un projet public (accessible sans connexion).
pub async fn create_public_project(
    pool: &SqlitePool,
    name: &str,
    description: &str,
    project_type: ProjectType,
) -> AppResult<(Project, SecretKey)> {
    let name = name.trim();
    let description = description.trim();

    validate_name(name)?;
    validate_description(description)?;

    insert_public_project(pool, name, description, project_type, ProjectStatus::Preparing).await
}

/// Met à jour (partiellement) un projet accessible au visiteur.
///
/// Un projet public garde son nom et sa description en clair ; un projet
/// privé les garde chiffrés avec la clé du compte.
#[allow(clippy::too_many_arguments)]
pub async fn update_for_viewer(
    pool: &SqlitePool,
    project_id: &str,
    viewer: &Viewer,
    name: Option<&str>,
    description: Option<&str>,
    project_type: Option<ProjectType>,
    status: Option<ProjectStatus>,
    is_favorite: Option<bool>,
    is_archived: Option<bool>,
) -> AppResult<Project> {
    let stored = find_stored_for_viewer(pool, project_id, viewer).await?.ok_or_else(project_not_found)?;
    if let Some(name) = name {
        validate_name(name.trim())?;
    }
    if let Some(description) = description {
        validate_description(description.trim())?;
    }

    // Un projet public n'a que des valeurs en clair, un projet privé que des
    // valeurs chiffrées. `None` : champ non modifié.
    let (clear_name, clear_description, name_sealed, description_sealed) = if stored.is_public() {
        (name.map(str::trim), description.map(str::trim), None, None)
    } else {
        let key = viewer.account_key().ok_or_else(project_not_found)?;
        (
            Some(""),
            Some(""),
            sealed_change(key, project_id, "name", stored.name_sealed.as_deref(), &stored.name, name)?,
            sealed_change(
                key,
                project_id,
                "description",
                stored.description_sealed.as_deref(),
                &stored.description,
                description,
            )?,
        )
    };

    let now = crate::utils::now_utc();

    // Seuls les champs reçus changent : un nom et un favori enregistrés en
    // même temps ne s'effacent pas l'un l'autre.
    // `visibility = ?` : si le projet a changé de visibilité entre la
    // lecture et l'écriture, rien n'est écrit (pas de nom en clair dans un
    // projet devenu privé, ni l'inverse).
    let sql = format!(
        "UPDATE projects SET name = COALESCE(?, name), description = COALESCE(?, description), \
         name_sealed = COALESCE(?, name_sealed), description_sealed = COALESCE(?, description_sealed), \
         project_type = COALESCE(?, project_type), status = COALESCE(?, status), \
         is_favorite = COALESCE(?, is_favorite), is_archived = COALESCE(?, is_archived), updated_at = ? \
         WHERE id = ? AND visibility = ? AND {VIEWER_ACCESS}"
    );

    let result = sqlx::query(&sql)
        .bind(clear_name)
        .bind(clear_description)
        .bind(&name_sealed)
        .bind(&description_sealed)
        .bind(project_type.map(|value| value.as_str()))
        .bind(status.map(|value| value.as_str()))
        .bind(is_favorite)
        .bind(is_archived)
        .bind(&now)
        .bind(project_id)
        .bind(stored.visibility.as_str())
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la mise à jour du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    find_for_viewer(pool, project_id, viewer)
        .await?
        .ok_or_else(|| AppError::internal("Projet introuvable après la mise à jour."))
}

/// Enregistre l'ouverture d'un projet accessible au visiteur.
pub async fn mark_opened_for_viewer(pool: &SqlitePool, project_id: &str, viewer: &Viewer) -> AppResult<Project> {
    let sql = format!("UPDATE projects SET last_opened_at = ? WHERE id = ? AND {VIEWER_ACCESS}");

    let result = sqlx::query(&sql)
        .bind(crate::utils::now_utc())
        .bind(project_id)
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de l'ouverture du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    find_for_viewer(pool, project_id, viewer).await?.ok_or_else(project_not_found)
}

/// Duplique un projet accessible au visiteur. La copie garde la même
/// visibilité que l'original (un projet public donne une copie publique).
pub async fn duplicate_for_viewer(
    pool: &SqlitePool,
    project_id: &str,
    viewer: &Viewer,
) -> AppResult<(Project, SecretKey)> {
    let source = find_for_viewer(pool, project_id, viewer).await?.ok_or_else(project_not_found)?;

    let max_base_chars = MAX_NAME_CHARS - COPY_SUFFIX.chars().count();
    let base: String = source.name.chars().take(max_base_chars).collect();
    let copy_name = format!("{base}{COPY_SUFFIX}");

    if source.is_public() {
        return insert_public_project(
            pool,
            &copy_name,
            &source.description,
            source.project_type,
            ProjectStatus::Preparing,
        )
        .await;
    }

    let (Some(owner_id), Some(key)) = (viewer.user_id(), viewer.account_key()) else {
        return Err(project_not_found());
    };

    insert_project(
        pool,
        owner_id,
        key,
        None,
        &copy_name,
        &source.description,
        source.project_type,
        ProjectStatus::Preparing,
    )
    .await
}

/// Supprime un projet accessible au visiteur (sa clé disparaît avec lui).
pub async fn delete_for_viewer(pool: &SqlitePool, project_id: &str, viewer: &Viewer) -> AppResult<()> {
    let sql = format!("DELETE FROM projects WHERE id = ? AND {VIEWER_ACCESS}");

    let result = sqlx::query(&sql)
        .bind(project_id)
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la suppression du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    Ok(())
}

// ----------------------------------------------------------------------------
// Corbeille des projets
// ----------------------------------------------------------------------------
//
// « Supprimer » place le projet dans la corbeille (`deleted_at`) : il quitte
// le tableau de bord mais garde sa base et sa clé. Il peut être restauré
// pendant `PROJECT_TRASH_DAYS` jours. Ensuite, ou sur demande, la ligne est
// effacée avec sa clé (`purge_*`) et l'appelant supprime le dossier du
// projet (`project_storage::delete_storage`) : c'est alors définitif.

/// Place un projet accessible au visiteur dans la corbeille.
///
/// Un projet **public** est partagé par toutes les personnes de cet
/// ordinateur, qui le perdent aussi : `confirm_name` doit reprendre son nom
/// (voir [`name_confirmed`]).
pub async fn trash_for_viewer(
    pool: &SqlitePool,
    project_id: &str,
    viewer: &Viewer,
    confirm_name: Option<&str>,
) -> AppResult<()> {
    let stored = find_stored_for_viewer(pool, project_id, viewer).await?.ok_or_else(project_not_found)?;
    if stored.is_public() && !name_confirmed(&stored.name, confirm_name) {
        return Err(AppError::validation(
            "Ce projet public est partagé avec les autres personnes qui utilisent cet ordinateur : retapez son nom pour le mettre à la corbeille.",
        )
        .with_key("project.trashPublicConfirm"));
    }

    // `visibility = ?` : devenu public entre-temps, il demande son nom.
    let sql = format!("UPDATE projects SET deleted_at = ? WHERE id = ? AND visibility = ? AND {VIEWER_ACCESS}");

    let result = sqlx::query(&sql)
        .bind(crate::utils::now_utc())
        .bind(project_id)
        .bind(stored.visibility.as_str())
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la mise à la corbeille du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    Ok(())
}

/// Projets dans la corbeille accessibles au visiteur (déchiffrés), du plus
/// récemment supprimé au plus ancien.
pub async fn list_trash_for_viewer(pool: &SqlitePool, viewer: &Viewer) -> AppResult<Vec<Project>> {
    let sql = format!("SELECT {COLUMNS} FROM projects WHERE {TRASH_ACCESS} ORDER BY deleted_at DESC");

    let stored = sqlx::query_as::<_, Project>(&sql)
        .bind(viewer.user_id())
        .fetch_all(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la liste de la corbeille : {e}")))?;

    stored.into_iter().map(|project| reveal_for_viewer(project, viewer)).collect()
}

/// Sort un projet de la corbeille.
pub async fn restore_for_viewer(pool: &SqlitePool, project_id: &str, viewer: &Viewer) -> AppResult<Project> {
    let sql = format!("UPDATE projects SET deleted_at = NULL, updated_at = ? WHERE id = ? AND {TRASH_ACCESS}");

    let result = sqlx::query(&sql)
        .bind(crate::utils::now_utc())
        .bind(project_id)
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la restauration du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    find_for_viewer(pool, project_id, viewer).await?.ok_or_else(project_not_found)
}

/// Saisie de confirmation : le nom du projet, retapé (espaces de début et
/// de fin et majuscules ignorés). Un nom vide ne confirme jamais rien.
/// Refus : le nom du projet n'a pas été retapé pour le rendre privé.
pub fn make_private_unconfirmed() -> AppError {
    AppError::validation(
        "Pour rendre ce projet privé, retapez son nom : il ne sera plus accessible aux autres personnes qui utilisent cet ordinateur.",
    )
    .with_key("project.makePrivateConfirm")
}

pub fn name_confirmed(name: &str, typed: Option<&str>) -> bool {
    let expected = name.trim().to_lowercase();

    !expected.is_empty() && typed.is_some_and(|typed| typed.trim().to_lowercase() == expected)
}

/// Efface définitivement un projet de la corbeille (sa clé disparaît avec
/// la ligne). L'appelant supprime ensuite son dossier.
///
/// Un projet **public** est partagé par toutes les personnes qui utilisent
/// GANIS sur cet ordinateur : son effacement doit avoir été confirmé
/// explicitement (`confirm_public`, posé par l'interface après la saisie
/// de confirmation), sans quoi il est refusé.
pub async fn purge_for_viewer(
    pool: &SqlitePool,
    project_id: &str,
    viewer: &Viewer,
    confirm_public: bool,
) -> AppResult<()> {
    let visibility: Option<String> =
        sqlx::query_scalar(&format!("SELECT visibility FROM projects WHERE id = ? AND {TRASH_ACCESS}"))
            .bind(project_id)
            .bind(viewer.user_id())
            .fetch_optional(pool)
            .await
            .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la recherche du projet : {e}")))?;

    let Some(visibility) = visibility else {
        return Err(project_not_found());
    };

    if visibility == "public" && !confirm_public {
        return Err(AppError::validation(
            "Ce projet public est partagé avec les autres personnes qui utilisent cet ordinateur : confirmez sa suppression définitive.",
        )
        .with_key("project.purgePublicConfirm"));
    }

    let sql = format!("DELETE FROM projects WHERE id = ? AND {TRASH_ACCESS}");

    let result = sqlx::query(&sql)
        .bind(project_id)
        .bind(viewer.user_id())
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la suppression du projet : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    Ok(())
}

/// Date limite de conservation : un projet mis à la corbeille avant elle
/// est expiré.
pub fn trash_cutoff(now: chrono::DateTime<chrono::Utc>) -> String {
    (now - chrono::Duration::days(PROJECT_TRASH_DAYS)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// Efface les projets restés plus de `PROJECT_TRASH_DAYS` jours dans la
/// corbeille, quel que soit leur propriétaire. Retourne leurs identifiants,
/// pour que l'appelant supprime leurs dossiers.
pub async fn purge_expired(pool: &SqlitePool, cutoff: &str) -> AppResult<Vec<String>> {
    sqlx::query_scalar("DELETE FROM projects WHERE deleted_at < ? RETURNING id")
        .bind(cutoff)
        .fetch_all(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Purge de la corbeille : {e}")))
}

/// Change la visibilité d'un projet. Réservé à un compte connecté.
///
/// - Public → privé : le projet est rattaché au compte ; son nom et sa
///   description sont chiffrés et sa clé est enfermée par la clé du compte.
///   Il disparaît de l'espace public pour les autres : `confirm_name` doit
///   reprendre son nom (voir [`name_confirmed`]).
/// - Privé → public (projet du compte uniquement) : le projet n'appartient
///   plus à personne ; nom, description et clé sont gardés en clair.
///
/// Pour public → privé, `new_private_key` est la nouvelle clé du projet : sa
/// base vient d'être rechiffrée avec (voir
/// `project_storage::rekey_storage`), car l'ancienne clé était gardée en
/// clair. Sans elle, la clé reste la même. Un projet privé d'avant le
/// chiffrement doit avoir été chiffré avant (ouverture de sa base).
pub async fn set_visibility(
    pool: &SqlitePool,
    project_id: &str,
    owner_id: &str,
    account_key: &SecretKey,
    target: ProjectVisibility,
    confirm_name: Option<&str>,
    new_private_key: Option<&SecretKey>,
) -> AppResult<Project> {
    let viewer = Viewer::Account { user_id: owner_id.to_owned(), key: account_key.clone() };

    let current = find_stored_for_viewer(pool, project_id, &viewer).await?.ok_or_else(project_not_found)?;

    if current.visibility == target {
        return reveal_for_viewer(current, &viewer);
    }

    // Public → privé : le projet quitte l'espace partagé et n'est plus
    // ouvrable que par ce compte. Les autres personnes de cet ordinateur le
    // perdent : le nom du projet doit avoir été retapé pour confirmer.
    if target == ProjectVisibility::Private && !name_confirmed(&current.name, confirm_name) {
        return Err(make_private_unconfirmed());
    }

    let now = crate::utils::now_utc();

    let result = match target {
        ProjectVisibility::Private => {
            let project_key = match new_private_key {
                Some(key) => key.clone(),
                None => project_key_for_viewer(&current, &viewer)?,
            };
            let wrapped_key = wrap_project_key(account_key, project_id, &project_key)?;
            let sealed = seal_text(account_key, project_id, &current.name, &current.description)?;

            sqlx::query(
                r#"
                UPDATE projects
                SET owner_id = ?, visibility = 'private', public_key = NULL,
                    wrapped_key = ?, name = '', description = '',
                    name_sealed = ?, description_sealed = ?, updated_at = ?
                WHERE id = ? AND visibility = 'public'
                "#,
            )
            .bind(owner_id)
            .bind(&wrapped_key)
            .bind(&sealed.name)
            .bind(&sealed.description)
            .bind(&now)
            .bind(project_id)
            .execute(pool)
            .await
        }
        ProjectVisibility::Public => {
            if current.wrapped_key.is_none() {
                return Err(AppError::internal("Projet pas encore chiffré"));
            }

            let project_key = project_key_for_viewer(&current, &viewer)?;
            // Un nom illisible n'est pas remplacé en silence : il serait perdu.
            let revealed = reveal(current, account_key).map_err(|error| {
                AppError::new(ErrorCode::Database, "Le nom ou la description de ce projet est illisible.")
                    .with_key("project.detailsUnreadable")
                    .with_detail(error)
            })?;

            sqlx::query(
                r#"
                UPDATE projects
                SET owner_id = NULL, visibility = 'public', public_key = ?,
                    wrapped_key = NULL, name = ?, description = ?,
                    name_sealed = NULL, description_sealed = NULL, updated_at = ?
                WHERE id = ? AND owner_id = ? AND visibility = 'private'
                "#,
            )
            .bind(project_key.to_base64().as_str())
            .bind(&revealed.name)
            .bind(&revealed.description)
            .bind(&now)
            .bind(project_id)
            .bind(owner_id)
            .execute(pool)
            .await
        }
    }
    .map_err(|e| AppError::database(&e).with_detail(format!("Changement de visibilité impossible : {e}")))?;

    if result.rows_affected() == 0 {
        return Err(project_not_found());
    }

    find_for_viewer(pool, project_id, &viewer).await?.ok_or_else(project_not_found)
}
// ----------------------------------------------------------------------------
// Projets d'exemple (voir `demo_service`)
// ----------------------------------------------------------------------------

/// Projet actif créé à partir de l'exemple `demo_id` dans l'espace du
/// visiteur : l'espace public pour un invité, ses projets privés pour un
/// compte. Un projet à la corbeille ne compte plus.
pub async fn find_demo_for_viewer(pool: &SqlitePool, demo_id: &str, viewer: &Viewer) -> AppResult<Option<String>> {
    let query = match viewer.user_id() {
        Some(user_id) => sqlx::query_scalar(
            "SELECT id FROM projects WHERE demo_id = ? AND deleted_at IS NULL AND owner_id = ? \
             ORDER BY created_at LIMIT 1",
        )
        .bind(demo_id)
        .bind(user_id.to_owned()),
        None => sqlx::query_scalar(
            "SELECT id FROM projects WHERE demo_id = ? AND deleted_at IS NULL AND visibility = 'public' \
             ORDER BY created_at LIMIT 1",
        )
        .bind(demo_id)
        .bind(None::<String>),
    };
    query
        .fetch_optional(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec de la recherche d'un projet d'exemple : {e}")))
}

/// Marque un projet comme créé à partir d'un exemple.
pub async fn set_demo_id(pool: &SqlitePool, project_id: &str, demo_id: &str) -> AppResult<()> {
    sqlx::query("UPDATE projects SET demo_id = ? WHERE id = ?")
        .bind(demo_id)
        .bind(project_id)
        .execute(pool)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Échec du marquage du projet d'exemple : {e}")))?;
    Ok(())
}
