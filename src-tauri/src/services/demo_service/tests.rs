//! Tests des projets d'exemple : données lisibles, construction complète
//! par les services, une seule création par espace, annulation propre en
//! cas d'échec, export et import .ganix.

use super::*;
use crate::db::init_app_db;
use crate::models::project::ProjectVisibility;
use crate::services::{auth_service, ganix_service};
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
    let dir = std::env::temp_dir().join(format!("ganis-demo-{}", uuid::Uuid::new_v4()));
    let app_db = init_app_db(&dir).await.unwrap();
    TestEnv { state: AppState::new(app_db, dir.clone()), dir }
}

/// Crée le premier compte et le compte « alice », connecté.
async fn alice(env: &TestEnv) -> Viewer {
    auth_service::setup_first_account(&env.state.app_db, "admin", "encre-grise-1234", None).await.unwrap();
    auth_service::register_user(&env.state.app_db, "alice", "plume-violette-1", None).await.unwrap();
    auth_service::login_user(&env.state, "alice", "plume-violette-1").await.unwrap();
    env.state.viewer().await
}

async fn count(pool: &SqlitePool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

/// Nombre de lignes de chaque table de la base d'un projet.
async fn table_counts(pool: &SqlitePool) -> BTreeMap<String, i64> {
    let tables: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_sqlx%'",
    )
    .fetch_all(pool)
    .await
    .unwrap();
    let mut out = BTreeMap::new();
    for table in tables {
        out.insert(table.clone(), count(pool, &format!("SELECT COUNT(*) FROM \"{table}\"")).await);
    }
    out
}

#[test]
fn every_example_parses() {
    for source in &SOURCES {
        let parsed = parse(source).unwrap_or_else(|e| panic!("{} : {e:?}", source.id));
        assert!(!parsed.data.project.name.is_empty());
        assert!(!parsed.data.card.highlights.is_empty());
    }
    assert_eq!(ids(), vec!["roman", "manga", "film", "serie", "webtoon"]);
    assert!(source("inconnu").is_err());
}

