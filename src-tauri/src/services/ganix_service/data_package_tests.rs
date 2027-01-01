use super::*;
use crate::services::character_service::CharacterInput;
use crate::services::location_service::{CustomTypeInput, LocationInput};
use crate::services::world_link_service::WorldLinkInput;
use crate::services::world_service::WorldEntryInput;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\nimage";

async fn pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
    sqlx::query("PRAGMA foreign_keys = ON").execute(&pool).await.unwrap();
    run_migrations(&pool, &PROJECT_MIGRATOR).await.unwrap();
    pool
}

fn path(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("ganis-data-{name}-{}.ganixpkg", new_id()))
}

fn fields(values: &[(&str, &str)]) -> BTreeMap<String, String> {
    values.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect()
}

async fn character(pool: &SqlitePool, first: &str, values: &[(&str, &str)]) -> String {
    let input = CharacterInput {
        first_name: first.to_owned(),
        last_name: "Venn".to_owned(),
        role: "main".to_owned(),
        status: "alive".to_owned(),
        fields: fields(values),
    };
    character_service::create_character(pool, &input).await.unwrap().id
}

async fn location(pool: &SqlitePool, name: &str, parent: Option<&str>, values: &[(&str, &str)]) -> String {
    let input = LocationInput {
        name: name.to_owned(),
        kind: location_service::catalog().types[0].id.clone(),
        parent_id: parent.map(str::to_owned),
        status: String::new(),
        fields: fields(values),
    };
    location_service::create_location(pool, &input).await.unwrap().id
}

async fn entry(
    pool: &SqlitePool,
    module: Module,
    name: &str,
    kind: &str,
    nature: Option<&str>,
    parent: Option<&str>,
) -> String {
    let input = WorldEntryInput {
        name: name.to_owned(),
        kind: kind.to_owned(),
        nature: nature.map(str::to_owned),
        parent_id: parent.map(str::to_owned),
        status: String::new(),
        fields: BTreeMap::new(),
    };
    world_service::create_entry(pool, module, &input).await.unwrap().id
}

async fn count(pool: &SqlitePool, table: &str) -> i64 {
    sqlx::query_scalar(&format!("SELECT COUNT(*) FROM {table}")).fetch_one(pool).await.unwrap()
}

struct Source {
    pool: SqlitePool,
    aldric: String,
    mira: String,
    city: String,
    tower: String,
    sword: String,
    wolf: String,
    fang: String,
}

