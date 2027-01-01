//! Stockage des données propres à chaque projet.
//!
//! Chaque projet possède sa base SQLite dans le dossier de données de
//! l'application : `<données>/projets/<id>/project.db`, chiffrée avec la
//! clé du projet (SQLCipher).
//!
//! Ce module est le seul à ouvrir ces bases. Il garantit :
//!
//! - qu'un projet privé n'est ouvert que par son propriétaire, connecté (sa
//!   clé de compte est nécessaire pour ouvrir la clé du projet) ;
//! - qu'un projet public s'ouvre sans connexion (sa clé est conservée en
//!   clair, voir `project_service`) ;
//! - qu'une seule connexion (pool) existe par projet, partagée entre les
//!   commandes, même lorsque plusieurs arrivent en même temps ;
//! - qu'une base disparue est signalée par une erreur claire, au lieu
//!   d'être recréée vide en silence ;
//! - qu'un projet d'avant le chiffrement est chiffré au premier passage de
//!   son propriétaire, sans risque de perte si l'application s'arrête en
//!   plein milieu.

use crate::db::project_db::{self, export_encrypted, init_project_db, open_db, DB_FILE};
use crate::error::{AppError, AppResult, ErrorCode};
use crate::models::project::{Project, ProjectVisibility};
use crate::security::crypto::SecretKey;
use crate::services::{backup_service, project_service, structure_service};
use crate::state::{AppState, Viewer};
use sqlx::SqlitePool;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Sous-dossier du dossier de données qui contient les projets.
pub(crate) const PROJECTS_DIR: &str = "projets";

/// Copie chiffrée en cours de préparation, à côté de `project.db`.
///
/// Si elle existe au démarrage, un chiffrement a été interrompu : voir
/// [`finish_interrupted_encryption`].
const ENCRYPTING_FILE: &str = "project.db.encrypting";

/// Copie de la base rechiffrée avec une nouvelle clé (projet public rendu
/// privé), en attendant que la nouvelle clé soit enregistrée.
const REKEY_FILE: &str = "project.db.rekeying";

/// Copie de sécurité en cours de remise en place (voir
/// [`replace_db_with_copy`]).
const RESTORING_FILE: &str = "project.db.restoring";

/// Début du nom d'une base illisible, mise de côté par une restauration.
const DAMAGED_FILE: &str = "project.db.illisible-";

/// Ancien emplacement (dossier temporaire du système), utilisé avant
/// que les bases soient rangées dans le dossier de données.
const LEGACY_DIR: &str = "ganis_projects";

/// Dossier d'un projet.
///
/// L'identifiant doit être un UUID : cela interdit toute tentative de
/// sortir du dossier des projets (`..`, séparateurs, etc.).
pub fn project_dir(state: &AppState, project_id: &str) -> AppResult<PathBuf> {
    let id = Uuid::parse_str(project_id)
        .map_err(|_| AppError::not_found("Projet non trouvé.").with_key("project.notFound"))?;

    Ok(state.data_dir.join(PROJECTS_DIR).join(id.hyphenated().to_string()))
}

/// Ancien dossier temporaire d'un projet (identifiant déjà validé).
fn legacy_dir(project_id: &str) -> PathBuf {
    std::env::temp_dir().join(LEGACY_DIR).join(project_id)
}

fn not_found() -> AppError {
    AppError::not_found("Projet non trouvé ou non autorisé.").with_key("project.notFound")
}

// ----------------------------------------------------------------------------
// Indicateur « base créée » (colonne `projects.db_ready`)
// ----------------------------------------------------------------------------

async fn is_db_ready(state: &AppState, project_id: &str) -> AppResult<bool> {
    let value: Option<i64> = sqlx::query_scalar("SELECT db_ready FROM projects WHERE id = ?")
        .bind(project_id)
        .fetch_optional(&state.app_db)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Lecture de db_ready impossible : {e}")))?;

    Ok(value.unwrap_or(0) != 0)
}

pub(crate) async fn mark_db_ready(state: &AppState, project_id: &str) -> AppResult<()> {
    sqlx::query("UPDATE projects SET db_ready = 1 WHERE id = ?")
        .bind(project_id)
        .execute(&state.app_db)
        .await
        .map_err(|e| AppError::database(&e).with_detail(format!("Écriture de db_ready impossible : {e}")))?;

    Ok(())
}

