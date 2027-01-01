//! Réglages, liens du glossaire, fiche du film et dépouillement illisibles :
//! une donnée abîmée n'est pas une donnée vide, rien ne s'écrit par-dessus.

use crate::db::migrations::{run_migrations, PROJECT_MIGRATOR};
use crate::error::AppError;
use crate::models::project::ProjectType;
use crate::services::glossary_service::{self, GlossaryInput, GlossaryLink};
use crate::services::location_service::CustomTypeInput;
use crate::services::series_service::{self, FilmDetails, SceneBreakdown};
use crate::services::world_service::{self, Module};
use crate::services::{character_service, location_service, structure_service};
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

/// JSON coupé, et JSON valable mais d'une autre forme.
const BROKEN: [&str; 2] = [r#"{"status":["Ruines englou"#, "42"];

async fn pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
    sqlx::query("PRAGMA foreign_keys = ON").execute(&pool).await.unwrap();
    run_migrations(&pool, &PROJECT_MIGRATOR).await.unwrap();
    pool
}

fn types(name: &str) -> Vec<CustomTypeInput> {
    vec![serde_json::from_value(serde_json::json!({ "name": name, "category": "built" })).unwrap()]
}

async fn damage(pool: &SqlitePool, table: &str, column: &str, raw: &str) {
    let done = sqlx::query(&format!("UPDATE {table} SET {column} = ?")).bind(raw).execute(pool).await.unwrap();
    assert_eq!(done.rows_affected(), 1, "{table}.{column}");
}

async fn stored(pool: &SqlitePool, table: &str, column: &str) -> String {
    sqlx::query_scalar(&format!("SELECT {column} FROM {table}")).fetch_one(pool).await.unwrap()
}

fn assert_refused<T>(result: Result<T, AppError>, what: &str) {
    let error = result.err().unwrap_or_else(|| panic!("{what} : écriture acceptée par-dessus des données illisibles"));
    assert_eq!(error.key, Some("stored.unreadable"), "{what}");
}

#[tokio::test]
async fn unreadable_character_lists_are_never_overwritten() {
    let pool = pool().await;
    let values = ["Exilée".to_owned()];
    character_service::set_list(&pool, "status", Some(&values)).await.unwrap();
    for raw in BROKEN {
        damage(&pool, "character_settings", "lists", raw).await;
        let result = character_service::set_list(&pool, "status", Some(&values)).await;
        assert_eq!(stored(&pool, "character_settings", "lists").await, raw);
        assert_refused(result, "listes des personnages");
        // Les autres réglages restent modifiables.
        character_service::set_powers_enabled(&pool, true).await.unwrap();
        assert_eq!(stored(&pool, "character_settings", "lists").await, raw);
    }
}

/// Une liste et les types ajoutés sont deux réglages : écrire l'un ne
/// réécrit pas l'autre.
#[tokio::test]
async fn unreadable_place_settings_are_never_overwritten() {
    let pool = pool().await;
    let values = ["Englouti".to_owned()];
    location_service::set_custom_types(&pool, &types("Phare")).await.unwrap();
    for raw in BROKEN {
        damage(&pool, "location_settings", "custom_types", raw).await;
        location_service::set_list(&pool, "status", Some(&values)).await.unwrap();
        assert_eq!(stored(&pool, "location_settings", "custom_types").await, raw, "types, en changeant une liste");
        let result = location_service::set_custom_types(&pool, &types("Port")).await;
        assert_eq!(stored(&pool, "location_settings", "custom_types").await, raw);
        assert_refused(result, "types de lieux");

        damage(&pool, "location_settings", "custom_types", "[]").await;
        damage(&pool, "location_settings", "lists", raw).await;
        location_service::set_custom_types(&pool, &types("Port")).await.unwrap();
        assert_eq!(stored(&pool, "location_settings", "lists").await, raw, "listes, en changeant un type");
        let result = location_service::set_list(&pool, "status", None).await;
        assert_eq!(stored(&pool, "location_settings", "lists").await, raw);
        assert_refused(result, "listes des lieux");
        damage(&pool, "location_settings", "lists", "{}").await;
    }
}