/// Projet d'origine : deux personnages liés, un lieu dans un autre, un objet
/// d'un type ajouté, un animal qui est aussi un personnage.
async fn source() -> Source {
    let pool = pool().await;
    let city = location(&pool, "Brume", None, &[]).await;
    character_service::set_powers_enabled(&pool, true).await.unwrap();
    let aldric =
        character(&pool, "Aldric", &[("origin", &city), ("notes", "Deux\r\nlignes\u{a0}!"), ("powers", "Feu")]).await;
    let mira = character(&pool, "Mira", &[("origin", "Un village oublié")]).await;
    let tower = location(&pool, "Tour", Some(&city), &[("ruler", &aldric)]).await;

    let category = Module::Item.catalog().categories[0].clone();
    let types = [CustomTypeInput { id: None, name: "Relique".to_owned(), category }];
    let settings = world_service::set_custom_types(&pool, Module::Item, &types).await.unwrap();
    let sword = entry(&pool, Module::Item, "Excalibur", &settings.custom_types[0].id, None, None).await;

    let species_type = &Module::Species.catalog().types[0].id;
    let wolf = entry(&pool, Module::Species, "Loup", species_type, Some("species"), None).await;
    let fang = entry(&pool, Module::Species, "Croc", species_type, Some("individual"), Some(&wolf)).await;
    world_service::set_character(&pool, Module::Species, &fang, Some(&mira)).await.unwrap();

    for (sql, from, to) in [
        (
            "INSERT INTO character_relations (id, source_id, target_id, type, label, description, directed, \
             intensity, sentiment, created_at, updated_at) \
             VALUES ('r1', ?, ?, 'friendship', 'Amis', '', 0, 4, 'positive', 'x', 'x')",
            &aldric,
            &mira,
        ),
        (
            "INSERT INTO character_locations (id, character_id, location_id, type, label, description, created_at, \
             updated_at) VALUES ('p1', ?, ?, 'lives', '', '', 'x', 'x')",
            &aldric,
            &tower,
        ),
    ] {
        sqlx::query(sql).bind(from).bind(to).execute(&pool).await.unwrap();
    }
    let link = WorldLinkInput {
        source_kind: "character".to_owned(),
        source_id: aldric.clone(),
        target_kind: "item".to_owned(),
        target_id: sword.clone(),
        kind: "owns".to_owned(),
        label: "depuis toujours".to_owned(),
        description: String::new(),
        since_node: None,
        until_node: None,
    };
    world_link_service::create_link(&pool, &link).await.unwrap();

    let image = b64().encode(PNG);
    character_service::set_portrait(&pool, &aldric, &image).await.unwrap();
    character_service::add_gallery_image(&pool, &aldric, &image).await.unwrap();
    world_service::add_gallery_image(&pool, Module::Item, &sword, &image, Some("La lame")).await.unwrap();
    let frame = Frame { x: 33.3, y: 12.7, zoom: 1.7 };
    image_frame_service::set(&pool, &format!("character:{aldric}"), Some(frame)).await.unwrap();

    Source { pool, aldric, mira, city, tower, sword, wolf, fang }
}

fn draft(sheets: &[SheetRef]) -> DataPackageDraft {
    DataPackageDraft {
        name: "Mon manga — données".to_owned(),
        description: String::new(),
        author: None,
        source_project_type: Some("manga".to_owned()),
        sheets: sheets.to_vec(),
    }
}

impl Source {
    fn all(&self) -> Vec<SheetRef> {
        vec![
            SheetRef::new("character", &self.aldric),
            SheetRef::new("character", &self.mira),
            SheetRef::new("location", &self.city),
            SheetRef::new("location", &self.tower),
            SheetRef::new("item", &self.sword),
            SheetRef::new("species", &self.wolf),
            SheetRef::new("species", &self.fang),
        ]
    }

    async fn export(&self, sheets: &[SheetRef], target: &Path) -> DataExportReport {
        let info = draft(sheets).info().unwrap();
        write_data_package(&self.pool, &info, sheets, target).await.unwrap()
    }
}