// ----------------------------------------------------------------------------
// Fichiers
// ----------------------------------------------------------------------------

/// Remplace le contenu d'un fichier par des zéros avant sa suppression.
///
/// Sert aux anciennes bases en clair : leur contenu n'est pas seulement
/// détaché du système de fichiers, il est écrasé. Protection « au mieux » :
/// sur un SSD, le contrôleur peut garder d'anciennes copies des blocs.
fn overwrite_with_zeros(path: &Path) {
    use std::io::Write;

    let Ok(metadata) = std::fs::metadata(path) else {
        return;
    };

    let result = std::fs::OpenOptions::new().write(true).open(path).and_then(|mut file| {
        let zeros = vec![0u8; 64 * 1024];
        let mut remaining = metadata.len();

        while remaining > 0 {
            let chunk = remaining.min(zeros.len() as u64) as usize;
            file.write_all(&zeros[..chunk])?;
            remaining -= chunk as u64;
        }

        file.sync_all()
    });

    if let Err(e) = result {
        tracing::warn!(error = %e, "Ancienne base en clair non écrasée");
    }
}

/// Supprime une base et ses fichiers annexes (journal WAL, mémoire partagée).
///
/// Avec `wipe`, le contenu est d'abord écrasé (base en clair).
fn remove_db_files(db_path: &Path, wipe: bool) -> AppResult<()> {
    for suffix in ["", "-wal", "-shm", "-journal"] {
        let path = PathBuf::from(format!("{}{suffix}", db_path.display()));

        if wipe {
            overwrite_with_zeros(&path);
        }

        match retry_locked(|| std::fs::remove_file(&path)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => {
                return Err(AppError::io(&e).with_detail(format!("Suppression d'un fichier de base impossible : {e}")))
            }
        }
    }

    Ok(())
}

/// Refait une opération de fichier refusée parce que Windows garde encore
/// le fichier ouvert un court instant (fin des fils d'une connexion fermée,
/// antivirus) : jusqu'à une seconde au plus. Un fichier absent n'est pas
/// réessayé.
pub(crate) fn retry_locked(mut op: impl FnMut() -> std::io::Result<()>) -> std::io::Result<()> {
    let mut attempt = 1;
    loop {
        match op() {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound && attempt < REMOVE_ATTEMPTS => {
                attempt += 1;
                std::thread::sleep(REMOVE_RETRY_DELAY);
            }
            result => return result,
        }
    }
}

/// Remplace `project.db` (en clair) par la copie chiffrée prête à côté.
fn swap_in_encrypted_copy(dir: &Path) -> AppResult<()> {
    swap_in(dir, ENCRYPTING_FILE)
}

/// Remplace `project.db` par la copie `copy` du même dossier ; l'ancienne
/// base est écrasée par des zéros avant d'être supprimée.
fn swap_in(dir: &Path, copy: &str) -> AppResult<()> {
    remove_db_files(&dir.join(DB_FILE), true)?;

    retry_locked(|| std::fs::rename(dir.join(copy), dir.join(DB_FILE)))
        .map_err(|e| AppError::io(&e).with_detail(format!("Mise en place de la base chiffrée impossible : {e}")))
}

/// Termine ou annule une restauration interrompue : si la base actuelle est
/// encore là, la copie n'avait pas été mise en place (elle est jetée) ;
/// sinon, l'ancienne base était déjà effacée : la copie est mise en place.
fn finish_interrupted_restore(dir: &Path) -> AppResult<()> {
    if !dir.join(RESTORING_FILE).exists() {
        return Ok(());
    }

    if dir.join(DB_FILE).exists() {
        tracing::warn!("Restauration interrompue avant la mise en place : copie jetée");
        remove_db_files(&dir.join(RESTORING_FILE), false)
    } else {
        tracing::warn!("Restauration interrompue : achèvement");
        swap_in(dir, RESTORING_FILE)
    }
}

/// Met de côté la base actuelle, illisible, sans rien effacer : elle reste
/// dans le dossier du projet, sous un nom daté.
fn set_aside(dir: &Path) -> AppResult<()> {
    let stamp = chrono::Utc::now().format("%Y-%m-%dT%H-%M-%S%.3fZ");

    // La base en dernier : tant qu'elle est là, une restauration
    // interrompue est annulée (voir `finish_interrupted_restore`).
    for suffix in ["-wal", "-journal", ""] {
        let from = dir.join(format!("{DB_FILE}{suffix}"));
        let to = dir.join(format!("{DAMAGED_FILE}{stamp}{suffix}"));

        match retry_locked(|| std::fs::rename(&from, &to)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => {
                return Err(AppError::io(&e).with_detail(format!("Mise de côté de la base illisible impossible : {e}")))
            }
        }
    }

    Ok(())
}