#[tokio::test]
async fn the_novel_is_complete_and_created_only_once() {
    let env = env().await;
    let viewer = Viewer::Guest;

    let first = create(&env.state, &viewer, "roman").await.unwrap();
    assert!(first.created);
    let project = &first.project;
    assert_eq!(project.project_type, ProjectType::Novel);
    assert_eq!(project.visibility, ProjectVisibility::Public);
    assert_eq!(project.status, ProjectStatus::InProgress);

    let pool = project_storage::pool_for_viewer(&env.state, &project.id, &viewer).await.unwrap();
    let parsed = parse(source("roman").unwrap()).unwrap();

    // Découpage : parties, chapitres, scènes, prologue et épilogue.
    let tree = structure::get_structure(&pool, ProjectType::Novel).await.unwrap();
    assert_eq!(tree.nodes.len(), 33);
    assert_eq!(tree.manuscript_goal, Some(50_000));
    assert!(tree.nodes.iter().all(|n| !n.summary.is_empty()), "chaque élément du découpage a un résumé");

    // Texte : chaque scène écrite, la dernière scène du chapitre 9 non.
    let manuscript = novel::manuscript_contents(&pool).await.unwrap();
    let words: i64 = manuscript.iter().map(|c| novel::count_words(&c.content)).sum();
    assert!(words > 9_000, "{words} mots");
    let scene_texts = parsed.texts.keys().filter(|k| k.starts_with("scène:")).count();
    assert_eq!(manuscript.iter().filter(|c| !c.content.is_empty()).count(), scene_texts);

    // La première scène garde son premier jet dans une version nommée.
    let s11 = parsed_node_id(&pool, "L'arrivée").await;
    let versions = history::list_versions(&pool, "structureNode", &s11).await.unwrap();
    assert!(versions.versions.iter().any(|v| v.name == "Premier jet"));

    assert_eq!(characters::list_characters(&pool).await.unwrap().len(), parsed.data.characters.len());
    assert_eq!(locations::list_locations(&pool).await.unwrap().len(), parsed.data.locations.len());
    assert_eq!(relations::list_relations(&pool).await.unwrap().len(), parsed.data.relations.len());
    assert_eq!(world::list_entries(&pool, Module::Item).await.unwrap().len(), parsed.data.items.len());
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM structure_documents").await, parsed.data.documents.len() as i64);
    assert!(novel::get_editorial(&pool).await.unwrap().pitch.starts_with("Hiver 2019"));

    // Les fiches désignées par un champ (souverain, origine…) existent.
    let locations_list = locations::list_locations(&pool).await.unwrap();
    // Les lieux sont rangés les uns dans les autres (massif › pic › observatoire…).
    let nested = locations_list.iter().filter(|l| l.parent_id.is_some()).count();
    assert_eq!(nested, parsed.data.locations.iter().filter(|l| l.get("parentId").is_some()).count());
    assert!(nested >= 10, "{nested} lieux rangés dans un autre");
    assert!(locations_list
        .iter()
        .all(|l| l.fields.get("firstAppearance").is_none_or(|id| tree.nodes.iter().any(|n| &n.id == id))));

    // Notes : documents valides qui finissent par un paragraphe.
    for summary in notes::list_notes(&pool).await.unwrap() {
        let note = notes::get_note(&pool, &summary.id).await.unwrap();
        let doc: Value = serde_json::from_str(&note.content).unwrap();
        assert_eq!(doc["type"], "doc");
        assert_eq!(doc["content"].as_array().unwrap().last().unwrap()["type"], "paragraph", "{}", note.title);
    }

    // Trame enregistrée, identifiants résolus.
    let plot = plot_service::get(&pool).await.unwrap();
    assert!(!plot.data.contains("\"@"), "référence non résolue dans la trame");

    // La construction ne compte pas comme une séance de travail.
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM work_days").await, 0);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM activity").await, 0);

    // Une seconde demande rend le même projet, sans rien créer.
    let again = create(&env.state, &viewer, "roman").await.unwrap();
    assert!(!again.created);
    assert_eq!(again.project.id, project.id);
    let listed = list(&env.state.app_db, &viewer).await.unwrap();
    assert_eq!(listed[0].project_id.as_deref(), Some(project.id.as_str()));
    assert_eq!(listed[1].project_id, None);
    assert_eq!(project_service::list_for_viewer(&env.state.app_db, &viewer).await.unwrap().len(), 1);
}

async fn parsed_node_id(pool: &SqlitePool, title: &str) -> String {
    sqlx::query_scalar("SELECT id FROM structure_nodes WHERE title = ?").bind(title).fetch_one(pool).await.unwrap()
}

