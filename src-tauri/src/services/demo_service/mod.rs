//! Projets d'exemple : un roman, un manga, un film, une série et un webtoon complets,
//! créés à la demande.
//!
//! # Données et code séparés
//!
//! Le contenu des exemples n'est pas écrit ici : il est dans
//! `src-tauri/demo/<exemple>/` (fiche du projet en JSON, textes en fichiers
//! balisés, scénario du manga), intégré à l'application à la compilation.
//! Le format est décrit dans `src-tauri/demo/README.md`.
//!
//! # Même chemin que l'utilisateur
//!
//! Un exemple est construit par les **services de l'application**, dans
//! l'ordre où un auteur le ferait : projet, synopsis, réglages, découpage,
//! lieux, personnages, relations, textes, documents, notes, trame. Chaque
//! valeur passe donc par les mêmes contrôles que dans l'interface ; une
//! donnée invalide fait échouer la construction (et les tests).
//!
//! # Sûreté
//!
//! - Rien n'est créé au démarrage : seulement quand on le demande (`npm run seed:roman` /
//!   `seed:manga`).
//! - Un exemple n'est créé qu'une fois par espace (public sans connexion,
//!   privé d'un compte) : `projects.demo_id` le reconnaît. Le redemander
//!   rend le projet existant ; rien n'est jamais remplacé ni écrasé.
//! - En cas d'échec, tout ce qui a été créé est retiré.
//! - Une fois créé, c'est un projet ordinaire : il se modifie, se duplique,
//!   s'exporte et se supprime comme les autres. Pour repartir de zéro :
//!   le mettre à la corbeille, puis recréer l'exemple.
//! - La construction ne compte pas dans le calendrier de travail de
//!   l'auteur.

pub mod images;
/// Roman géant, pour les essais de tenue sur un très gros projet.
#[cfg(test)]
pub mod large;
mod markup;
mod screenplay;
mod script;

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::models::project::{Project, ProjectStatus, ProjectType};
use crate::services::character_location_service::{self as character_places, CharacterLocationInput};
use crate::services::character_service::{self as characters, CharacterInput};
use crate::services::document_service as documents;
use crate::services::glossary_service::{self as glossary, GlossaryInput};
use crate::services::history_service as history;
use crate::services::location_service::{self as locations, CustomTypeInput, LocationInput};
use crate::services::manga_production_service::{self as production, ExtraPageInput};
use crate::services::manga_service::{
    self as manga, ChapterFields, MangaSettings, PageScriptInput, PanelCharacter, PanelInput, TextInput,
};
use crate::services::note_service::{self as notes, NoteUpdate, StickyUpdate};
use crate::services::novel_service::{self as novel, EditorialUpdate, NovelFields};
use crate::services::project_image_service as gallery;
use crate::services::relation_service::{self as relations, GraphPosition, RelationInput};
use crate::services::series_service::{self as series, BlockInput, EpisodeFields, FilmDetails, SceneScriptInput};
use crate::services::structure_link_service as node_links;
use crate::services::structure_service::{self as structure, LevelInput, StructureNode};
use crate::services::world_link_service::{self as world_links, WorldLinkInput};
use crate::services::world_service::{self as world, Module, WorldEntryInput};
use crate::services::{plot_service, project_service, project_storage, synopsis_service, system_note_service};
use crate::state::{AppState, Viewer};

use self::images::ImageSpec;

// ----------------------------------------------------------------------------
// Exemples intégrés
// ----------------------------------------------------------------------------

/// Un exemple : sa fiche (JSON) et ses fichiers de texte.
struct Source {
    id: &'static str,
    data: &'static str,
    texts: &'static [(&'static str, &'static str)],
}

const SOURCES: [Source; 5] = [
    Source {
        id: "roman",
        data: include_str!("../../../demo/roman/projet.json"),
        texts: &[
            ("manuscrit.md", include_str!("../../../demo/roman/manuscrit.md")),
            ("notes.md", include_str!("../../../demo/roman/notes.md")),
            ("documents.md", include_str!("../../../demo/roman/documents.md")),
        ],
    },
    Source {
        id: "manga",
        data: include_str!("../../../demo/manga/projet.json"),
        texts: &[
            ("scenario.md", include_str!("../../../demo/manga/scenario.md")),
            ("notes.md", include_str!("../../../demo/manga/notes.md")),
            ("documents.md", include_str!("../../../demo/manga/documents.md")),
        ],
    },
    Source {
        id: "film",
        data: include_str!("../../../demo/film/projet.json"),
        texts: &[
            ("scenes.md", include_str!("../../../demo/film/scenes.md")),
            ("notes.md", include_str!("../../../demo/film/notes.md")),
            ("documents.md", include_str!("../../../demo/film/documents.md")),
        ],
    },
    Source {
        id: "serie",
        data: include_str!("../../../demo/serie/projet.json"),
        texts: &[
            ("scenes.md", include_str!("../../../demo/serie/scenes.md")),
            ("notes.md", include_str!("../../../demo/serie/notes.md")),
            ("documents.md", include_str!("../../../demo/serie/documents.md")),
        ],
    },
    Source {
        id: "webtoon",
        data: include_str!("../../../demo/webtoon/projet.json"),
        texts: &[
            ("scenario.md", include_str!("../../../demo/webtoon/scenario.md")),
            ("notes.md", include_str!("../../../demo/webtoon/notes.md")),
            ("documents.md", include_str!("../../../demo/webtoon/documents.md")),
        ],
    },
];

/// Identifiants des exemples, dans l'ordre d'affichage (pour les tests).
#[cfg(test)]
pub fn ids() -> Vec<&'static str> {
    SOURCES.iter().map(|s| s.id).collect()
}

fn source(id: &str) -> AppResult<&'static Source> {
    SOURCES
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| AppError::not_found("Projet d'exemple inconnu.").with_key("demo.unknown"))
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError::internal(format!("Données d'exemple : {}", message.into()))
}