/// Vrai si la base actuelle d'un projet a disparu ou est abîmée. Sa
/// connexion est fermée ; elle se rouvrira à la prochaine commande.
pub async fn is_damaged(state: &AppState, project_id: &str, project_key: &SecretKey) -> AppResult<bool> {
    let db_path = project_dir(state, project_id)?.join(DB_FILE);

    // Pas d'ouverture pendant le contrôle.
    let mut pools = state.project_pools.lock().await;
    if let Some(pool) = pools.remove(project_id) {
        project_db::close_db(&pool).await;
    }

    let damage = project_db::damage_of(&db_path, project_key).await?;
    drop(pools);

    if let Some(detail) = &damage {
        tracing::warn!(detail, "Base d'un projet abîmée ou disparue");
    }

    Ok(damage.is_some())
}

/// Ce que devient la base remplacée par une copie de sécurité.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OldDb {
    /// Effacée : son contenu est déjà dans une copie vérifiée.
    Erase,
    /// Mise de côté : illisible, elle n'a pas pu être copiée.
    SetAside,
}

/// Remplace la base d'un projet par une copie de sécurité (déjà vérifiée
/// avec la clé du projet par l'appelant). La connexion au projet est
/// fermée ; elle se rouvrira à la prochaine commande (avec les migrations,
/// si la copie vient d'une version plus ancienne).
pub async fn replace_db_with_copy(state: &AppState, project_id: &str, copy: &Path, old: OldDb) -> AppResult<()> {
    let dir = project_dir(state, project_id)?;
    // Tout le dossier du projet a pu disparaître avec sa base.
    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Dossier du projet à restaurer : {e}")))?;

    // Pas d'ouverture pendant le remplacement.
    let mut pools = state.project_pools.lock().await;
    if let Some(pool) = pools.remove(project_id) {
        project_db::close_db(&pool).await;
    }

    let staging = dir.join(RESTORING_FILE);
    let _ = remove_db_files(&staging, false);
    if let Err(e) = std::fs::copy(copy, &staging) {
        let _ = std::fs::remove_file(&staging);
        return Err(AppError::io(&e).with_detail(format!("Préparation de la restauration : {e}")));
    }

    if old == OldDb::SetAside {
        set_aside(&dir)?;
    }
    swap_in(&dir, RESTORING_FILE)?;
    drop(pools);

    Ok(())
}

/// Termine ou annule un chiffrement interrompu (application fermée ou
/// arrêtée pendant l'opération).
///
/// L'ordre des étapes du chiffrement (voir [`encrypt_legacy_project`])
/// permet de savoir où il s'est arrêté :
/// - la clé du projet est enregistrée : la copie chiffrée est complète, il
///   ne restait qu'à la mettre en place ;
/// - sinon : la copie est peut-être incomplète, elle est jetée et la base
///   d'origine reste utilisée.
fn finish_interrupted_encryption(dir: &Path, key_saved: bool) -> AppResult<()> {
    if !dir.join(ENCRYPTING_FILE).exists() {
        return Ok(());
    }

    if key_saved {
        tracing::warn!("Chiffrement d'un projet interrompu : achèvement");
        swap_in_encrypted_copy(dir)
    } else {
        tracing::warn!("Chiffrement d'un projet interrompu : copie incomplète supprimée");
        remove_db_files(&dir.join(ENCRYPTING_FILE), false)
    }
}

// ----------------------------------------------------------------------------
// Ouverture
// ----------------------------------------------------------------------------

/// Connexion à la base d'un projet pour la personne qui utilise
/// l'application : projet public (même sans connexion), ou projet privé du
/// compte connecté.
///
/// C'est le point d'entrée des commandes qui travaillent dans un projet.
pub async fn pool_for_request(state: &AppState, project_id: &str) -> AppResult<SqlitePool> {
    let viewer = state.viewer().await;

    pool_for_viewer(state, project_id, &viewer).await
}