#[tokio::test]
async fn tout_est_repris_avec_les_liens_et_les_images() {
    let source = source().await;
    assert_eq!(project_sheets(&source.pool).await.unwrap().links.len(), 8);
    let file = path("complet");
    let report = source.export(&source.all(), &file).await;
    assert_eq!((report.sheets, report.images, report.links_left_out, report.skipped), (7, 3, 0, 0));
    assert!(is_data_package(&file).unwrap());
    // Un paquet de données n'est jamais lu comme un paquet de modèles.
    assert!(read_package(&file).is_err());

    let package = read_data_package(&file).unwrap();
    let target = pool().await;
    let report = import_data_package(&target, &file, &package.fingerprint, &source.all()).await.unwrap();
    assert_eq!((report.sheets.len(), report.links_left_out), (7, 0));
    assert_eq!(report.modules_enabled, ["item", "species"]);
    assert!(report.powers_enabled);
    assert!(character_service::get_settings(&target).await.unwrap().powers_enabled);

    // Nouveaux identifiants, liens vers les nouvelles fiches.
    let characters = character_service::list_characters(&target).await.unwrap();
    let aldric = characters.iter().find(|c| c.first_name == "Aldric").unwrap();
    let mira = characters.iter().find(|c| c.first_name == "Mira").unwrap();
    assert_ne!(aldric.id, source.aldric);
    assert_eq!(aldric.last_name, "VENN");
    assert_eq!(aldric.fields["notes"], "Deux\r\nlignes\u{a0}!");
    assert_eq!(mira.fields["origin"], "Un village oublié");

    let locations = location_service::list_locations(&target).await.unwrap();
    let city = locations.iter().find(|l| l.name == "Brume").unwrap();
    let tower = locations.iter().find(|l| l.name == "Tour").unwrap();
    assert_eq!(aldric.fields["origin"], city.id);
    assert_eq!(tower.parent_id.as_deref(), Some(city.id.as_str()));
    assert_eq!(tower.fields["ruler"], aldric.id);

    let species = world_service::list_entries(&target, Module::Species).await.unwrap();
    let fang = species.iter().find(|s| s.name == "Croc").unwrap();
    let wolf = species.iter().find(|s| s.name == "Loup").unwrap();
    assert_eq!(fang.parent_id.as_deref(), Some(wolf.id.as_str()));
    assert_eq!(fang.character_id.as_deref(), Some(mira.id.as_str()));
    assert_eq!((fang.nature.as_deref(), wolf.nature.as_deref()), (Some("individual"), Some("species")));

    let settings = world_service::get_settings(&target, Module::Item).await.unwrap();
    assert!(settings.enabled && !settings.categories.is_empty());
    let sword = &world_service::list_entries(&target, Module::Item).await.unwrap()[0];
    assert_eq!(settings.custom_types[0].name, "Relique");
    assert_eq!(sword.kind, settings.custom_types[0].id);
    let gallery = world_service::list_gallery(&target, Module::Item, &sword.id).await.unwrap();
    assert_eq!(gallery[0].caption.as_deref(), Some("La lame"));

    let relation = &relation_service::list_relations(&target).await.unwrap()[0];
    assert_eq!((&relation.source_id, &relation.target_id), (&aldric.id, &mira.id));
    assert_eq!(character_location_service::list_links(&target).await.unwrap()[0].location_id, tower.id);
    let link = &world_link_service::list_links(&target).await.unwrap()[0];
    assert_eq!((&link.source_id, &link.target_id), (&aldric.id, &sword.id));

    let portrait = character_service::get_portrait(&target, &aldric.id).await.unwrap().unwrap();
    assert_eq!(b64().decode(portrait.data).unwrap(), PNG);
    let frames = image_frame_service::list(&target).await.unwrap();
    assert_eq!((frames[0].key.clone(), frames[0].zoom), (format!("character:{}", aldric.id), 1.7));

    // Importer deux fois : les fiches s'ajoutent, le type n'est pas doublé.
    let again = import_data_package(&target, &file, &package.fingerprint, &source.all()).await.unwrap();
    assert!(again.modules_enabled.is_empty() && !again.powers_enabled);
    assert_eq!(count(&target, "characters").await, 4);
    assert_eq!(world_service::get_settings(&target, Module::Item).await.unwrap().custom_types.len(), 1);
    std::fs::remove_file(&file).unwrap();
}

#[tokio::test]
async fn les_fiches_non_choisies_restent_dehors() {
    let source = source().await;
    let file = path("partiel");
    // Aldric seul : origine, dirigeant de la tour, amitié, domicile, épée.
    let only = [SheetRef::new("character", &source.aldric)];
    let report = source.export(&only, &file).await;
    assert_eq!((report.sheets, report.links_left_out), (1, 5));
    let package = read_data_package(&file).unwrap();
    assert_eq!(package.data.sheets[0].fields["origin"], "Brume");
    assert!(package.data.types.is_empty() && package.data.links.is_empty());
    std::fs::remove_file(&file).unwrap();

    // Choix à l'import : le loup reste dehors, Croc est rangé à la racine.
    let file = path("choix");
    source.export(&source.all(), &file).await;
    let package = read_data_package(&file).unwrap();
    let target = pool().await;
    let chosen = [SheetRef::new("species", &source.fang)];
    let report = import_data_package(&target, &file, &package.fingerprint, &chosen).await.unwrap();
    assert_eq!((report.sheets.len(), report.links_left_out), (1, 2));
    let species = world_service::list_entries(&target, Module::Species).await.unwrap();
    assert_eq!((species.len(), &species[0].parent_id, &species[0].character_id), (1, &None, &None));
    assert_eq!(count(&target, "characters").await, 0);
    std::fs::remove_file(&file).unwrap();
}