#[tokio::test]
async fn unreadable_world_settings_are_never_overwritten() {
    let pool = pool().await;
    let values = ["Perdue".to_owned()];
    let input = |name: &str| -> Vec<CustomTypeInput> {
        vec![serde_json::from_value(
            serde_json::json!({ "name": name, "category": Module::Item.catalog().categories[0] }),
        )
        .unwrap()]
    };
    world_service::set_custom_types(&pool, Module::Item, &input("Lame")).await.unwrap();
    for raw in BROKEN {
        damage(&pool, "item_settings", "custom_types", raw).await;
        damage(&pool, "item_settings", "lists", raw).await;
        let result = world_service::set_custom_types(&pool, Module::Item, &input("Arc")).await;
        assert_eq!(stored(&pool, "item_settings", "custom_types").await, raw);
        assert_refused(result, "types d'objets");
        let result = world_service::set_list(&pool, Module::Item, "status", Some(&values)).await;
        assert_eq!(stored(&pool, "item_settings", "lists").await, raw);
        assert_refused(result, "listes des objets");
    }
}

/// Corriger la définition garde les liens abîmés ; en choisir de nouveaux
/// est refusé.
#[tokio::test]
async fn unreadable_glossary_links_are_never_overwritten() {
    let pool = pool().await;
    let hero = character_service::create_character(
        &pool,
        &serde_json::from_value(
            serde_json::json!({ "firstName": "Lina", "lastName": "", "role": "main", "status": "alive" }),
        )
        .unwrap(),
    )
    .await
    .unwrap()
    .id;
    let link = GlossaryLink { kind: "character".into(), id: hero };
    let input = GlossaryInput { term: "Éther".into(), links: vec![link.clone()], ..Default::default() };
    let id = glossary_service::create(&pool, &input).await.unwrap().id;
    for raw in BROKEN {
        damage(&pool, "glossary_terms", "links", raw).await;
        let text = GlossaryInput { term: "Éther".into(), definition: "Souffle".into(), ..Default::default() };
        let saved = glossary_service::update(&pool, &id, &text).await.unwrap();
        assert_eq!(saved.definition, "Souffle");
        assert_eq!(stored(&pool, "glossary_terms", "links").await, raw);

        let result = glossary_service::update(&pool, &id, &input).await;
        assert_eq!(stored(&pool, "glossary_terms", "links").await, raw);
        assert_refused(result, "liens du glossaire");
    }
}

/// Le reste de la fiche du film s'enregistre ; les parties abîmées restent.
#[tokio::test]
async fn unreadable_film_details_are_never_overwritten() {
    let pool = pool().await;
    let first = FilmDetails { logline: "Un phare".into(), ..Default::default() };
    series_service::set_film_details(&pool, &first).await.unwrap();
    for column in ["beats", "revision", "locked_numbers"] {
        for raw in BROKEN {
            damage(&pool, "film_details", column, raw).await;
            let read = series_service::film_details(&pool).await.unwrap();
            let input = FilmDetails { logline: "Un phare éteint".into(), ..read };
            let saved = series_service::set_film_details(&pool, &input).await.unwrap();
            assert_eq!(saved.logline, "Un phare éteint");
            assert_eq!(stored(&pool, "film_details", column).await, raw, "{column}");
        }
        damage(&pool, "film_details", column, "{}").await;
        sqlx::query("UPDATE film_details SET revision = NULL").execute(&pool).await.unwrap();
    }
    damage(&pool, "film_details", "locked_numbers", BROKEN[0]).await;
    let input = FilmDetails { locked_numbers: [("s1".to_owned(), "12A".to_owned())].into(), ..first };
    let result = series_service::set_film_details(&pool, &input).await;
    assert_eq!(stored(&pool, "film_details", "locked_numbers").await, BROKEN[0]);
    assert_refused(result, "numéros verrouillés");
}

#[tokio::test]
async fn an_unreadable_breakdown_is_never_overwritten() {
    let pool = pool().await;
    let scene = structure_service::create_node(&pool, ProjectType::Film, None, 0, "Scène", None).await.unwrap().id;
    let full = SceneBreakdown { props: "Lanterne".into(), ..Default::default() };
    series_service::set_breakdown(&pool, &scene, &full).await.unwrap();
    for raw in BROKEN {
        damage(&pool, "scene_breakdowns", "data", raw).await;
        for input in [&full, &SceneBreakdown::default()] {
            let result = series_service::set_breakdown(&pool, &scene, input).await;
            assert_eq!(stored(&pool, "scene_breakdowns", "data").await, raw);
            assert_refused(result, "dépouillement");
        }
    }
}