/// Connexion à la base d'un projet accessible au visiteur.
///
/// Un projet inexistant ou inaccessible donne la même erreur `NotFound`.
pub async fn pool_for_viewer(state: &AppState, project_id: &str, viewer: &Viewer) -> AppResult<SqlitePool> {
    let project =
        project_service::find_stored_for_viewer(&state.app_db, project_id, viewer).await?.ok_or_else(not_found)?;

    // Projet privé : chemin habituel (propriété, chiffrement d'un ancien
    // projet, clé enfermée par la clé du compte).
    if !project.is_public() {
        let owner_id = viewer.user_id().ok_or_else(not_found)?;
        return pool_for_user(state, project_id, owner_id).await;
    }

    let mut pools = state.project_pools.lock().await;

    if let Some(pool) = pools.get(&project.id) {
        return Ok(pool.clone());
    }

    let project_key = project_service::project_key_for_viewer(&project, viewer)?;
    let pool = open_with_key(state, &project.id, &project_key).await?;

    pools.insert(project.id.clone(), pool.clone());

    Ok(pool)
}

/// Retourne la connexion à la base d'un projet, après avoir vérifié que
/// le projet appartient à l'utilisateur connecté.
///
/// Un projet inexistant ou appartenant à quelqu'un d'autre donne la même
/// erreur `NotFound`, pour ne pas révéler l'existence de projets tiers.
pub async fn pool_for_user(state: &AppState, project_id: &str, owner_id: &str) -> AppResult<SqlitePool> {
    let account_key = state.require_account_key().await?;

    // 1. Propriété du projet.
    let project = project_service::find_stored(&state.app_db, project_id, owner_id).await?.ok_or_else(not_found)?;

    // 2. Une seule ouverture à la fois : le verrou protège à la fois le
    //    cache et l'ouverture (chiffrement, création, migrations). Deux
    //    commandes simultanées sur un même projet ne se disputent donc
    //    plus la base.
    let mut pools = state.project_pools.lock().await;

    if let Some(pool) = pools.get(&project.id) {
        return Ok(pool.clone());
    }

    // 3. Projet d'avant le chiffrement : chiffré maintenant.
    let project = if project.wrapped_key.is_none() {
        encrypt_legacy_project(state, &project.id, owner_id, &account_key).await?;

        project_service::find_stored(&state.app_db, project_id, owner_id).await?.ok_or_else(not_found)?
    } else {
        project
    };

    let pool = open_storage(state, &project, &account_key).await?;

    pools.insert(project.id.clone(), pool.clone());

    Ok(pool)
}

/// Ouvre (ou crée) la base chiffrée d'un projet absente du cache.
async fn open_storage(state: &AppState, project: &Project, account_key: &SecretKey) -> AppResult<SqlitePool> {
    let wrapped = project.wrapped_key.as_deref().ok_or_else(|| AppError::internal("Projet sans clé"))?;

    let project_key = project_service::unwrap_project_key(account_key, &project.id, wrapped)?;

    open_with_key(state, &project.id, &project_key).await
}

/// Découpage d'un ancien projet « jeu vidéo » ou « jeu de rôle », devenu
/// projet libre (migration 014 de l'application) : appliqué à la première
/// ouverture de sa base, puis oublié.
async fn apply_pending_template(state: &AppState, project_id: &str, pool: &SqlitePool) -> AppResult<()> {
    let pending: Option<String> =
        sqlx::query_scalar("SELECT template FROM pending_structure_templates WHERE project_id = ?")
            .bind(project_id)
            .fetch_optional(&state.app_db)
            .await?;

    if let Some(template) = pending {
        structure_service::keep_legacy_template(pool, &template).await?;

        sqlx::query("DELETE FROM pending_structure_templates WHERE project_id = ?")
            .bind(project_id)
            .execute(&state.app_db)
            .await?;
    }

    Ok(())
}

fn unreadable() -> AppError {
    AppError::new(ErrorCode::Database, "Les données de ce projet sont illisibles : son fichier est abîmé.")
        .with_key("project.dataUnreadable")
}

/// Base qui ne s'ouvre pas : dit si elle est abîmée (une copie de sécurité
/// peut la remplacer), sinon garde l'erreur d'origine.
async fn explain_failed_opening(dir: &Path, project_key: &SecretKey, error: AppError) -> AppError {
    match project_db::damage_of(&dir.join(DB_FILE), project_key).await {
        Ok(Some(detail)) => unreadable().with_detail(format!("{error} ; contrôle : {detail}")),
        _ => error,
    }
}