#[tokio::test]
async fn the_manga_is_complete_with_its_script() {
    let env = env().await;
    let viewer = Viewer::Guest;
    let outcome = create(&env.state, &viewer, "manga").await.unwrap();
    assert!(outcome.created);
    assert_eq!(outcome.project.project_type, ProjectType::Manga);

    let pool = project_storage::pool_for_viewer(&env.state, &outcome.project.id, &viewer).await.unwrap();
    let parsed = parse(source("manga").unwrap()).unwrap();

    // Arc › Tome › Chapitre › Page.
    let tree = structure::get_structure(&pool, ProjectType::Manga).await.unwrap();
    assert_eq!(tree.levels.len(), 4);
    let pages = tree.nodes.iter().filter(|n| n.level == 3).count();
    assert_eq!(pages, parsed.pages.len());

    // Chaque case du scénario est enregistrée, avec ses textes.
    let panels = manga::script_panels(&pool).await.unwrap();
    let expected: usize = parsed.pages.iter().map(|p| p.panels.len()).sum();
    assert_eq!(panels.len(), expected);
    assert!(expected >= 150, "{expected} cases");
    let texts: usize = panels.iter().map(|p| p.texts.len()).sum();
    let expected_texts: usize = parsed.pages.iter().flat_map(|p| &p.panels).map(|p| p.texts.len()).sum();
    assert_eq!(texts, expected_texts);

    // Chapitres : objectif narratif et pages visées.
    let chapters: Vec<&StructureNode> = tree.nodes.iter().filter(|n| n.level == 2).collect();
    assert!(chapters.iter().all(|c| !c.narrative_goal.is_empty()), "chaque chapitre a un objectif narratif");

    // Les pages scénarisées sont reliées à leurs personnages et lieux.
    let links = node_links::list_links(&pool).await.unwrap();
    assert!(links.characters.len() >= pages);

    // Les niveaux portent les noms choisis, et les pages suivent leurs chapitres.
    let names: Vec<&str> = tree.levels.iter().map(|l| l.one.as_deref().unwrap_or_default()).collect();
    assert_eq!(names, ["Arc", "Tome", "Chapitre", "Page"]);
    assert!(chapters.iter().all(|c| c.page_goal.is_some()), "chaque chapitre a un nombre de pages visé");

    // Lieux rangés, objets et faune créés.
    let places = locations::list_locations(&pool).await.unwrap();
    assert_eq!(places.len(), parsed.data.locations.len());
    assert!(places.iter().filter(|l| l.parent_id.is_some()).count() >= 10);
    assert_eq!(world::list_entries(&pool, Module::Item).await.unwrap().len(), parsed.data.items.len());
    assert_eq!(world::list_entries(&pool, Module::Species).await.unwrap().len(), parsed.data.species.len());

    // Factions, peuples et magie : créés, activés, rangés en branches.
    for (module, list) in [
        (Module::Faction, &parsed.data.factions),
        (Module::People, &parsed.data.peoples),
        (Module::Magic, &parsed.data.magic),
    ] {
        let entries = world::list_entries(&pool, module).await.unwrap();
        assert_eq!(entries.len(), list.len(), "{}", module.kind());
        assert!(!list.is_empty(), "{} vide", module.kind());
        assert!(entries.iter().any(|e| e.parent_id.is_some()), "{} : aucune branche", module.kind());
        assert!(world::get_settings(&pool, module).await.unwrap().enabled, "{} désactivé", module.kind());
    }
    let world_links = crate::services::world_link_service::list_links(&pool).await.unwrap();
    for kind in ["faction", "people", "magic"] {
        assert!(world_links.iter().any(|l| l.target_kind == kind), "aucun lien vers {kind}");
    }
    assert!(characters::get_settings(&pool).await.unwrap().powers_enabled, "carte « Pouvoirs » activée");

    // Fabrication : pages hors récit des deux tomes, pages à toutes les étapes.
    let extras = crate::services::manga_production_service::list_extra_pages(&pool).await.unwrap();
    assert_eq!(extras.len(), parsed.data.extra_pages.len());
    assert!(extras.iter().all(|e| e.volume_id.is_some()));
    let nodes = structure::get_structure(&pool, ProjectType::Manga).await.unwrap().nodes;
    for stage in crate::services::manga_production_service::PRODUCTION_STAGES {
        assert!(nodes.iter().any(|n| n.production_stage.as_deref() == Some(stage)), "étape {stage} inutilisée");
    }

    // Glossaire : tous les termes créés, liés à des fiches.
    let terms = crate::services::glossary_service::list(&pool).await.unwrap();
    assert_eq!(terms.len(), parsed.data.glossary.len());
    assert!(!terms.is_empty() && terms.iter().all(|t| !t.links.is_empty() && !t.links[0].id.starts_with('@')));

    // Le synopsis garde la version envoyée à l'éditrice, plus courte que l'actuelle.
    let synopsis = synopsis_service::get_synopsis(&pool).await.unwrap();
    let versions = history::list_versions(&pool, "synopsis", &synopsis.id).await.unwrap();
    assert!(versions.versions.iter().any(|v| v.name.starts_with("Synopsis envoyé")));
    assert!(synopsis.content.contains("quarante-neuf jours"));

    // Trame : chaque événement placé sur une page ou un chapitre existe.
    let plot = plot_service::get(&pool).await.unwrap();
    assert!(!plot.data.contains("\"@"), "référence non résolue dans la trame");

    // Un personnage retiré à la corbeille, un animal devenu personnage en plus.
    let cast = characters::list_characters(&pool).await.unwrap();
    assert_eq!(cast.len(), parsed.data.characters.len() - 1 + parsed.data.animal_characters.len());
    assert!(manga::settings(&pool).await.unwrap().panel_words_max.is_some());

    // Tous les cadrages, rythmes et types de texte servent.
    for framing in manga::FRAMINGS {
        assert!(panels.iter().any(|p| p.framing == framing), "cadrage {framing} inutilisé");
    }
    for rhythm in manga::RHYTHMS {
        assert!(panels.iter().any(|p| p.rhythm.as_deref() == Some(rhythm)), "rythme {rhythm} inutilisé");
    }
    for kind in manga::TEXT_KINDS {
        assert!(panels.iter().flat_map(|p| &p.texts).any(|t| t.kind == kind), "texte {kind} inutilisé");
    }
    for status in manga::SCRIPT_STATUSES.iter().filter(|s| **s != "todo") {
        assert!(chapters.iter().any(|c| c.script_status.as_deref() == Some(*status)), "statut {status} inutilisé");
    }

    // Au moins vingt personnages. Kagami ne parle qu'une fois, Kiyoshi jamais ;
    // la version de page garde le premier jet, l'état actuel le texte final.
    assert!(cast.len() >= 20, "{} personnages", cast.len());
    let lines_of = |name: &str| {
        let id = &cast.iter().find(|c| c.first_name == name).unwrap().id;
        panels
            .iter()
            .flat_map(|p| &p.texts)
            .filter(|t| t.kind == "dialogue" && t.character_id.as_deref() == Some(id.as_str()))
            .count()
    };
    assert_eq!(lines_of("Kagami"), 1, "« J'AI FAIM. »");
    assert_eq!(lines_of("Kiyoshi"), 0, "Kiyoshi ne parle jamais");
    let versioned: String = sqlx::query_scalar("SELECT item_id FROM versions WHERE name = 'Premier jet de la page'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let list = history::list_versions(&pool, "structureNode", &versioned).await.unwrap();
    assert!(list.versions[0].data["manga_panels"].as_str().unwrap().contains("en courant vers le phare"));
    assert!(!list.current["manga_panels"].as_str().unwrap().contains("en courant vers le phare"));

    // Corbeille, journal et calendrier sont peuplés.
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM trash").await, parsed.data.trash.len() as i64);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM work_days").await, parsed.data.work_days.len() as i64);
    assert!(count(&pool, "SELECT COUNT(*) FROM activity").await > 0);

    // Frise chronologique : chaque événement a son année, le calendrier a ses époques.
    let plot: serde_json::Value =
        serde_json::from_str(&crate::services::plot_service::get(&pool).await.unwrap().data).unwrap();
    assert!(plot["events"].as_array().unwrap().iter().all(|e| e["year"].is_i64()));
    assert!(plot["eras"].as_array().unwrap().len() >= 3);
    assert_eq!(plot["yearLabel"], "an");
    let born: i64 = count(&pool, "SELECT COUNT(*) FROM characters WHERE fields LIKE '%birthDate%'").await;
    assert!(born >= 10, "{born} personnages ont une date de naissance");

    // Arcs des personnages : un par personnage décrit, étapes placées dans le découpage.
    let arcs = crate::services::character_arc_service::list(&pool).await.unwrap();
    assert_eq!(arcs.len(), parsed.data.arcs.len());
    let node_ids: std::collections::HashSet<String> =
        structure::get_structure(&pool, ProjectType::Manga).await.unwrap().nodes.into_iter().map(|n| n.id).collect();
    for arc in &arcs {
        assert!(count(&pool, &format!("SELECT COUNT(*) FROM characters WHERE id = '{}'", arc.character_id)).await == 1);
        let doc: serde_json::Value = serde_json::from_str(&arc.data).unwrap();
        for beat in doc["beats"].as_array().unwrap() {
            assert!(beat["id"].is_string());
            assert!(node_ids.contains(beat["nodeId"].as_str().unwrap()), "étape placée hors du découpage");
        }
    }

    // Planches d'inspiration : leurs images sont celles de la galerie.
    let boards = crate::services::board_service::list(&pool).await.unwrap();
    assert_eq!(boards.len(), parsed.data.boards.len());
    let gallery_ids: Vec<String> = sqlx::query_scalar("SELECT id FROM project_images").fetch_all(&pool).await.unwrap();
    let mut placed = 0;
    for board in &boards {
        let doc: serde_json::Value = serde_json::from_str(&board.data).unwrap();
        for item in doc["items"].as_array().unwrap() {
            if item["kind"] == "image" {
                assert!(gallery_ids.contains(&item["imageId"].as_str().unwrap().to_owned()));
                placed += 1;
            }
        }
    }
    assert!(placed >= 10, "{placed} images placées sur les planches");
    // Chaque planche est liée à des éléments du projet (personnages, lieux, découpage, notes…).
    for board in &boards {
        let doc: serde_json::Value = serde_json::from_str(&board.data).unwrap();
        let links = doc["links"].as_array().unwrap();
        assert!(!links.is_empty(), "planche sans lien : {}", board.name);
        assert!(links.iter().all(|l| !l["id"].as_str().unwrap().starts_with('@')), "référence non résolue");
    }
}