#[tokio::test]
async fn un_echec_n_ajoute_rien() {
    let source = source().await;
    let file = path("echec");
    source.export(&source.all(), &file).await;
    let package = read_data_package(&file).unwrap();

    // Échec en toute fin d'import : les fiches déjà écrites sont annulées.
    let target = pool().await;
    sqlx::query("DROP TABLE world_links").execute(&target).await.unwrap();
    assert!(import_data_package(&target, &file, &package.fingerprint, &source.all()).await.is_err());
    for table in ["characters", "locations", "items", "species", "character_portraits", "image_frames"] {
        assert_eq!(count(&target, table).await, 0, "{table}");
    }
    let settings = world_service::get_settings(&target, Module::Item).await.unwrap();
    assert!(!settings.enabled && settings.custom_types.is_empty());

    // Fichier remplacé depuis l'aperçu, ou rien de choisi.
    let target = pool().await;
    assert!(import_data_package(&target, &file, "autre", &source.all()).await.is_err());
    assert!(import_data_package(&target, &file, &package.fingerprint, &[]).await.is_err());
    assert_eq!(count(&target, "characters").await, 0);
    std::fs::remove_file(&file).unwrap();
}

#[tokio::test]
async fn un_export_vide_ou_un_autre_fichier_est_refuse() {
    let source = source().await;
    let file = path("vide");
    let info = draft(&[]).info().unwrap();
    assert!(write_data_package(&source.pool, &info, &[], &file).await.is_err());
    assert!(!file.exists() && !part_path(&file).exists());

    std::fs::write(&file, b"pas un zip").unwrap();
    assert!(is_data_package(&file).is_err());
    assert!(read_data_package(&file).is_err());
    std::fs::remove_file(&file).unwrap();
}

/// Contenu minimal valide, à abîmer.
fn sample() -> PackageData {
    let sheet = |kind: &str, id: &str| DataSheet {
        kind: kind.to_owned(),
        id: id.to_owned(),
        first_name: "A".to_owned(),
        role: "main".to_owned(),
        name: "Lieu".to_owned(),
        entry_type: location_service::catalog().types[0].id.clone(),
        status: "x".to_owned(),
        ..DataSheet::default()
    };
    PackageData {
        sheets: vec![sheet("character", "c"), sheet("location", "l"), sheet("location", "m")],
        ..PackageData::default()
    }
}