/// Ouvre (ou crée) la base d'un projet avec sa clé.
async fn open_with_key(state: &AppState, project_id: &str, project_key: &SecretKey) -> AppResult<SqlitePool> {
    let dir = project_dir(state, project_id)?;

    finish_interrupted_encryption(&dir, true)?;
    finish_interrupted_rekey(&dir, project_key).await?;
    finish_interrupted_restore(&dir)?;

    // Cas normal : la base existe. Un fichier vide n'en est pas une.
    if project_db::has_content(&dir.join(DB_FILE)) {
        let pool = match init_project_db(&dir, project_key).await {
            Ok(pool) => pool,
            Err(error) => return Err(explain_failed_opening(&dir, project_key, error).await),
        };
        mark_db_ready(state, project_id).await?;
        apply_pending_template(state, project_id, &pool).await?;

        return Ok(pool);
    }

    // La base avait été créée mais le fichier a disparu ou a été vidé : on
    // le signale plutôt que de repartir d'une base vide qui masquerait la perte.
    if is_db_ready(state, project_id).await? {
        return Err(AppError::not_found("Les données de ce projet sont introuvables.")
            .with_key("project.dataMissing")
            .with_detail("project.db absent ou vide alors que db_ready = 1"));
    }

    // Projet dont la base n'avait jamais été créée.
    let pool = init_project_db(&dir, project_key).await?;
    mark_db_ready(state, project_id).await?;

    Ok(pool)
}

// ----------------------------------------------------------------------------
// Nouvelle clé (projet public rendu privé)
// ----------------------------------------------------------------------------
//
// La clé d'un projet public est gardée en clair : toute copie ancienne de
// `app.db` la contient. Quand le projet devient privé, sa base est donc
// rechiffrée avec une clé neuve, que seul le compte connaît.
//
// Ordre des opérations, sûr en cas d'arrêt brutal :
// 1. copie rechiffrée `project.db.rekeying` (nouvelle clé) ;
// 2. nouvelle clé enregistrée dans `app.db` ;
// 3. la copie remplace `project.db`.
// À l'ouverture suivante, une copie restée là est mise en place si elle
// s'ouvre avec la clé enregistrée, et supprimée sinon.

/// Termine ou annule un changement de clé interrompu.
async fn finish_interrupted_rekey(dir: &Path, project_key: &SecretKey) -> AppResult<()> {
    let copy = dir.join(REKEY_FILE);
    if !copy.exists() {
        return Ok(());
    }

    if project_db::opens_with_key(&copy, project_key).await {
        tracing::warn!("Changement de clé d'un projet interrompu : achèvement");
        return swap_in(dir, REKEY_FILE);
    }

    if project_db::opens_with_key(&dir.join(DB_FILE), project_key).await {
        tracing::warn!("Changement de clé d'un projet interrompu : copie abandonnée supprimée");
        return remove_db_files(&copy, false);
    }

    // Ni l'une ni l'autre ne s'ouvre : rien n'est supprimé.
    Err(unreadable().with_detail("Ni project.db ni la copie rechiffrée ne s'ouvrent avec la clé du projet"))
}

/// Rechiffre la base d'un projet avec `new_key`, en enregistrant la clé par
/// `save_key` entre la copie et son remplacement (voir plus haut).
///
/// Les bases ouvertes restent verrouillées pendant toute l'opération :
/// aucune écriture ne peut se glisser entre la copie et le remplacement.
pub async fn rekey_storage<T, F, Fut>(
    state: &AppState,
    project_id: &str,
    old_key: &SecretKey,
    new_key: &SecretKey,
    save_key: F,
) -> AppResult<T>
where
    F: FnOnce() -> Fut,
    Fut: std::future::Future<Output = AppResult<T>>,
{
    let dir = project_dir(state, project_id)?;
    let mut pools = state.project_pools.lock().await;

    let has_data = dir.join(DB_FILE).exists() || dir.join(REKEY_FILE).exists();

    if has_data {
        let pool = match pools.remove(project_id) {
            Some(pool) => pool,
            None => open_with_key(state, project_id, old_key).await?,
        };

        let copy = dir.join(REKEY_FILE);
        let _ = remove_db_files(&copy, false);

        let exported = export_encrypted(&pool, &copy, new_key).await;
        project_db::close_db(&pool).await;

        if let Err(error) = exported {
            let _ = remove_db_files(&copy, false);
            return Err(error);
        }
    }

    let saved = match save_key().await {
        Ok(saved) => saved,
        Err(error) => {
            let _ = remove_db_files(&dir.join(REKEY_FILE), false);
            return Err(error);
        }
    };

    if has_data {
        swap_in(&dir, REKEY_FILE)?;
    }

    drop(pools);
    tracing::info!("Projet rechiffré avec une nouvelle clé");

    Ok(saved)
}