#[tokio::test]
async fn each_space_has_its_own_example_and_trash_allows_a_new_one() {
    let env = env().await;
    let public = create(&env.state, &Viewer::Guest, "roman").await.unwrap().project;

    let account = alice(&env).await;
    // Le compte ne voit pas l'exemple public comme le sien : il en crée un privé.
    let private = create(&env.state, &account, "roman").await.unwrap();
    assert!(private.created);
    assert_ne!(private.project.id, public.id);
    assert_eq!(private.project.visibility, ProjectVisibility::Private);
    assert_eq!(
        project_service::find_demo_for_viewer(&env.state.app_db, "roman", &account).await.unwrap(),
        Some(private.project.id.clone())
    );
    assert_eq!(
        project_service::find_demo_for_viewer(&env.state.app_db, "roman", &Viewer::Guest).await.unwrap(),
        Some(public.id.clone())
    );

    // L'exemple modifié n'est jamais remplacé…
    let pool = project_storage::pool_for_viewer(&env.state, &private.project.id, &account).await.unwrap();
    synopsis_service::update_synopsis(&pool, "<p>Mon synopsis</p>", &[], &[], &[]).await.unwrap();
    let again = create(&env.state, &account, "roman").await.unwrap();
    assert!(!again.created);
    assert_eq!(synopsis_service::get_synopsis(&pool).await.unwrap().content, "<p>Mon synopsis</p>");

    // … mais, une fois à la corbeille, on peut en recréer un neuf.
    project_service::trash_for_viewer(&env.state.app_db, &private.project.id, &account, None).await.unwrap();
    let fresh = create(&env.state, &account, "roman").await.unwrap();
    assert!(fresh.created);
    assert_ne!(fresh.project.id, private.project.id);
}