// ----------------------------------------------------------------------------
// Format des données (voir demo/README.md)
// ----------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Data {
    format: u32,
    project: ProjectDef,
    card: CardDef,
    synopsis: Option<SynopsisDef>,
    #[serde(default)]
    character_settings: Option<ListSettingsDef>,
    #[serde(default)]
    location_settings: Option<ListSettingsDef>,
    #[serde(default)]
    world: BTreeMap<String, ListSettingsDef>,
    #[serde(default)]
    manga_settings: Option<MangaSettings>,
    structure: StructureDef,
    #[serde(default)]
    locations: Vec<Value>,
    #[serde(default)]
    characters: Vec<Value>,
    #[serde(default)]
    items: Vec<Value>,
    #[serde(default)]
    species: Vec<Value>,
    #[serde(default)]
    factions: Vec<Value>,
    /// Peuples, cultures et religions.
    #[serde(default)]
    peoples: Vec<Value>,
    /// Systèmes de magie et de pouvoirs.
    #[serde(default)]
    magic: Vec<Value>,
    #[serde(default)]
    relations: Vec<Value>,
    #[serde(default)]
    graph: Vec<Value>,
    #[serde(default)]
    character_locations: Vec<Value>,
    #[serde(default)]
    world_links: Vec<Value>,
    #[serde(default)]
    node_links: Vec<NodeLinksDef>,
    /// Termes du glossaire (`term`, `definition`, `category`, `links`).
    #[serde(default)]
    glossary: Vec<Value>,
    /// Manga : pages hors récit des tomes (couverture, page de titre…).
    #[serde(default)]
    extra_pages: Vec<ExtraPageDef>,
    /// Manga : étape de fabrication des pages (`stage` → clés de pages).
    #[serde(default)]
    production: Vec<ProductionDef>,
    #[serde(default)]
    manuscript: Option<ManuscriptDef>,
    #[serde(default)]
    editorial: Option<EditorialDef>,
    #[serde(default)]
    documents: Vec<DocumentDef>,
    #[serde(default)]
    notes: NotesDef,
    #[serde(default)]
    plot: Option<Value>,
    #[serde(default)]
    versions: Vec<VersionDef>,
    /// Individus de la faune qui sont aussi des personnages (clé d'espèce).
    #[serde(default)]
    animal_characters: Vec<String>,
    /// Éléments mis à la corbeille à la fin (`@sorte:clé`).
    #[serde(default)]
    trash: Vec<String>,
    /// Lignes du journal du projet.
    #[serde(default)]
    journal: Vec<JournalDef>,
    /// Jours du calendrier de travail.
    #[serde(default)]
    work_days: Vec<WorkDayDef>,
    /// Film : logline, durée visée et scénariste du film entier.
    #[serde(default)]
    film: Option<FilmDetails>,
    /// Galerie du projet : logo, dossiers et images.
    #[serde(default)]
    gallery: Option<GalleryDef>,
    /// Arcs des personnages : `character` (`@char:…`) et le document de l'arc
    /// au format de l'application (`src/lib/arcs.ts` ; étapes : `nodeId` en `@node:…`).
    #[serde(default)]
    arcs: Vec<Value>,
    /// Planches d'inspiration : `name` et `items` au format de l'application
    /// (`src/lib/boards.ts` ; images : `imageId` en `@gimage:…`).
    #[serde(default)]
    boards: Vec<BoardDef>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct BoardDef {
    name: String,
    #[serde(default)]
    items: Vec<Value>,
    /// Éléments du projet liés à la planche : { kind, id } (id en @sorte:clé).
    #[serde(default)]
    links: Vec<Value>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct GalleryDef {
    #[serde(default)]
    logo: Option<ImageSpec>,
    #[serde(default)]
    folders: Vec<FolderDef>,
    #[serde(default)]
    images: Vec<GalleryImageDef>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct GalleryImageDef {
    /// Clé de l'image (facultative), pour la placer sur une planche (`@gimage:…`).
    #[serde(default)]
    key: Option<String>,
    image: ImageSpec,
    #[serde(default)]
    caption: Option<String>,
    #[serde(default)]
    description: Option<String>,
    /// Clé d'un dossier de la galerie (absent : à la racine).
    #[serde(default)]
    folder: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ExtraPageDef {
    /// Tome (`@node:clé`) ; absent si le projet n'a pas de tomes.
    #[serde(default)]
    volume: Option<String>,
    placement: String,
    kind: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    stage: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProductionDef {
    stage: String,
    /// Clés des pages (sans `@`).
    pages: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct JournalDef {
    action: String,
    kind: String,
    item: String,
    label: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WorkDayDef {
    day: String,
    actions: i64,
    minutes: i64,
    words: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProjectDef {
    name: String,
    description: String,
    #[serde(rename = "type")]
    project_type: ProjectType,
    status: ProjectStatus,
}

/// Présentation de l'exemple (commande `list_demo_projects`).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CardDef {
    pitch: String,
    highlights: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SynopsisDef {
    /// Section du texte (`synopsis`).
    text: String,
    #[serde(default)]
    genres: Vec<String>,
    #[serde(default)]
    subgenres: Vec<String>,
    #[serde(default)]
    tones: Vec<String>,
}

/// Réglages d'un module à fiches : niveau de détail, types ajoutés,
/// listes personnalisées, activation et catégories (objets, faune).
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ListSettingsDef {
    #[serde(default)]
    enabled: Option<bool>,
    /// Personnages : carte « Pouvoirs » affichée sur les fiches.
    #[serde(default)]
    powers_enabled: Option<bool>,
    #[serde(default)]
    categories: Option<Vec<String>>,
    #[serde(default)]
    detail_level: Option<String>,
    #[serde(default)]
    custom_types: Vec<CustomTypeDef>,
    #[serde(default)]
    lists: BTreeMap<String, Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CustomTypeDef {
    key: String,
    name: String,
    category: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StructureDef {
    #[serde(default)]
    levels: Option<Vec<LevelInput>>,
    #[serde(default = "yes")]
    auto_numbering: bool,
    nodes: Vec<NodeDef>,
}

fn yes() -> bool {
    true
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NodeDef {
    key: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    summary: String,
    /// Faux : hors numérotation (prologue, épilogue).
    #[serde(default)]
    numbered: Option<bool>,
    #[serde(default)]
    novel: Option<NovelFields>,
    #[serde(default)]
    manga: Option<ChapterFields>,
    /// Série : épisode (logline, durée visée, statut, scénariste) ; film :
    /// statut d'une séquence.
    #[serde(default)]
    episode: Option<EpisodeFields>,
    #[serde(default)]
    children: Vec<NodeDef>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NodeLinksDef {
    node: String,
    #[serde(default)]
    characters: BTreeMap<String, String>,
    #[serde(default)]
    locations: BTreeMap<String, String>,
    /// État d'un personnage dans l'élément (clé du personnage → état).
    #[serde(default)]
    states: BTreeMap<String, String>,
    /// Fiches du monde de l'élément (`@sorte:clé` → rôle).
    #[serde(default)]
    entries: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ManuscriptDef {
    #[serde(default)]
    goal: Option<i64>,
    #[serde(default)]
    daily_goal: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EditorialDef {
    pitch: String,
    /// Sections du texte.
    summary_short: String,
    summary_long: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DocumentDef {
    /// Élément du découpage où le document est rangé.
    node: String,
    /// Nom du fichier (son extension décide du format : .docx, .md, .txt, .png).
    name: String,
    /// Section du texte (documents texte et Word).
    #[serde(default)]
    text: Option<String>,
    /// Version précédente du texte (gardée dans les versions du document).
    #[serde(default)]
    earlier: Option<String>,
    #[serde(default)]
    image: Option<ImageSpec>,
    #[serde(default)]
    note: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NotesDef {
    #[serde(default)]
    folders: Vec<FolderDef>,
    #[serde(default)]
    notes: Vec<NoteDef>,
    #[serde(default)]
    stickies: Vec<StickyDef>,
    #[serde(default)]
    system_notes: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FolderDef {
    key: String,
    name: String,
    #[serde(default)]
    parent: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NoteDef {
    key: String,
    title: String,
    #[serde(default)]
    folder: Option<String>,
    #[serde(default)]
    pinned: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StickyDef {
    text: String,
    color: String,
    x: f64,
    y: f64,
}

/// Version nommée : l'état présent reçoit un nom, puis (facultatif) le
/// texte de l'élément est remplacé par une section plus récente.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct VersionDef {
    kind: String,
    item: String,
    name: String,
    #[serde(default)]
    then: Option<String>,
    /// Page de manga : état antérieur des cases, gardé sous ce nom ; les cases
    /// du scénario restent l'état actuel.
    #[serde(default)]
    earlier_panels: Vec<EarlierPanelDef>,
}

/// État antérieur d'une case (index dans la page) et de son premier texte.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EarlierPanelDef {
    panel: usize,
    action: String,
    #[serde(default)]
    text: Option<String>,
}

// ----------------------------------------------------------------------------
// Lecture d'un exemple
// ----------------------------------------------------------------------------

/// Exemple prêt à construire : fiche, sections de texte, scénario.
struct Parsed {
    data: Data,
    texts: BTreeMap<String, String>,
    pages: Vec<script::PageDef>,
    /// Série, film : scénario scène par scène.
    scenes: Vec<screenplay::SceneDef>,
}

fn parse(source: &Source) -> AppResult<Parsed> {
    let data: Data =
        serde_json::from_str(source.data).map_err(|e| invalid(format!("{}/projet.json : {e}", source.id)))?;
    if data.format != 1 {
        return Err(invalid(format!("{} : format {} non pris en charge", source.id, data.format)));
    }
    let mut texts = BTreeMap::new();
    let mut pages = Vec::new();
    let mut scenes = Vec::new();
    for (name, content) in source.texts {
        if *name == "scenario.md" {
            pages = script::parse(content)?;
            continue;
        }
        if *name == "scenes.md" {
            scenes = screenplay::parse(content)?;
            continue;
        }
        for (key, body) in markup::sections(content)? {
            if texts.insert(key.clone(), body).is_some() {
                return Err(invalid(format!("{} : section « {key} » en double", source.id)));
            }
        }
    }
    Ok(Parsed { data, texts, pages, scenes })
}

// ----------------------------------------------------------------------------
// Présentation
// ----------------------------------------------------------------------------

/// Exemple et projet déjà créé (commande `list_demo_projects`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DemoSummary {
    pub id: String,
    pub project_type: ProjectType,
    pub name: String,
    pub pitch: String,
    pub highlights: Vec<String>,
    /// Langue du contenu (l'interface le signale s'il diffère de la sienne).
    pub language: String,
    /// Projet déjà créé dans l'espace du visiteur.
    pub project_id: Option<String>,
}

/// Résultat d'une demande de création.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DemoOutcome {
    pub project: Project,
    /// Faux : l'exemple existait déjà, il est seulement rendu.
    pub created: bool,
}

/// Exemples disponibles, et projet déjà créé pour chacun.
pub async fn list(app_db: &SqlitePool, viewer: &Viewer) -> AppResult<Vec<DemoSummary>> {
    let mut out = Vec::with_capacity(SOURCES.len());
    for source in &SOURCES {
        let parsed: Data = serde_json::from_str(source.data).map_err(|e| invalid(format!("{} : {e}", source.id)))?;
        out.push(DemoSummary {
            id: source.id.to_owned(),
            project_type: parsed.project.project_type,
            name: parsed.project.name,
            pitch: parsed.card.pitch,
            highlights: parsed.card.highlights,
            language: "fr".to_owned(),
            project_id: project_service::find_demo_for_viewer(app_db, source.id, viewer).await?,
        });
    }
    Ok(out)
}

/// Une seule construction à la fois (deux clics rapides ne font pas deux
/// projets).
static CREATING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Crée l'exemple dans l'espace du visiteur, ou rend celui qui existe.
pub async fn create(state: &AppState, viewer: &Viewer, demo_id: &str) -> AppResult<DemoOutcome> {
    create_from(state, viewer, source(demo_id)?).await
}

async fn create_from(state: &AppState, viewer: &Viewer, source: &Source) -> AppResult<DemoOutcome> {
    let demo_id = source.id;
    let parsed = parse(source)?;

    let _guard = CREATING.lock().await;

    if let Some(id) = project_service::find_demo_for_viewer(&state.app_db, demo_id, viewer).await? {
        let project = project_service::find_for_viewer(&state.app_db, &id, viewer)
            .await?
            .ok_or_else(|| AppError::internal("Projet d'exemple introuvable"))?;
        return Ok(DemoOutcome { project, created: false });
    }

    let def = &parsed.data.project;
    let (project, key) = match viewer {
        Viewer::Account { user_id, key } => {
            project_service::create_project(&state.app_db, user_id, key, &def.name, &def.description, def.project_type)
                .await?
        }
        Viewer::Guest => {
            project_service::create_public_project(&state.app_db, &def.name, &def.description, def.project_type).await?
        }
    };

    let built = async {
        project_storage::create_storage(state, &project.id, &key).await?;
        let pool = project_storage::pool_for_viewer(state, &project.id, viewer).await?;
        Builder::new(&pool, def.project_type, &parsed).run().await?;
        project_service::set_demo_id(&state.app_db, &project.id, demo_id).await?;
        project_service::update_for_viewer(
            &state.app_db,
            &project.id,
            viewer,
            None,
            None,
            None,
            Some(def.status),
            None,
            None,
        )
        .await
    }
    .await;

    match built {
        Ok(project) => {
            tracing::info!(demo = demo_id, project = %project.id, "Projet d'exemple créé");
            Ok(DemoOutcome { project, created: true })
        }
        Err(error) => {
            tracing::error!(demo = demo_id, %error, detail = error.detail().unwrap_or_default(), "Projet d'exemple : échec, création annulée");
            project_storage::delete_storage(state, &project.id).await;
            let _ = project_service::delete_for_viewer(&state.app_db, &project.id, viewer).await;
            Err(error)
        }
    }
}

// ----------------------------------------------------------------------------
// Construction
// ----------------------------------------------------------------------------

/// Identifiants créés, par sorte et par clé (`char:jeanne` → identifiant).
#[derive(Default)]
struct Registry {
    ids: HashMap<String, String>,
}

impl Registry {
    fn add(&mut self, kind: &str, key: &str, id: &str) -> AppResult<()> {
        if self.ids.insert(format!("{kind}:{key}"), id.to_owned()).is_some() {
            return Err(invalid(format!("clé en double : {kind}:{key}")));
        }
        Ok(())
    }

    fn get(&self, kind: &str, key: &str) -> AppResult<String> {
        self.ids
            .get(&format!("{kind}:{key}"))
            .cloned()
            .ok_or_else(|| invalid(format!("référence inconnue : @{kind}:{key}")))
    }

    /// Remplace, dans une valeur JSON, chaque chaîne `@sorte:clé` par
    /// l'identifiant correspondant.
    fn resolve(&self, value: &Value) -> AppResult<Value> {
        Ok(match value {
            Value::String(text) => match reference(text) {
                Some((kind, key)) => Value::String(self.get(kind, key)?),
                None => value.clone(),
            },
            Value::Array(items) => Value::Array(items.iter().map(|v| self.resolve(v)).collect::<AppResult<_>>()?),
            Value::Object(map) => {
                let mut out = serde_json::Map::with_capacity(map.len());
                for (k, v) in map {
                    out.insert(k.clone(), self.resolve(v)?);
                }
                Value::Object(out)
            }
            _ => value.clone(),
        })
    }

    fn resolve_as<T: serde::de::DeserializeOwned>(&self, value: &Value, what: &str) -> AppResult<T> {
        serde_json::from_value(self.resolve(value)?).map_err(|e| invalid(format!("{what} : {e}")))
    }

    /// Clé ou référence `@sorte:clé` → identifiant.
    fn id(&self, kind: &str, value: &str) -> AppResult<String> {
        match reference(value) {
            Some((k, key)) => self.get(k, key),
            None => self.get(kind, value),
        }
    }
}

/// `@sorte:clé` → (sorte, clé).
fn reference(text: &str) -> Option<(&str, &str)> {
    let rest = text.strip_prefix('@')?;
    let (kind, key) = rest.split_once(':')?;
    (!kind.is_empty() && kind.chars().all(|c| c.is_ascii_lowercase()) && !key.is_empty()).then_some((kind, key))
}

/// Fiche décrite dans les données : sa clé, ses images, et le reste pour le
/// service.
struct Entry {
    key: String,
    portrait: Option<ImageSpec>,
    gallery: Vec<(ImageSpec, Option<String>)>,
    body: Value,
}

fn entry(value: &Value, what: &str) -> AppResult<Entry> {
    let mut body = value.clone();
    let map = body.as_object_mut().ok_or_else(|| invalid(format!("{what} : objet attendu")))?;
    let key = map
        .remove("key")
        .and_then(|k| k.as_str().map(str::to_owned))
        .ok_or_else(|| invalid(format!("{what} : clé manquante")))?;
    let portrait = map
        .remove("portrait")
        .map(serde_json::from_value::<ImageSpec>)
        .transpose()
        .map_err(|e| invalid(format!("{what} {key} : portrait : {e}")))?;
    let mut gallery = Vec::new();
    if let Some(items) = map.remove("gallery") {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Item {
            image: ImageSpec,
            #[serde(default)]
            caption: Option<String>,
        }
        let items: Vec<Item> =
            serde_json::from_value(items).map_err(|e| invalid(format!("{what} {key} : galerie : {e}")))?;
        gallery = items.into_iter().map(|i| (i.image, i.caption)).collect();
    }
    // Champs « étiquettes » et « couleurs » : listes dans les données,
    // texte JSON pour le service (comme les envoie l'interface).
    if let Some(fields) = map.get_mut("fields").and_then(Value::as_object_mut) {
        for value in fields.values_mut() {
            if value.is_array() {
                *value = Value::String(value.to_string());
            }
        }
    }
    // Une clé mal orthographiée serait ignorée sans bruit par le service
    // (`parent` au lieu de `parentId`…) : on la refuse ici.
    let allowed: &[&str] = match what {
        "lieu" => &["name", "type", "parentId", "status", "fields"],
        "personnage" => &["firstName", "lastName", "role", "status", "fields"],
        _ => &["name", "type", "nature", "parentId", "status", "fields"],
    };
    if let Some(unknown) = map.keys().find(|k| !allowed.contains(&k.as_str())) {
        return Err(invalid(format!("{what} {key} : champ inconnu « {unknown} »")));
    }
    Ok(Entry { key, portrait, gallery, body })
}

struct Builder<'a> {
    pool: &'a SqlitePool,
    project_type: ProjectType,
    parsed: &'a Parsed,
    refs: Registry,
    /// Nœuds créés (clé → nœud), pour les libellés.
    nodes: HashMap<String, StructureNode>,
    /// Sections de texte utilisées (toutes doivent l'être).
    used: std::sync::Mutex<std::collections::HashSet<String>>,
}

impl<'a> Builder<'a> {
    fn new(pool: &'a SqlitePool, project_type: ProjectType, parsed: &'a Parsed) -> Self {
        Self { pool, project_type, parsed, refs: Registry::default(), nodes: HashMap::new(), used: Default::default() }
    }

    fn text(&self, key: &str) -> AppResult<&'a str> {
        self.used.lock().unwrap_or_else(|e| e.into_inner()).insert(key.to_owned());
        self.parsed
            .texts
            .get(key)
            .map(String::as_str)
            .ok_or_else(|| invalid(format!("section introuvable : « {key} »")))
    }

    fn html(&self, key: &str) -> AppResult<String> {
        let text = self.text(key)?;
        markup::to_html(text, &|kind, k| self.refs.get(kind, k))
    }

    async fn run(mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        let pool = self.pool;

        // Synopsis
        if let Some(synopsis) = &data.synopsis {
            let html = self.html(&synopsis.text)?;
            synopsis_service::update_synopsis(pool, &html, &synopsis.genres, &synopsis.subgenres, &synopsis.tones)
                .await?;
        }

        self.settings().await?;
        self.structure().await?;
        self.places_and_people().await?;
        self.world_entries().await?;
        self.links().await?;
        self.glossary().await?;
        self.production().await?;
        self.texts().await?;
        self.scene_scripts().await?;
        self.manuscript().await?;
        if let Some(film) = &self.parsed.data.film {
            series::set_film_details(self.pool, film).await?;
        }
        self.documents().await?;
        self.gallery().await?;
        self.notes().await?;
        self.plot().await?;
        self.arcs().await?;
        self.boards().await?;
        self.versions().await?;

        // Toutes les sections de texte ont servi : rien d'oublié.
        let unused = {
            let used = self.used.lock().unwrap_or_else(|e| e.into_inner());
            self.parsed.texts.keys().find(|k| !used.contains(*k)).cloned()
        };
        if let Some(unused) = unused {
            return Err(invalid(format!("section jamais utilisée : « {unused} »")));
        }

        // La construction n'est pas une séance de travail de l'auteur.
        sqlx::query("DELETE FROM work_days").execute(pool).await?;
        sqlx::query("DELETE FROM activity").execute(pool).await?;

        // Sauf ce que l'exemple décrit lui-même : corbeille, journal, calendrier.
        self.trash().await?;
        for line in &self.parsed.data.journal {
            let item = if line.item == "default" { line.item.clone() } else { self.refs.id("node", &line.item)? };
            history::record(pool, &line.action, &line.kind, &item, &line.label, "").await;
        }
        sqlx::query("DELETE FROM work_days").execute(pool).await?;
        for day in &self.parsed.data.work_days {
            sqlx::query("INSERT INTO work_days (day, actions, minutes, last_minute, words) VALUES (?, ?, ?, '', ?)")
                .bind(&day.day)
                .bind(day.actions)
                .bind(day.minutes)
                .bind(day.words)
                .execute(pool)
                .await?;
        }
        Ok(())
    }

    async fn trash(&self) -> AppResult<()> {
        let pool = self.pool;
        for value in &self.parsed.data.trash {
            let (kind, key) =
                reference(value).ok_or_else(|| invalid(format!("corbeille : référence attendue, « {value} »")))?;
            let id = self.refs.get(kind, key)?;
            match kind {
                "node" => drop(structure::delete_node(pool, &id).await?),
                "char" => drop(characters::delete_character(pool, &id).await?),
                "loc" => drop(locations::delete_location(pool, &id).await?),
                "item" => drop(world::delete_entry(pool, Module::Item, &id).await?),
                "species" | "faction" | "people" | "magic" => {
                    drop(world::delete_entry(pool, world_module(kind)?, &id).await?)
                }
                "note" => drop(notes::delete_note(pool, &id).await?),
                other => return Err(invalid(format!("corbeille : sorte inconnue « {other} »"))),
            }
        }
        Ok(())
    }

    // ---------------------------------------------------------------- Réglages

    async fn settings(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        let pool = self.pool;

        if let Some(s) = &data.character_settings {
            if let Some(level) = &s.detail_level {
                characters::set_detail_level(pool, level).await?;
            }
            for (list, values) in &s.lists {
                characters::set_list(pool, list, Some(values)).await?;
            }
            if let Some(enabled) = s.powers_enabled {
                characters::set_powers_enabled(pool, enabled).await?;
            }
            if !s.custom_types.is_empty() || s.enabled.is_some() || s.categories.is_some() {
                return Err(invalid("personnages : types, activation et catégories ne s'appliquent pas"));
            }
        }

        if let Some(s) = &data.location_settings {
            if s.powers_enabled.is_some() {
                return Err(invalid("la carte « Pouvoirs » ne concerne que les personnages"));
            }
            if let Some(level) = &s.detail_level {
                locations::set_detail_level(pool, level).await?;
            }
            if !s.custom_types.is_empty() {
                let inputs: Vec<CustomTypeInput> = s
                    .custom_types
                    .iter()
                    .map(|t| CustomTypeInput { id: None, name: t.name.clone(), category: t.category.clone() })
                    .collect();
                let saved = locations::set_custom_types(pool, &inputs).await?;
                for t in &s.custom_types {
                    let found = saved
                        .custom_types
                        .iter()
                        .find(|c| c.name == t.name)
                        .ok_or_else(|| invalid(format!("type de lieu non créé : {}", t.name)))?;
                    self.refs.add("ltype", &t.key, &found.id)?;
                }
            }
            for (list, values) in &s.lists {
                locations::set_list(pool, list, Some(values)).await?;
            }
        }

        for (name, s) in &data.world {
            let module = world_module(name)?;
            if s.powers_enabled.is_some() {
                return Err(invalid("la carte « Pouvoirs » ne concerne que les personnages"));
            }
            let kind = custom_type_kind(module);
            if let Some(enabled) = s.enabled {
                world::set_enabled(pool, module, enabled).await?;
            }
            if let Some(categories) = &s.categories {
                world::set_categories(pool, module, categories).await?;
            }
            if let Some(level) = &s.detail_level {
                world::set_detail_level(pool, module, level).await?;
            }
            if !s.custom_types.is_empty() {
                let inputs: Vec<CustomTypeInput> = s
                    .custom_types
                    .iter()
                    .map(|t| CustomTypeInput { id: None, name: t.name.clone(), category: t.category.clone() })
                    .collect();
                let saved = world::set_custom_types(pool, module, &inputs).await?;
                for t in &s.custom_types {
                    let found = saved
                        .custom_types
                        .iter()
                        .find(|c| c.name == t.name)
                        .ok_or_else(|| invalid(format!("type non créé : {}", t.name)))?;
                    self.refs.add(kind, &t.key, &found.id)?;
                }
            }
            for (list, values) in &s.lists {
                world::set_list(pool, module, list, Some(values)).await?;
            }
        }

        if let Some(settings) = &data.manga_settings {
            manga::set_settings(pool, settings).await?;
        }
        Ok(())
    }

    // --------------------------------------------------------------- Découpage

    async fn structure(&mut self) -> AppResult<()> {
        let def = &self.parsed.data.structure;
        let pool = self.pool;
        if let Some(levels) = &def.levels {
            structure::set_levels(pool, self.project_type, levels).await?;
        }
        structure::set_auto_numbering(pool, self.project_type, def.auto_numbering).await?;

        // Parcours en profondeur, dans l'ordre du plan.
        let mut stack: Vec<(&NodeDef, Option<String>, i64)> = def.nodes.iter().rev().map(|n| (n, None, 0)).collect();
        while let Some((node, parent, level)) = stack.pop() {
            let created =
                structure::create_node(pool, self.project_type, parent.as_deref(), level, &node.title, None).await?;
            let updated = structure::update_node(
                pool,
                &created.id,
                None,
                (!node.summary.is_empty()).then_some(node.summary.as_str()),
                node.numbered,
                None,
            )
            .await?;
            if let Some(fields) = &node.novel {
                novel::set_fields(pool, &created.id, fields.clone()).await?;
            }
            if let Some(fields) = &node.manga {
                manga::set_chapter_fields(pool, &created.id, fields).await?;
            }
            let updated = match &node.episode {
                Some(fields) => series::set_episode_fields(pool, &created.id, fields).await?,
                None => updated,
            };
            self.refs.add("node", &node.key, &created.id)?;
            self.nodes.insert(node.key.clone(), updated);
            for child in node.children.iter().rev() {
                stack.push((child, Some(created.id.clone()), level + 1));
            }
        }

        // Pages du scénario : ajoutées à leur chapitre, dans l'ordre.
        for page in &self.parsed.pages {
            let chapter = self
                .nodes
                .get(&page.chapter)
                .cloned()
                .ok_or_else(|| invalid(format!("page {} : chapitre inconnu « {} »", page.key, page.chapter)))?;
            let created =
                structure::create_node(pool, self.project_type, Some(&chapter.id), chapter.level + 1, "", None).await?;
            let updated = if page.summary.is_empty() {
                created.clone()
            } else {
                structure::update_node(pool, &created.id, None, Some(&page.summary), None, None).await?
            };
            self.refs.add("node", &page.key, &created.id)?;
            self.nodes.insert(page.key.clone(), updated);
        }

        // Scènes du scénario (série, film) : ajoutées à leur épisode ou à
        // leur séquence, dans l'ordre.
        for scene in &self.parsed.scenes {
            let parent = self
                .nodes
                .get(&scene.parent)
                .cloned()
                .ok_or_else(|| invalid(format!("scène {} : élément inconnu « {} »", scene.key, scene.parent)))?;
            let created =
                structure::create_node(pool, self.project_type, Some(&parent.id), parent.level + 1, &scene.title, None)
                    .await?;
            let updated = if scene.summary.is_empty() {
                created.clone()
            } else {
                structure::update_node(pool, &created.id, None, Some(&scene.summary), None, None).await?
            };
            self.refs.add("node", &scene.key, &created.id)?;
            self.nodes.insert(scene.key.clone(), updated);
        }
        Ok(())
    }

    // ------------------------------------------------------ Lieux, personnages

    async fn places_and_people(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        let pool = self.pool;

        // Les lieux d'abord ; un champ qui désigne un personnage (souverain…)
        // ou un autre lieu (capitale d'un royaume, créée après lui) est
        // complété une fois les personnages et tous les lieux créés.
        let mut deferred: Vec<(String, LocationInput, BTreeMap<String, String>)> = Vec::new();
        for value in &data.locations {
            let mut e = entry(value, "lieu")?;
            let mut later = BTreeMap::new();
            if let Some(fields) = e.body.get_mut("fields").and_then(Value::as_object_mut) {
                let keys: Vec<String> = fields
                    .iter()
                    .filter(|(_, v)| v.as_str().is_some_and(|s| s.starts_with("@char:") || s.starts_with("@loc:")))
                    .map(|(k, _)| k.clone())
                    .collect();
                for k in keys {
                    if let Some(Value::String(v)) = fields.remove(&k) {
                        later.insert(k, v);
                    }
                }
            }
            let input: LocationInput = self.refs.resolve_as(&e.body, &format!("lieu {}", e.key))?;
            let created = locations::create_location(pool, &input)
                .await
                .map_err(|err| err.with_detail(format!("lieu {}", e.key)))?;
            self.refs.add("loc", &e.key, &created.id)?;
            if let Some(portrait) = &e.portrait {
                locations::set_portrait(pool, &created.id, &portrait.base64()?).await?;
            }
            for (image, caption) in std::mem::take(&mut e.gallery) {
                locations::add_gallery_image(pool, &created.id, &image.base64()?, caption.as_deref()).await?;
            }
            if !later.is_empty() {
                deferred.push((created.id, input, later));
            }
        }

        for value in &data.characters {
            let e = entry(value, "personnage")?;
            let input: CharacterInput = self.refs.resolve_as(&e.body, &format!("personnage {}", e.key))?;
            let created = characters::create_character(pool, &input)
                .await
                .map_err(|err| err.with_detail(format!("personnage {}", e.key)))?;
            self.refs.add("char", &e.key, &created.id)?;
            if let Some(portrait) = &e.portrait {
                characters::set_portrait(pool, &created.id, &portrait.base64()?).await?;
            }
            for (image, caption) in &e.gallery {
                if caption.is_some() {
                    return Err(invalid(format!(
                        "personnage {} : la galerie des personnages n'a pas de légende",
                        e.key
                    )));
                }
                characters::add_gallery_image(pool, &created.id, &image.base64()?).await?;
            }
        }

        for (id, mut input, later) in deferred {
            for (field, reference) in later {
                input.fields.insert(field, self.refs.id("char", &reference)?);
            }
            locations::update_location(pool, &id, &input).await?;
        }
        Ok(())
    }

    // ----------------------------------------------------- Objets, faune, flore

    async fn world_entries(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        for (module, list, kind) in [
            (Module::Item, &data.items, "item"),
            (Module::Species, &data.species, "species"),
            (Module::Faction, &data.factions, "faction"),
            (Module::People, &data.peoples, "people"),
            (Module::Magic, &data.magic, "magic"),
        ] {
            for value in list {
                let e = entry(value, kind)?;
                let input: WorldEntryInput = self.refs.resolve_as(&e.body, &format!("{kind} {}", e.key))?;
                let created = world::create_entry(self.pool, module, &input)
                    .await
                    .map_err(|err| err.with_detail(format!("{kind} {}", e.key)))?;
                self.refs.add(kind, &e.key, &created.id)?;
                if let Some(portrait) = &e.portrait {
                    world::set_portrait(self.pool, module, &created.id, &portrait.base64()?).await?;
                }
                for (image, caption) in &e.gallery {
                    world::add_gallery_image(self.pool, module, &created.id, &image.base64()?, caption.as_deref())
                        .await?;
                }
                if module == Module::Species && data.animal_characters.contains(&e.key) {
                    let (_, character) = world::create_character(self.pool, module, &created.id).await?;
                    self.refs.add("char", &e.key, &character.id)?;
                }
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------------ Liens

    async fn links(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        let pool = self.pool;

        for value in &data.relations {
            let input: RelationInput = self.refs.resolve_as(value, "relation")?;
            relations::create_relation(pool, &input).await?;
        }
        if !data.graph.is_empty() {
            let positions: Vec<GraphPosition> =
                data.graph.iter().map(|v| self.refs.resolve_as(v, "graphe")).collect::<AppResult<_>>()?;
            relations::save_positions(pool, &positions).await?;
        }
        for value in &data.character_locations {
            let input: CharacterLocationInput = self.refs.resolve_as(value, "lien personnage-lieu")?;
            character_places::create_link(pool, &input).await?;
        }
        for value in &data.world_links {
            let input: WorldLinkInput = self.refs.resolve_as(value, "lien de l'univers")?;
            world_links::create_link(pool, &input).await?;
        }

        // Personnages et lieux des éléments du découpage.
        for def in &data.node_links {
            let node = self.refs.id("node", &def.node)?;
            for (character, role) in &def.characters {
                node_links::link_character(pool, &node, &self.refs.id("char", character)?, role).await?;
            }
            for (location, role) in &def.locations {
                node_links::link_location(pool, &node, &self.refs.id("loc", location)?, role).await?;
            }
            for (character, state) in &def.states {
                let id = self.refs.id("char", character)?;
                if !def.characters.contains_key(character) {
                    node_links::link_character(pool, &node, &id, "present").await?;
                }
                node_links::set_character_state(pool, &node, &id, state).await?;
            }
            for (target, role) in &def.entries {
                let (kind, key) = reference(target)
                    .ok_or_else(|| invalid(format!("fiche du monde : référence attendue, « {target} »")))?;
                node_links::link_entry(pool, &node, kind, &self.refs.get(kind, key)?, role).await?;
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------ Fabrication

    async fn production(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        for def in &data.extra_pages {
            let volume_id = def.volume.as_deref().map(|v| self.refs.id("node", v)).transpose()?;
            let input = ExtraPageInput {
                volume_id,
                placement: def.placement.clone(),
                kind: def.kind.clone(),
                title: def.title.clone(),
                notes: def.notes.clone(),
            };
            let created = production::create_extra_page(self.pool, &input).await?;
            if def.stage.is_some() {
                production::set_production_stage(self.pool, &[], &[created.id], def.stage.as_deref()).await?;
            }
        }
        for def in &data.production {
            let pages = def.pages.iter().map(|key| self.refs.id("node", key)).collect::<AppResult<Vec<_>>>()?;
            production::set_production_stage(self.pool, &pages, &[], Some(&def.stage)).await?;
        }
        Ok(())
    }

    // -------------------------------------------------------------- Glossaire

    async fn glossary(&mut self) -> AppResult<()> {
        for value in &self.parsed.data.glossary {
            let input: GlossaryInput = self.refs.resolve_as(value, "terme du glossaire")?;
            glossary::create(self.pool, &input).await?;
        }
        Ok(())
    }

    // ----------------------------------------------------------- Textes, scénario

    async fn texts(&mut self) -> AppResult<()> {
        let pool = self.pool;

        // Texte des scènes : section `scène:<clé du nœud>`.
        let scene_keys: Vec<&String> = self.parsed.texts.keys().filter(|k| k.starts_with("scène:")).collect();
        for key in scene_keys {
            let node_key = &key["scène:".len()..];
            let id = self.refs.get("node", node_key)?;
            let html = self.html(key)?;
            // Pas compté dans les mots écrits aujourd'hui (comme un import).
            novel::write_content(pool, &id, &html, false).await?;
        }

        // Scénario du manga.
        for page in &self.parsed.pages {
            let node = self.refs.get("node", &page.key)?;
            let mut panels = Vec::with_capacity(page.panels.len());
            let mut cast: Vec<String> = Vec::new();
            let mut places: Vec<String> = Vec::new();
            for p in &page.panels {
                let location_id = p.location.as_deref().map(|l| self.refs.id("loc", l)).transpose()?;
                let mut characters = Vec::new();
                for (key, state) in &p.cast {
                    let id = self.refs.id("char", key)?;
                    if !cast.contains(&id) {
                        cast.push(id.clone());
                    }
                    characters.push(PanelCharacter { character_id: id, state: state.clone() });
                }
                let mut texts = Vec::new();
                for t in &p.texts {
                    let character_id = t.speaker.as_deref().map(|s| self.refs.id("char", s)).transpose()?;
                    if let Some(id) = &character_id {
                        if !cast.contains(id) {
                            cast.push(id.clone());
                        }
                    }
                    texts.push(TextInput {
                        id: None,
                        kind: t.kind.to_owned(),
                        character_id,
                        content: t.content.clone(),
                    });
                }
                if let Some(l) = &location_id {
                    if !places.contains(l) {
                        places.push(l.clone());
                    }
                }
                panels.push(PanelInput {
                    id: None,
                    action: p.action.clone(),
                    framing: p.framing.clone(),
                    setting: p.setting.clone(),
                    artist_notes: p.artist_notes.clone(),
                    rhythm: p.rhythm.clone(),
                    location_id,
                    moment: p.moment.clone(),
                    continuity: p.continuity.clone(),
                    characters,
                    texts,
                });
            }
            let input = PageScriptInput {
                rhythm: page.rhythm.clone(),
                page_turn: page.page_turn,
                panels,
                page_label: page.key.clone(),
            };
            manga::save_page_script(pool, &node, &input).await?;

            let pov = page.pov.as_deref().map(|p| self.refs.id("char", p)).transpose()?;
            for id in &cast {
                let role = if pov.as_deref() == Some(id.as_str()) { "pov" } else { "present" };
                node_links::link_character(pool, &node, id, role).await?;
            }
            for id in &places {
                node_links::link_location(pool, &node, id, "setting").await?;
            }
        }
        Ok(())
    }

    /// Scénario des scènes (série, film) : en-tête, éléments, personnages et
    /// lieu reliés à la scène.
    async fn scene_scripts(&mut self) -> AppResult<()> {
        let pool = self.pool;
        for scene in &self.parsed.scenes {
            let node = self.refs.get("node", &scene.key)?;
            let location_id = scene.location.as_deref().map(|l| self.refs.id("loc", l)).transpose()?;
            let mut cast: Vec<String> = Vec::new();
            let mut blocks = Vec::with_capacity(scene.blocks.len());
            for b in &scene.blocks {
                let character_id = b.speaker.as_deref().map(|s| self.refs.id("char", s)).transpose()?;
                if let Some(id) = &character_id {
                    if !cast.contains(id) {
                        cast.push(id.clone());
                    }
                }
                blocks.push(BlockInput {
                    id: None,
                    kind: b.kind.to_owned(),
                    character_id,
                    parenthetical: b.parenthetical.clone(),
                    content: b.content.clone(),
                });
            }
            let input = SceneScriptInput {
                place: scene.place.clone(),
                location_id: location_id.clone(),
                time: scene.time.clone(),
                blocks,
            };
            series::save_scene_script(pool, &node, &input).await?;

            let pov = scene.pov.as_deref().map(|p| self.refs.id("char", p)).transpose()?;
            if let Some(id) = &pov {
                if !cast.contains(id) {
                    cast.push(id.clone());
                }
            }
            let mut states = Vec::new();
            for (key, state) in &scene.states {
                let id = self.refs.id("char", key)?;
                if !cast.contains(&id) {
                    cast.push(id.clone());
                }
                states.push((id, state));
            }
            for id in &cast {
                let role = if pov.as_deref() == Some(id.as_str()) { "pov" } else { "present" };
                node_links::link_character(pool, &node, id, role).await?;
            }
            for (id, state) in states {
                node_links::set_character_state(pool, &node, &id, state).await?;
            }
            if let Some(id) = &location_id {
                node_links::link_location(pool, &node, id, "setting").await?;
            }
        }
        Ok(())
    }

    async fn manuscript(&mut self) -> AppResult<()> {
        let data = &self.parsed.data;
        if let Some(m) = &data.manuscript {
            if m.goal.is_some() {
                novel::set_manuscript_goal(self.pool, m.goal).await?;
            }
            if m.daily_goal.is_some() {
                novel::set_daily_goal(self.pool, m.daily_goal).await?;
            }
        }
        if let Some(e) = &data.editorial {
            novel::update_editorial(
                self.pool,
                EditorialUpdate {
                    pitch: Some(e.pitch.clone()),
                    summary_short: Some(self.text(&e.summary_short)?.to_owned()),
                    summary_long: Some(self.text(&e.summary_long)?.to_owned()),
                },
            )
            .await?;
        }
        Ok(())
    }

    // -------------------------------------------------------------- Documents

    fn document_bytes(&self, name: &str, section: &str) -> AppResult<Vec<u8>> {
        let text = self.text(section)?;
        if name.to_lowercase().ends_with(".docx") {
            images::docx(&markup::plain_paragraphs(text)?)
        } else {
            Ok(format!("{text}\n").into_bytes())
        }
    }

    async fn documents(&mut self) -> AppResult<()> {
        let pool = self.pool;
        for def in &self.parsed.data.documents {
            let node = self.refs.id("node", &def.node)?;
            let bytes = match (&def.image, &def.text) {
                (Some(image), None) => image.png()?,
                (None, Some(section)) => self.document_bytes(&def.name, def.earlier.as_deref().unwrap_or(section))?,
                _ => return Err(invalid(format!("document {} : une image ou un texte", def.name))),
            };
            let created = documents::add(pool, &node, &def.name, &bytes).await?;
            if let (Some(_), Some(section)) = (&def.earlier, &def.text) {
                // La version précédente reste dans l'historique du document.
                let bytes = self.document_bytes(&def.name, section)?;
                documents::replace_content(pool, &created.id, &bytes, None).await?;
            }
            if let Some(note) = &def.note {
                documents::set_note(pool, &created.id, note).await?;
            }
        }
        Ok(())
    }

    // ---------------------------------------------------------------- Galerie

    async fn gallery(&mut self) -> AppResult<()> {
        let Some(def) = &self.parsed.data.gallery else { return Ok(()) };
        let pool = self.pool;
        if let Some(logo) = &def.logo {
            gallery::set_logo(pool, &logo.base64()?).await?;
        }
        for folder in &def.folders {
            let parent = folder.parent.as_deref().map(|p| self.refs.id("gfolder", p)).transpose()?;
            let created = gallery::create_folder(pool, parent.as_deref(), &folder.name).await?;
            self.refs.add("gfolder", &folder.key, &created.id)?;
        }
        for image in &def.images {
            let folder = image.folder.as_deref().map(|f| self.refs.id("gfolder", f)).transpose()?;
            let created =
                gallery::add_gallery_image(pool, &image.image.base64()?, image.caption.as_deref(), folder.as_deref())
                    .await?;
            if let Some(key) = &image.key {
                self.refs.add("gimage", key, &created.id)?;
            }
            if image.description.is_some() {
                gallery::update_gallery_image(
                    pool,
                    &created.id,
                    image.caption.as_deref(),
                    image.description.as_deref(),
                )
                .await?;
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------------ Notes

    async fn notes(&mut self) -> AppResult<()> {
        let def = &self.parsed.data.notes;
        let pool = self.pool;

        for folder in &def.folders {
            let parent = folder.parent.as_deref().map(|p| self.refs.id("folder", p)).transpose()?;
            let created = notes::create_folder(pool, parent.as_deref(), &folder.name).await?;
            self.refs.add("folder", &folder.key, &created.id)?;
        }
        // Les notes peuvent se citer entre elles : toutes sont créées avant
        // d'être remplies.
        let mut created_notes = Vec::new();
        for note in &def.notes {
            let folder = note.folder.as_deref().map(|f| self.refs.id("folder", f)).transpose()?;
            let created = notes::create_note(pool, folder.as_deref(), &note.title).await?;
            self.refs.add("note", &note.key, &created.id)?;
            created_notes.push((note, created.id));
        }
        for (note, id) in created_notes {
            let text = self.text(&format!("note:{}", note.key))?;
            let doc = markup::to_note(text, &|kind, k| self.refs.get(kind, k))?;
            notes::update_note(
                pool,
                &id,
                &NoteUpdate {
                    title: None,
                    content: Some(doc.content),
                    excerpt: Some(doc.excerpt),
                    pinned: Some(note.pinned),
                },
            )
            .await?;
        }
        for sticky in &def.stickies {
            let created = notes::create_sticky(pool, &sticky.color, sticky.x, sticky.y).await?;
            notes::update_sticky(
                pool,
                &created.id,
                &StickyUpdate {
                    text: Some(sticky.text.clone()),
                    color: None,
                    x: None,
                    y: None,
                    width: None,
                    height: None,
                    z: None,
                },
            )
            .await?;
        }
        if def.system_notes {
            system_note_service::set_enabled(pool, self.project_type, true, "fr").await?;
        }
        Ok(())
    }

    // ------------------------------------------------------------------ Trame

    async fn plot(&mut self) -> AppResult<()> {
        if let Some(plot) = &self.parsed.data.plot {
            let resolved = self.refs.resolve(plot)?;
            let text = resolved.to_string();
            plot_service::validate(&text)?;
            plot_service::save(self.pool, &text).await?;
        }
        Ok(())
    }

    // ------------------------------------------------- Arcs des personnages

    async fn arcs(&mut self) -> AppResult<()> {
        for value in &self.parsed.data.arcs {
            let mut arc = self.refs.resolve(value)?;
            let map = arc.as_object_mut().ok_or_else(|| invalid("arc : objet attendu"))?;
            let character = map
                .remove("character")
                .and_then(|c| c.as_str().map(str::to_owned))
                .ok_or_else(|| invalid("arc : « character » manquant"))?;
            // Chaque étape a son identifiant, comme dans l'application.
            if let Some(beats) = map.get_mut("beats").and_then(Value::as_array_mut) {
                for beat in beats.iter_mut().filter_map(Value::as_object_mut) {
                    beat.entry("id").or_insert_with(|| Value::String(crate::utils::new_id()));
                }
            }
            map.entry("version").or_insert(Value::from(1));
            crate::services::character_arc_service::save(self.pool, &character, &arc.to_string()).await?;
        }
        Ok(())
    }

    // ---------------------------------------------- Planches d'inspiration

    async fn boards(&mut self) -> AppResult<()> {
        use crate::services::board_service;
        for def in &self.parsed.data.boards {
            let board = board_service::create(self.pool, &def.name).await?;
            let mut items = Vec::with_capacity(def.items.len());
            for item in &def.items {
                let mut item = self.refs.resolve(item)?;
                let map = item
                    .as_object_mut()
                    .ok_or_else(|| invalid(format!("planche « {} » : élément : objet attendu", def.name)))?;
                map.entry("id").or_insert_with(|| Value::String(crate::utils::new_id()));
                items.push(item);
            }
            let links = def.links.iter().map(|link| self.refs.resolve(link)).collect::<AppResult<Vec<_>>>()?;
            let data = serde_json::json!({ "version": 1, "items": items, "links": links }).to_string();
            board_service::save_items(self.pool, &board.id, &data).await?;
        }
        Ok(())
    }

    // --------------------------------------------------------------- Versions

    async fn versions(&mut self) -> AppResult<()> {
        for v in &self.parsed.data.versions {
            let item = if v.item == "default" { v.item.clone() } else { self.refs.id("node", &v.item)? };
            if !v.earlier_panels.is_empty() {
                self.named_earlier_panels(&item, v).await?;
                continue;
            }
            history::create_named_version(self.pool, &v.kind, &item, &v.name).await?;
            if let Some(section) = &v.then {
                let html = self.html(section)?;
                match v.kind.as_str() {
                    "structureNode" => {
                        novel::write_content(self.pool, &item, &html, false).await?;
                    }
                    "synopsis" => {
                        let current = synopsis_service::get_synopsis(self.pool).await?;
                        synopsis_service::update_synopsis(
                            self.pool,
                            &html,
                            &current.genres,
                            &current.subgenres,
                            &current.tone,
                        )
                        .await?;
                    }
                    _ => {
                        return Err(invalid(format!(
                            "version « {} » : seuls le texte d'une scène et le synopsis peuvent être réécrits",
                            v.name
                        )))
                    }
                }
            }
        }
        Ok(())
    }
}

impl Builder<'_> {
    /// Écrit l'état antérieur des cases d'une page, le garde sous le nom donné,
    /// puis remet les cases du scénario.
    async fn named_earlier_panels(&self, page_id: &str, v: &VersionDef) -> AppResult<()> {
        let pool = self.pool;
        let page = structure::find_node(pool, page_id)
            .await?
            .ok_or_else(|| invalid(format!("version « {} » : page inconnue", v.name)))?;
        let snapshot = manga::panels_snapshot(pool, page_id).await?;
        let read = || {
            serde_json::from_str::<Vec<PanelInput>>(&snapshot)
                .map_err(|e| invalid(format!("version « {} » : {e}", v.name)))
        };
        let script = |panels| PageScriptInput {
            rhythm: page.rhythm.clone(),
            page_turn: page.page_turn,
            panels,
            page_label: page.title.clone(),
        };

        let mut earlier = read()?;
        for change in &v.earlier_panels {
            let panel = earlier
                .get_mut(change.panel)
                .ok_or_else(|| invalid(format!("version « {} » : case {} absente", v.name, change.panel)))?;
            panel.action = change.action.clone();
            if let (Some(content), Some(first)) = (&change.text, panel.texts.first_mut()) {
                first.content = content.clone();
            }
        }
        manga::save_page_script(pool, page_id, &script(earlier)).await?;
        history::create_named_version(pool, &v.kind, page_id, &v.name).await?;
        manga::save_page_script(pool, page_id, &script(read()?)).await?;
        Ok(())
    }
}

/// Sorte des références vers les types ajoutés par l'auteur d'un module
/// (`@itype:…`, `@stype:…`, `@ftype:…`, `@ptype:…`, `@mtype:…`).
fn custom_type_kind(module: Module) -> &'static str {
    match module {
        Module::Item => "itype",
        Module::Species => "stype",
        Module::Faction => "ftype",
        Module::People => "ptype",
        Module::Magic => "mtype",
    }
}

fn world_module(name: &str) -> AppResult<Module> {
    match name {
        "item" => Ok(Module::Item),
        "species" => Ok(Module::Species),
        "faction" => Ok(Module::Faction),
        "people" => Ok(Module::People),
        "magic" => Ok(Module::Magic),
        other => Err(invalid(format!("module inconnu : {other}"))),
    }
}

#[cfg(test)]
mod tests;