/// Résultat d'un changement de visibilité.
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisibilityChange {
    pub project: Project,
    /// Devenu privé, mais sans copie de sécurité utilisable : les anciennes
    /// ont l'ancienne clé, et la nouvelle a échoué.
    pub backup_failed: bool,
}

/// Rend un projet privé ou public (voir `project_service::set_visibility`).
///
/// Public → privé : l'ancienne clé était gardée en clair dans `app.db` ; la
/// base est rechiffrée avec une clé neuve (voir [`rekey_storage`]). Les
/// copies d'avant ne se restaurent plus : une nouvelle est faite aussitôt.
pub async fn change_visibility(
    state: &AppState,
    project_id: &str,
    visibility: ProjectVisibility,
    confirm_name: Option<&str>,
) -> AppResult<VisibilityChange> {
    let (user, account_key) = state.require_session().await?;

    // Ouvre la base : vérifie l'accès et chiffre au besoin un projet privé
    // d'avant le chiffrement (sa clé doit exister pour être conservée).
    pool_for_request(state, project_id).await?;

    // Public → privé : l'ancienne clé était gardée en clair dans `app.db`.
    // La base est rechiffrée avec une clé neuve avant d'être rattachée au
    // compte, pour qu'une ancienne copie de `app.db` ne l'ouvre plus.
    if visibility == ProjectVisibility::Private {
        let viewer = state.viewer().await;
        let current = project_service::find_stored_for_viewer(&state.app_db, project_id, &viewer)
            .await?
            .ok_or_else(|| AppError::not_found("Projet non trouvé ou non autorisé.").with_key("project.notFound"))?;

        if current.is_public() {
            // Un projet public garde son nom en clair.
            if !project_service::name_confirmed(&current.name, confirm_name) {
                return Err(project_service::make_private_unconfirmed());
            }

            let old_key = project_service::project_key_for_viewer(&current, &viewer)?;
            let new_key = SecretKey::generate();

            let project = rekey_storage(state, project_id, &old_key, &new_key, || {
                project_service::set_visibility(
                    &state.app_db,
                    project_id,
                    &user.id,
                    &account_key,
                    visibility,
                    confirm_name,
                    Some(&new_key),
                )
            })
            .await?;

            // Le projet est déjà privé : un échec ici ne l'annule pas, il est
            // signalé à l'utilisateur.
            let copied = backup_service::write_backup(state, project_id, &viewer).await;
            if let Err(error) = &copied {
                tracing::error!(error = %error, "Copie de sécurité après « Rendre privé » impossible");
            }
            return Ok(VisibilityChange { project, backup_failed: copied.is_err() });
        }
    }

    let project = project_service::set_visibility(
        &state.app_db,
        project_id,
        &user.id,
        &account_key,
        visibility,
        confirm_name,
        None,
    )
    .await?;

    Ok(VisibilityChange { project, backup_failed: false })
}

// ----------------------------------------------------------------------------
// Chiffrement des projets d'avant le chiffrement
// ----------------------------------------------------------------------------