#[tokio::test]
async fn a_failed_build_leaves_nothing_behind() {
    const BROKEN: Source = Source {
        id: "cassé",
        data: r#"{"format":1,"project":{"name":"Cassé","description":"","type":"novel","status":"preparing"},
                  "card":{"pitch":"","highlights":[]},
                  "structure":{"nodes":[{"key":"a","title":"A"}]},
                  "characters":[{"key":"x","firstName":"X","lastName":"","role":"main","status":"alive","fields":{"firstAppearance":"@node:inconnu"}}]}"#,
        texts: &[],
    };
    let env = env().await;
    let error = create_from(&env.state, &Viewer::Guest, &BROKEN).await.unwrap_err();
    assert!(format!("{error:?}").contains("@node:inconnu"));
    assert_eq!(count(&env.state.app_db, "SELECT COUNT(*) FROM projects").await, 0);
    let leftovers = std::fs::read_dir(env.dir.join("projets")).map(|d| d.count()).unwrap_or(0);
    assert_eq!(leftovers, 0, "aucun dossier de projet ne doit rester");
}

#[tokio::test]
async fn examples_survive_a_ganix_export_and_import() {
    let env = env().await;
    let account = alice(&env).await;
    let (user, key) = env.state.require_session().await.unwrap();

    for demo in ids() {
        let original = create(&env.state, &account, demo).await.unwrap().project;
        let pool = project_storage::pool_for_viewer(&env.state, &original.id, &account).await.unwrap();
        let file = env.dir.join(ganix_service::suggested_file_name(&original.name));
        ganix_service::write_ganix(&pool, &original, &file, &ganix_service::work_dir(&env.dir)).await.unwrap();

        let preview = ganix_service::stage_import(&env.dir, &env.state.app_db, &user.id, &file).await.unwrap();
        let copy = ganix_service::confirm_import(
            &env.state,
            &user.id,
            &key,
            &preview.staging_id,
            ganix_service::ImportMode::Copy,
        )
        .await
        .unwrap()
        .project;
        let copy_pool = project_storage::pool_for_viewer(&env.state, &copy.id, &account).await.unwrap();

        assert_eq!(
            table_counts(&copy_pool).await,
            table_counts(&pool).await,
            "{demo} : contenu différent après import"
        );
        // La copie importée est un projet ordinaire, pas l'exemple.
        assert_eq!(
            project_service::find_demo_for_viewer(&env.state.app_db, demo, &account).await.unwrap(),
            Some(original.id.clone())
        );
    }
}