#[test]
fn un_contenu_invalide_est_refuse() {
    assert!(sample().validated().is_ok());

    type Damage = fn(&mut PackageData);
    let broken: [(&str, Damage); 12] = [
        ("sorte", |d| d.sheets[0].kind = "characters; DROP TABLE x".to_owned()),
        ("double", |d| d.sheets[2].id = "l".to_owned()),
        ("champ inconnu", |d| drop(d.sheets[0].fields.insert("zzz".to_owned(), "x".to_owned()))),
        ("date", |d| drop(d.sheets[0].fields.insert("birthDate".to_owned(), "hier".to_owned()))),
        ("type", |d| d.sheets[1].entry_type = "inconnu".to_owned()),
        ("parent absent", |d| d.sheets[1].parent_id = Some("z".to_owned())),
        ("boucle", |d| {
            d.sheets[1].parent_id = Some("m".to_owned());
            d.sheets[2].parent_id = Some("l".to_owned());
        }),
        ("nature", |d| d.sheets[1].nature = Some("species".to_owned())),
        ("image", |d| {
            d.sheets[0].portrait = Some(DataImage { file: "../x.png".to_owned(), caption: None, frame: None });
        }),
        ("relation", |d| {
            d.relations.push(DataRelation {
                source_id: "c".to_owned(),
                target_id: "absent".to_owned(),
                link_type: "love".to_owned(),
                label: String::new(),
                description: String::new(),
                directed: false,
                intensity: 3,
                sentiment: "positive".to_owned(),
                family_link: None,
            });
        }),
        ("lien", |d| {
            d.links.push(DataLink {
                source_kind: "character".to_owned(),
                source_id: "c".to_owned(),
                target_kind: "location".to_owned(),
                target_id: "l".to_owned(),
                link_type: "owns".to_owned(),
                label: String::new(),
                description: String::new(),
            });
        }),
        ("vide", |d| d.sheets.clear()),
    ];
    for (what, damage) in broken {
        let mut data = sample();
        damage(&mut data);
        assert!(data.validated().is_err(), "{what}");
    }
}

/// Une fiche abîmée n'est pas exportée vide en silence ; les autres partent.
#[tokio::test]
async fn une_fiche_illisible_n_est_jamais_exportee_vide() {
    let source = source().await;
    let file = path("illisible");
    sqlx::query("UPDATE characters SET fields = '{\"age\":\"4' WHERE id = ?")
        .bind(&source.mira)
        .execute(&source.pool)
        .await
        .unwrap();

    let all = source.all();
    let info = draft(&all).info().unwrap();
    let error = write_data_package(&source.pool, &info, &all, &file).await.unwrap_err();
    assert_eq!(error.key, Some("sheet.exportUnreadable"));
    assert!(!file.exists());

    let others: Vec<_> = all.into_iter().filter(|sheet| *sheet != SheetRef::new("character", &source.mira)).collect();
    assert_eq!(source.export(&others, &file).await.sheets, 6);
    std::fs::remove_file(&file).unwrap();
}

/// Types ajoutés illisibles : ni perdus à l'export, ni remplacés à l'import.
#[tokio::test]
async fn des_types_illisibles_ne_sont_ni_perdus_ni_remplaces() {
    let source = source().await;
    let file = path("types");
    source.export(&source.all(), &file).await;
    let package = read_data_package(&file).unwrap();

    let raw = "[{\"id\":\"custom-1\",\"na";
    let target = pool().await;
    for pool in [&source.pool, &target] {
        sqlx::query("INSERT INTO item_settings (id, custom_types, updated_at) VALUES ('default', ?1, 'x') ON CONFLICT (id) DO UPDATE SET custom_types = ?1")
            .bind(raw)
            .execute(pool)
            .await
            .unwrap();
    }

    let all = source.all();
    let other = path("types-abimes");
    let error = write_data_package(&source.pool, &draft(&all).info().unwrap(), &all, &other).await.unwrap_err();
    assert_eq!(error.key, Some("stored.unreadable"));
    // Sans la fiche qui en a besoin, l'export passe.
    let others: Vec<_> = all.iter().filter(|sheet| **sheet != SheetRef::new("item", &source.sword)).cloned().collect();
    assert_eq!(source.export(&others, &other).await.sheets, 6);

    let error = import_data_package(&target, &file, &package.fingerprint, &all).await.unwrap_err();
    assert_eq!(error.key, Some("stored.unreadable"));
    let stored: String = sqlx::query_scalar("SELECT custom_types FROM item_settings").fetch_one(&target).await.unwrap();
    assert_eq!((stored.as_str(), count(&target, "characters").await), (raw, 0));
    for file in [file, other] {
        std::fs::remove_file(file).unwrap();
    }
}