/// Chiffre un projet créé avant le chiffrement : sa base, son nom et sa
/// description.
///
/// Étapes, dans cet ordre (voir [`finish_interrupted_encryption`]) :
/// 1. copie chiffrée de la base en clair vers `project.db.encrypting` ;
/// 2. enregistrement de la clé du projet et des champs chiffrés, en une
///    seule requête ;
/// 3. remplacement de la base en clair par la copie chiffrée.
///
/// À aucun moment les données n'existent seulement sous une forme
/// incomplète.
///
/// L'appelant doit tenir le verrou `project_pools` : aucune ouverture du
/// projet ne peut avoir lieu pendant l'opération.
async fn encrypt_legacy_project(
    state: &AppState,
    project_id: &str,
    owner_id: &str,
    account_key: &SecretKey,
) -> AppResult<()> {
    // Relu sous le verrou : le projet a peut-être été chiffré entre-temps.
    let project = project_service::find_stored(&state.app_db, project_id, owner_id).await?.ok_or_else(not_found)?;

    if project.wrapped_key.is_some() {
        return Ok(());
    }

    let dir = project_dir(state, &project.id)?;

    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Impossible de créer le dossier du projet : {e}")))?;

    // Reste d'une tentative précédente interrompue avant l'étape 2.
    finish_interrupted_encryption(&dir, false)?;

    // Base en clair à chiffrer : dans le dossier du projet, ou encore dans
    // l'ancien dossier temporaire du système.
    let current = dir.join(DB_FILE);
    let legacy = legacy_dir(&project.id).join(DB_FILE);

    let source = if current.exists() {
        Some(current)
    } else if legacy.exists() {
        Some(legacy.clone())
    } else {
        None
    };

    let project_key = SecretKey::generate();

    // Étape 1 : copie chiffrée.
    if let Some(source) = &source {
        if !project_db::is_plaintext_sqlite(source) {
            return Err(AppError::internal("Base de projet ni en clair ni rattachée à une clé"));
        }

        let plain = open_db(source, None).await?;
        let exported = export_encrypted(&plain, &dir.join(ENCRYPTING_FILE), &project_key).await;
        project_db::close_db(&plain).await;

        if let Err(error) = exported {
            let _ = remove_db_files(&dir.join(ENCRYPTING_FILE), false);
            return Err(error);
        }
    }

    // Étape 2 : clé du projet et champs chiffrés.
    let revealed = project_service::reveal(project.clone(), account_key)?;
    let sealed = project_service::seal_text(account_key, &project.id, &revealed.name, &revealed.description)?;
    let wrapped_key = project_service::wrap_project_key(account_key, &project.id, &project_key)?;

    let result = sqlx::query(
        r#"
        UPDATE projects
        SET name = '', description = '',
            name_sealed = ?, description_sealed = ?, wrapped_key = ?
        WHERE id = ? AND wrapped_key IS NULL
        "#,
    )
    .bind(&sealed.name)
    .bind(&sealed.description)
    .bind(&wrapped_key)
    .bind(&project.id)
    .execute(&state.app_db)
    .await
    .map_err(|e| AppError::database(&e).with_detail(format!("Enregistrement de la clé du projet : {e}")))?;

    if result.rows_affected() == 0 {
        // Déjà chiffré entre-temps : la copie préparée ne sert pas.
        let _ = remove_db_files(&dir.join(ENCRYPTING_FILE), false);
        return Ok(());
    }

    // Étape 3 : la base chiffrée remplace la base en clair.
    if let Some(source) = &source {
        swap_in_encrypted_copy(&dir)?;

        if *source == legacy {
            let _ = remove_db_files(&legacy, true);

            if let Some(legacy_parent) = legacy.parent() {
                if let Err(e) = std::fs::remove_dir_all(legacy_parent) {
                    tracing::warn!(error = %e, "Ancien dossier temporaire du projet non supprimé");
                }
            }
        }

        mark_db_ready(state, &project.id).await?;
    }

    tracing::info!("Projet chiffré");

    Ok(())
}

/// Chiffre tous les projets d'avant le chiffrement d'un utilisateur.
///
/// Appelé à la connexion. Un échec est journalisé sans bloquer : le projet
/// sera chiffré à sa prochaine ouverture.
pub async fn encrypt_legacy_projects(state: &AppState, owner_id: &str, account_key: &SecretKey) {
    let projects = match project_service::list_stored_for_user(&state.app_db, owner_id).await {
        Ok(projects) => projects,
        Err(error) => {
            tracing::error!(error = %error, "Liste des projets à chiffrer impossible");
            return;
        }
    };

    for project in projects.iter().filter(|p| p.wrapped_key.is_none()) {
        // Même verrou que l'ouverture : pas de chiffrement pendant qu'une
        // commande ouvre ce projet.
        let _pools = state.project_pools.lock().await;

        if let Err(error) = encrypt_legacy_project(state, &project.id, owner_id, account_key).await {
            tracing::error!(
                error = %error,
                detail = error.detail().unwrap_or_default(),
                "Chiffrement d'un projet reporté"
            );
        }
    }
}

// ----------------------------------------------------------------------------
// Création, duplication, suppression
// ----------------------------------------------------------------------------