/// Au moins dix éléments dans chaque module de chaque exemple : personnages,
/// lieux, les cinq modules du monde, découpage, notes, post-it, trame,
/// glossaire, documents, galerie.
async fn assert_every_module_has_ten(pool: &SqlitePool, demo: &str) {
    for (what, sql) in [
        ("personnages", "SELECT COUNT(*) FROM characters"),
        ("lieux", "SELECT COUNT(*) FROM locations"),
        ("objets", "SELECT COUNT(*) FROM items"),
        ("faune et flore", "SELECT COUNT(*) FROM species"),
        ("factions", "SELECT COUNT(*) FROM factions"),
        ("peuples", "SELECT COUNT(*) FROM peoples"),
        ("magie", "SELECT COUNT(*) FROM magic_systems"),
        ("découpage", "SELECT COUNT(*) FROM structure_nodes"),
        ("notes", "SELECT COUNT(*) FROM notes"),
        ("post-it", "SELECT COUNT(*) FROM sticky_notes"),
        ("glossaire", "SELECT COUNT(*) FROM glossary_terms"),
        ("documents", "SELECT COUNT(*) FROM structure_documents"),
        ("galerie", "SELECT COUNT(*) FROM project_images"),
        ("relations", "SELECT COUNT(*) FROM character_relations"),
    ] {
        let n = count(pool, sql).await;
        assert!(n >= 10, "{demo} : {what} : {n} au lieu d'au moins 10");
    }
    let plot: String = sqlx::query_scalar("SELECT data FROM plot WHERE id = 'default'").fetch_one(pool).await.unwrap();
    let events = serde_json::from_str::<Value>(&plot).unwrap()["events"].as_array().map(Vec::len).unwrap_or(0);
    assert!(events >= 10, "{demo} : trame : {events} événements au lieu d'au moins 10");
}