/// Crée le stockage chiffré d'un nouveau projet (dossier et base migrée).
///
/// En cas d'échec, rien ne reste sur le disque : l'appelant doit alors
/// annuler la création du projet.
pub async fn create_storage(state: &AppState, project_id: &str, project_key: &SecretKey) -> AppResult<()> {
    let dir = project_dir(state, project_id)?;

    let mut pools = state.project_pools.lock().await;

    let created = async {
        let pool = init_project_db(&dir, project_key).await?;
        mark_db_ready(state, project_id).await?;

        Ok::<SqlitePool, AppError>(pool)
    }
    .await;

    match created {
        Ok(pool) => {
            pools.insert(project_id.to_string(), pool);

            Ok(())
        }
        Err(error) => {
            let _ = std::fs::remove_dir_all(&dir);

            Err(error)
        }
    }
}

/// Duplique la base d'un projet vers un projet déjà créé (`target_id`),
/// chiffrée avec la clé de la copie.
///
/// En cas d'échec, le dossier de la copie est supprimé : l'appelant doit
/// alors annuler la création du projet copié.
pub async fn duplicate_storage(
    state: &AppState,
    source_id: &str,
    target_id: &str,
    viewer: &Viewer,
    target_key: &SecretKey,
) -> AppResult<()> {
    let source_pool = pool_for_viewer(state, source_id, viewer).await?;

    let dir = project_dir(state, target_id)?;

    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::io(&e).with_detail(format!("Impossible de créer le dossier du projet : {e}")))?;

    let copied = async {
        export_encrypted(&source_pool, &dir.join(DB_FILE), target_key).await?;

        let pool = init_project_db(&dir, target_key).await?;
        mark_db_ready(state, target_id).await?;

        Ok::<SqlitePool, AppError>(pool)
    }
    .await;

    match copied {
        Ok(pool) => {
            state.project_pools.lock().await.insert(target_id.to_string(), pool);

            Ok(())
        }
        Err(error) => {
            let _ = std::fs::remove_dir_all(&dir);

            Err(error)
        }
    }
}

/// Ferme la connexion ouverte à la base d'un projet (projet mis à la
/// corbeille). Les fichiers restent en place.
pub async fn close_pool(state: &AppState, project_id: &str) {
    let cached = state.project_pools.lock().await.remove(project_id);

    if let Some(pool) = cached {
        project_db::close_db(&pool).await;
    }
}

/// Nouveaux essais de suppression d'un dossier verrouillé, et leur écart.
const REMOVE_ATTEMPTS: u32 = 20;
const REMOVE_RETRY_DELAY: std::time::Duration = std::time::Duration::from_millis(50);

/// Supprime le stockage d'un projet : ferme sa connexion puis efface
/// son dossier (et un éventuel reste de l'ancien dossier temporaire).
///
/// Cette fonction n'échoue jamais : le projet est déjà supprimé de la base
/// de l'application, un fichier impossible à effacer est seulement journalisé.
pub async fn delete_storage(state: &AppState, project_id: &str) {
    if let Err(error) = crate::services::received_documents::forget_project(&state.app_db, project_id).await {
        tracing::warn!(error = %error, "Marques de documents reçus non effacées");
    }
    if let Err(error) = crate::services::external_backup_service::forget_project(&state.app_db, project_id).await {
        tracing::warn!(error = %error, "Suivi des copies externes non effacé");
    }

    let cached = state.project_pools.lock().await.remove(project_id);

    if let Some(pool) = cached {
        project_db::close_db(&pool).await;
    }

    // Suppression définitive : ses copies de sécurité partent avec lui.
    crate::services::backup_service::delete_backups(&state.data_dir, project_id);

    let Ok(dir) = project_dir(state, project_id) else {
        return;
    };

    // Sous Windows, un fichier de la base peut rester verrouillé un court
    // instant après la fermeture des connexions (fin de leurs fils,
    // antivirus) : on réessaie pendant une seconde au plus.
    for path in [dir, legacy_dir(project_id)] {
        for attempt in 1..=REMOVE_ATTEMPTS {
            match std::fs::remove_dir_all(&path) {
                Ok(()) => break,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => break,
                Err(_) if attempt < REMOVE_ATTEMPTS => tokio::time::sleep(REMOVE_RETRY_DELAY).await,
                Err(e) => {
                    tracing::warn!(
                        error = %e,
                        "Dossier de projet impossible à supprimer"
                    );
                }
            }
        }
    }
}