#[tokio::test]
async fn every_example_fills_every_module() {
    let env = env().await;
    for demo in ids() {
        let project = create(&env.state, &Viewer::Guest, demo)
            .await
            .unwrap_or_else(|e| panic!("{demo} : {e} ({})", e.detail().unwrap_or_default()))
            .project;
        let pool = project_storage::pool_for_viewer(&env.state, &project.id, &Viewer::Guest).await.unwrap();
        assert_every_module_has_ten(&pool, demo).await;
    }
}

#[tokio::test]
async fn the_webtoon_is_complete_with_its_script() {
    let env = env().await;
    let outcome = create(&env.state, &Viewer::Guest, "webtoon").await.unwrap();
    assert_eq!(outcome.project.project_type, ProjectType::Webtoon);
    let pool = project_storage::pool_for_viewer(&env.state, &outcome.project.id, &Viewer::Guest).await.unwrap();
    let parsed = parse(source("webtoon").unwrap()).unwrap();

    // Saison › Épisode › Séquence ; la séquence coupée est à la corbeille.
    let tree = structure::get_structure(&pool, ProjectType::Webtoon).await.unwrap();
    assert_eq!(tree.levels.len(), 3);
    assert_eq!(tree.nodes.iter().filter(|n| n.level == 2).count(), parsed.pages.len() - 1);
    assert!(
        tree.nodes.iter().filter(|n| n.level == 1).all(|e| !e.narrative_goal.is_empty()),
        "chaque épisode a un objectif narratif"
    );

    // Chaque case du scénario est enregistrée, avec ses textes.
    let panels = manga::script_panels(&pool).await.unwrap();
    let expected: usize = parsed.pages.iter().map(|p| p.panels.len()).sum();
    assert_eq!(panels.len(), expected);
    assert!(expected >= 60, "{expected} cases");
    let texts: usize = panels.iter().map(|p| p.texts.len()).sum();
    assert_eq!(texts, parsed.pages.iter().flat_map(|p| &p.panels).map(|p| p.texts.len()).sum::<usize>());
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM project_logo").await, 1);
}

#[tokio::test]
async fn the_film_and_the_series_have_their_screenplay() {
    let env = env().await;
    for (demo, kind) in [("film", ProjectType::Film), ("serie", ProjectType::Series)] {
        let project = create(&env.state, &Viewer::Guest, demo).await.unwrap().project;
        assert_eq!(project.project_type, kind);
        let pool = project_storage::pool_for_viewer(&env.state, &project.id, &Viewer::Guest).await.unwrap();
        let parsed = parse(source(demo).unwrap()).unwrap();
        assert!(parsed.scenes.len() >= 10, "{demo} : au moins dix scènes");
        // Chaque scène écrite a son scénario, ses personnages et son lieu.
        let blocks = count(&pool, "SELECT COUNT(*) FROM series_scene_blocks").await;
        assert_eq!(blocks as usize, parsed.scenes.iter().map(|s| s.blocks.len()).sum::<usize>());
        assert!(count(&pool, "SELECT COUNT(*) FROM structure_nodes WHERE scene_place IS NOT NULL").await >= 10);
        assert!(count(&pool, "SELECT COUNT(*) FROM structure_node_characters WHERE state <> ''").await >= 10);
        assert!(count(&pool, "SELECT COUNT(*) FROM structure_node_entries").await >= 10);
        assert!(count(&pool, "SELECT COUNT(*) FROM structure_nodes WHERE episode_status IS NOT NULL").await >= 3);
        assert!(count(&pool, "SELECT COUNT(*) FROM gallery_folders").await >= 3);
        assert_eq!(count(&pool, "SELECT COUNT(*) FROM project_logo").await, 1);
    }
    let other = super::tests::env().await;
    let film = create(&other.state, &Viewer::Guest, "film").await.unwrap().project;
    let pool = project_storage::pool_for_viewer(&other.state, &film.id, &Viewer::Guest).await.unwrap();
    let details = crate::services::series_service::film_details(&pool).await.unwrap();
    assert_eq!(details.runtime_goal, Some(105));
    assert!(!details.logline.is_empty() && !details.writer.is_empty());
}
