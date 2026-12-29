//! Paquet de **données** `.ganixpkg` : des fiches choisies par l'auteur
//! (personnages, lieux, objets, faune et flore, factions, peuples, magie),
//! à reprendre dans un autre projet sans les ressaisir.
//!
//! ```text
//! mon-manga — données.ganixpkg
//! ├── manifest.xml    identité (formatVersion="2")
//! ├── checksums.xml   empreinte SHA-256 de data.json
//! ├── data.json       les fiches et les liens entre elles
//! └── assets/3f/3fa9c1…e2.png   images, nommées par leur empreinte
//! ```
//!
//! La version 2 du format fait dire aux versions de GANIS qui ne connaissent
//! que les modèles « mettez l'application à jour ».
//!
//! # Ce qui est copié
//! Tous les champs des fiches, leurs images (et leur cadrage), les types
//! ajoutés par l'auteur qu'elles utilisent, et les liens dont **les deux
//! côtés** sont choisis. Rien de l'histoire : ni scènes, ni bornes « depuis /
//! jusqu'à », ni trajectoires, ni notes.
//!
//! # Import
//! Le fichier est relu et revalidé en entier ; les fiches choisies reçoivent
//! de nouveaux identifiants et sont **ajoutées** en une seule transaction :
//! tout, ou rien. Aucune fiche du projet n'est modifiée.

use super::*;
use crate::error::ErrorCode;
use crate::services::character_service::{self, FieldKind as CharacterField, MAX_IMAGE_BYTES};
use crate::services::image_frame_service::{self, Frame, MAX_ZOOM};
use crate::services::location_service::{self, CustomType, FieldKind as LocationField};
use crate::services::world_link_service::{self, table_of};
use crate::services::world_service::{self, Module};
use crate::services::{character_location_service, nesting, relation_service, stored_json};
use std::collections::HashMap;

/// Version de format d'un paquet de données.
pub const DATA_PACKAGE_FORMAT_VERSION: u32 = 2;

const DATA_JSON: &str = "data.json";
const MAX_DATA_JSON_BYTES: u64 = 128 * 1024 * 1024;
const MAX_SHEETS: usize = 20_000;
const MAX_LINKS: usize = 200_000;
/// Types ajoutés par module (même limite que dans les paramètres).
const MAX_CUSTOM_TYPES: usize = 50;

const MAX_PERSON_NAME: usize = 100;
const MAX_SHEET_NAME: usize = 200;
const MAX_CHOICE: usize = 60;
const MAX_CAPTION: usize = 200;
const MAX_LABEL: usize = 100;
const MAX_LINK_TEXT: usize = 5_000;

/// Sortes de fiches, dans l'ordre de l'interface.
const SHEET_KINDS: [&str; 7] = ["character", "location", "item", "species", "faction", "people", "magic"];

// ----------------------------------------------------------------------------
// Contenu du paquet
// ----------------------------------------------------------------------------

/// Une fiche, désignée par sa sorte et son identifiant.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetRef {
    pub kind: String,
    pub id: String,
}

impl SheetRef {
    fn new(kind: &str, id: &str) -> Self {
        Self { kind: kind.to_owned(), id: id.to_owned() }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageData {
    /// La carte « Pouvoirs » était affichée dans le projet d'origine.
    #[serde(default)]
    pub powers_enabled: bool,
    #[serde(default)]
    pub types: Vec<DataType>,
    pub sheets: Vec<DataSheet>,
    #[serde(default)]
    pub relations: Vec<DataRelation>,
    #[serde(default)]
    pub places: Vec<DataPlace>,
    #[serde(default)]
    pub links: Vec<DataLink>,
    /// Sortes de fiches dont les types ajoutés sont illisibles dans ce
    /// projet : jamais écrit dans un fichier.
    #[serde(skip)]
    pub damaged_types: Vec<String>,
}

/// Type ajouté par l'auteur et utilisé par une fiche du paquet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataType {
    pub kind: String,
    pub id: String,
    pub name: String,
    pub category: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DataSheet {
    pub kind: String,
    pub id: String,
    /// Prénom, nom et rôle : personnage seulement.
    pub first_name: String,
    pub last_name: String,
    pub role: String,
    /// Nom et type : toutes les autres fiches.
    pub name: String,
    #[serde(rename = "type")]
    pub entry_type: String,
    pub nature: Option<String>,
    pub parent_id: Option<String>,
    /// Faune et flore : fiche de personnage de cet animal.
    pub character_id: Option<String>,
    pub status: String,
    pub fields: BTreeMap<String, String>,
    pub portrait: Option<DataImage>,
    pub gallery: Vec<DataImage>,
    /// Champs illisibles dans ce projet : jamais écrit dans un fichier.
    #[serde(skip)]
    pub damaged: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataImage {
    pub file: String,
    #[serde(default)]
    pub caption: Option<String>,
    #[serde(default)]
    pub frame: Option<Frame>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct DataRelation {
    pub source_id: String,
    pub target_id: String,
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub link_type: String,
    pub label: String,
    pub description: String,
    pub directed: bool,
    pub intensity: i64,
    pub sentiment: String,
    pub family_link: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct DataPlace {
    pub character_id: String,
    pub location_id: String,
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub link_type: String,
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct DataLink {
    pub source_kind: String,
    pub source_id: String,
    pub target_kind: String,
    pub target_id: String,
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub link_type: String,
    pub label: String,
    pub description: String,
}

// ----------------------------------------------------------------------------
// Types échangés avec l'interface
// ----------------------------------------------------------------------------

/// Fiche proposée au choix (export comme import).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetChoice {
    pub kind: String,
    pub id: String,
    pub name: String,
}

/// Lien entre deux fiches proposées.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetEdge {
    pub from: SheetRef,
    pub to: SheetRef,
}

/// Fiches au choix et liens entre elles.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetCatalog {
    pub sheets: Vec<SheetChoice>,
    pub links: Vec<SheetEdge>,
}

/// Ce que l'interface demande d'exporter.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataPackageDraft {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub author: Option<String>,
    pub source_project_type: Option<String>,
    pub sheets: Vec<SheetRef>,
}

impl DataPackageDraft {
    /// Identité du paquet, nettoyée et contrôlée.
    pub fn info(&self) -> AppResult<PackageInfo> {
        let info = PackageInfo {
            id: new_id(),
            name: self.name.clone(),
            description: self.description.clone(),
            author: self.author.clone(),
            created_at: now_utc(),
            created_with: app_version().to_owned(),
            source_project_type: self.source_project_type.clone(),
        }
        .cleaned();
        validate_info(&info)?;
        Ok(info)
    }
}

/// Résultat d'un export.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataExportReport {
    pub sheets: usize,
    pub images: usize,
    /// Liens vers des fiches non choisies, laissés de côté.
    pub links_left_out: usize,
    /// Valeurs ou images illisibles du projet, laissées de côté.
    pub skipped: usize,
}

/// Résultat d'un import.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataImportReport {
    /// Fiches créées, avec leur nouvel identifiant.
    pub sheets: Vec<SheetChoice>,
    pub links_left_out: usize,
    /// Modules du projet activés pour montrer les fiches ajoutées.
    pub modules_enabled: Vec<String>,
    pub powers_enabled: bool,
}

/// Paquet de données relu et contrôlé.
#[derive(Debug)]
pub struct DataPackage {
    pub info: PackageInfo,
    pub data: PackageData,
    /// Empreinte de `data.json` : le fichier importé est bien celui montré.
    pub fingerprint: String,
}

// ----------------------------------------------------------------------------
// Contrôle d'une valeur
// ----------------------------------------------------------------------------

/// Texte enregistré sans espaces autour, dans sa limite.
fn bounded(value: &str, max: usize, what: &str) -> AppResult<String> {
    let value = value.trim();
    if value.chars().count() > max {
        return Err(package_damaged(format!("{what} trop long")));
    }
    Ok(value.to_owned())
}

fn required_text(value: &str, max: usize, what: &str) -> AppResult<String> {
    let value = bounded(value, max, what)?;
    if value.is_empty() {
        return Err(package_damaged(format!("{what} manquant")));
    }
    Ok(value)
}

fn one_of(value: &str, allowed: &[&str], what: &str) -> AppResult<()> {
    if allowed.contains(&value) {
        Ok(())
    } else {
        Err(package_damaged(format!("{what} inconnu : {value}")))
    }
}

/// Valeur d'un champ, contrôlée comme à la saisie (`None` : vide, ou lien
/// vers le découpage). Un champ inconnu vient d'une version plus récente.
fn clean_field(kind: &str, key: &str, raw: &str) -> AppResult<Option<String>> {
    let unknown = || package_too_new(format!("Champ inconnu : {kind}.{key}"));

    let cleaned = match kind {
        "character" => {
            let def = character_service::find_field(key).ok_or_else(unknown)?;
            if def.kind == CharacterField::Reference {
                return Ok(None);
            }
            character_service::clean_value(def, raw)
        }
        "location" => {
            let def = location_service::catalog().field(key).ok_or_else(unknown)?;
            if matches!(def.kind, LocationField::Location | LocationField::Character) {
                // Identifiant d'une fiche : vérifié avec les liens.
                return Ok(Some(raw.trim().to_owned()).filter(|v| !v.is_empty() && v.len() <= def.max_length));
            }
            location_service::clean_plain_value(def, raw)
        }
        _ => {
            let module = Module::from_kind(kind).ok_or_else(|| package_damaged("Sorte de fiche inconnue"))?;
            let def = module.catalog().field(key).ok_or_else(unknown)?;
            world_service::clean_plain_value(def, raw)
        }
    };

    cleaned.map_err(|e| package_damaged(format!("{kind}.{key} : {e}")))
}

fn has_category(kind: &str, category: &str) -> bool {
    match Module::from_kind(kind) {
        Some(module) => module.catalog().has_category(category),
        None => kind == "location" && location_service::catalog().has_category(category),
    }
}

fn is_builtin_type(kind: &str, id: &str) -> bool {
    match Module::from_kind(kind) {
        Some(module) => module.catalog().builtin_type(id).is_some(),
        None => kind == "location" && location_service::catalog().builtin_type(id).is_some(),
    }
}

/// Image du paquet (jamais un autre document).
fn is_image_name(name: &str) -> bool {
    parse_asset_name(name).is_some_and(|(_, extension)| extension != "bin")
}

impl DataImage {
    fn check(&self) -> AppResult<()> {
        if !is_image_name(&self.file) {
            return Err(package_damaged("Nom d'image invalide"));
        }
        if self.caption.as_ref().is_some_and(|c| c.chars().count() > MAX_CAPTION) {
            return Err(package_damaged("Légende trop longue"));
        }
        if let Some(frame) = self.frame {
            let percent = |v: f64| (0.0..=100.0).contains(&v);
            if !percent(frame.x) || !percent(frame.y) || !(1.0..=MAX_ZOOM).contains(&frame.zoom) {
                return Err(package_damaged("Cadrage invalide"));
            }
        }
        Ok(())
    }
}

// ----------------------------------------------------------------------------
// Fiches et liens
// ----------------------------------------------------------------------------

impl DataSheet {
    fn sheet_ref(&self) -> SheetRef {
        SheetRef::new(&self.kind, &self.id)
    }

    fn display_name(&self) -> String {
        if self.kind == "character" {
            format!("{} {}", self.first_name, self.last_name).trim().to_owned()
        } else {
            self.name.clone()
        }
    }

    /// Fiches désignées par les champs de celle-ci (clé du champ, fiche).
    /// Un lieu saisi en texte libre (« Origine ») y figure aussi : seul un
    /// identifiant connu compte.
    fn field_refs(&self) -> Vec<(&'static str, SheetRef)> {
        let mut refs = Vec::new();

        if self.kind == "character" {
            for key in character_service::place_field_keys() {
                if let Some(value) = self.fields.get(key) {
                    refs.push((key, SheetRef::new("location", value)));
                }
            }
        } else if self.kind == "location" {
            for def in &location_service::catalog().fields {
                let kind = match def.kind {
                    LocationField::Location => "location",
                    LocationField::Character => "character",
                    _ => continue,
                };
                if let Some(value) = self.fields.get(&def.key) {
                    refs.push((def.key.as_str(), SheetRef::new(kind, value)));
                }
            }
        }

        refs
    }

    /// Contrôle la fiche seule (sans ses liens).
    fn validate(&mut self, types: &BTreeSet<(String, String)>) -> AppResult<()> {
        one_of(&self.kind, &SHEET_KINDS, "Sorte de fiche")?;
        check_line(&self.id, 100, "Identifiant")?;
        self.status = required_text(&self.status, MAX_CHOICE, "Statut")?;

        if self.kind == "character" {
            self.first_name = bounded(&self.first_name, MAX_PERSON_NAME, "Prénom")?;
            self.last_name = bounded(&self.last_name, MAX_PERSON_NAME, "Nom")?.to_uppercase();
            if self.first_name.is_empty() && self.last_name.is_empty() {
                return Err(package_damaged("Personnage sans nom"));
            }
            self.role = required_text(&self.role, MAX_CHOICE, "Rôle")?;
            if self.parent_id.is_some() {
                return Err(package_damaged("Personnage rangé dans une fiche"));
            }
        } else {
            self.name = required_text(&self.name, MAX_SHEET_NAME, "Nom")?;
            if !is_builtin_type(&self.kind, &self.entry_type)
                && !types.contains(&(self.kind.clone(), self.entry_type.clone()))
            {
                return Err(package_damaged(format!("Type inconnu : {}", self.entry_type)));
            }
        }

        // Nature : faune et flore seulement (espèce ou individu).
        let natures = Module::from_kind(&self.kind).map(|m| &m.catalog().natures).filter(|n| !n.is_empty());
        let nature_ok = match (&self.nature, natures) {
            (None, None) => true,
            (Some(nature), Some(known)) => known.iter().any(|n| &n.id == nature),
            _ => false,
        };
        if !nature_ok || (self.character_id.is_some() && self.nature.as_deref() != Some("individual")) {
            return Err(package_damaged("Nature invalide"));
        }

        let mut fields = BTreeMap::new();
        for (key, raw) in &self.fields {
            if let Some(value) = clean_field(&self.kind, key, raw)? {
                fields.insert(key.clone(), value);
            }
        }
        self.fields = fields;

        if self.gallery.len() as i64 > character_service::MAX_GALLERY_IMAGES {
            return Err(package_damaged("Galerie trop grande"));
        }
        self.portrait.iter().chain(&self.gallery).try_for_each(DataImage::check)
    }
}

impl PackageData {
    /// Vérifie et nettoie tout le contenu, comme si chaque fiche était
    /// saisie dans GANIS. Le fichier peut venir de n'importe qui.
    fn validated(mut self) -> AppResult<Self> {
        if self.sheets.is_empty() {
            return Err(package_damaged("Aucune fiche"));
        }
        if self.sheets.len() > MAX_SHEETS
            || self.relations.len() + self.places.len() + self.links.len() > MAX_LINKS
            || self.types.len() > MAX_CUSTOM_TYPES * SHEET_KINDS.len()
        {
            return Err(package_damaged("Trop d'éléments"));
        }

        let mut types = BTreeSet::new();
        for item in &mut self.types {
            item.name = required_text(&item.name, MAX_CHOICE, "Type")?;
            if !has_category(&item.kind, &item.category) || !types.insert((item.kind.clone(), item.id.clone())) {
                return Err(package_damaged("Type invalide"));
            }
        }

        for sheet in &mut self.sheets {
            sheet.validate(&types)?;
        }
        self.check_references()?;
        self.check_links()?;
        Ok(self)
    }

    /// Fiches uniques ; rangements et associations entre fiches du paquet.
    fn check_references(&self) -> AppResult<()> {
        let mut index: HashMap<SheetRef, &DataSheet> = HashMap::new();
        for sheet in &self.sheets {
            if index.insert(sheet.sheet_ref(), sheet).is_some() {
                return Err(package_damaged("Fiche en double"));
            }
        }

        let mut animals = BTreeSet::new();
        for sheet in &self.sheets {
            if let Some(character) = &sheet.character_id {
                if !index.contains_key(&SheetRef::new("character", character)) || !animals.insert(character) {
                    return Err(package_damaged("Personnage associé invalide"));
                }
            }

            // Remonte les parents : pas de boucle, pas trop de niveaux.
            let mut level = 1;
            let mut current = sheet;
            while let Some(parent) = &current.parent_id {
                current = index
                    .get(&SheetRef::new(&sheet.kind, parent))
                    .copied()
                    .ok_or_else(|| package_damaged("Fiche parente absente"))?;
                level += 1;
                if level > nesting::MAX_NESTING || current.nature.as_deref().is_some_and(|n| n != "species") {
                    return Err(package_damaged("Rangement invalide"));
                }
            }
        }
        Ok(())
    }

    fn check_links(&mut self) -> AppResult<()> {
        let known: BTreeSet<SheetRef> = self.sheets.iter().map(DataSheet::sheet_ref).collect();
        let check_pair = |from: SheetRef, to: SheetRef| -> AppResult<()> {
            if from == to || !known.contains(&from) || !known.contains(&to) {
                return Err(package_damaged("Lien invalide"));
            }
            Ok(())
        };
        let check_texts = |label: &mut String, description: &mut String| -> AppResult<()> {
            *label = bounded(label, MAX_LABEL, "Libellé")?;
            *description = bounded(description, MAX_LINK_TEXT, "Description")?;
            Ok(())
        };

        for item in &mut self.relations {
            check_pair(SheetRef::new("character", &item.source_id), SheetRef::new("character", &item.target_id))?;
            one_of(&item.link_type, &relation_service::TYPES, "Type de relation")?;
            one_of(&item.sentiment, &relation_service::SENTIMENTS, "Tonalité")?;
            if let Some(link) = &item.family_link {
                one_of(link, &relation_service::FAMILY_LINKS, "Lien familial")?;
                if item.link_type != "family" {
                    return Err(package_damaged("Lien familial invalide"));
                }
                // Même règle qu'à la saisie (`relation_service`).
                item.directed = matches!(link.as_str(), "parent" | "grandparent" | "auntUncle");
            }
            if !(1..=5).contains(&item.intensity) {
                return Err(package_damaged("Intensité invalide"));
            }
            check_texts(&mut item.label, &mut item.description)?;
        }

        for item in &mut self.places {
            check_pair(SheetRef::new("character", &item.character_id), SheetRef::new("location", &item.location_id))?;
            one_of(&item.link_type, &character_location_service::TYPES, "Type de lien")?;
            check_texts(&mut item.label, &mut item.description)?;
        }

        for item in &mut self.links {
            check_pair(
                SheetRef::new(&item.source_kind, &item.source_id),
                SheetRef::new(&item.target_kind, &item.target_id),
            )?;
            let link_type = world_link_service::catalog().types.iter().find(|t| t.id == item.link_type);
            if !link_type.is_some_and(|t| t.from.contains(&item.source_kind) && t.to.contains(&item.target_kind)) {
                return Err(package_damaged(format!("Type de lien inconnu : {}", item.link_type)));
            }
            check_texts(&mut item.label, &mut item.description)?;
        }
        Ok(())
    }

    /// Tous les liens entre fiches présentes, quelle que soit leur nature.
    fn edges(&self) -> Vec<SheetEdge> {
        let known: BTreeSet<SheetRef> = self.sheets.iter().map(DataSheet::sheet_ref).collect();
        let mut edges = Vec::new();

        for sheet in &self.sheets {
            let from = sheet.sheet_ref();
            let parent = sheet.parent_id.iter().map(|id| SheetRef::new(&sheet.kind, id));
            let character = sheet.character_id.iter().map(|id| SheetRef::new("character", id));
            let fields = sheet.field_refs().into_iter().map(|(_, to)| to);
            edges.extend(parent.chain(character).chain(fields).map(|to| SheetEdge { from: from.clone(), to }));
        }
        edges.extend(self.relations.iter().map(|r| SheetEdge {
            from: SheetRef::new("character", &r.source_id),
            to: SheetRef::new("character", &r.target_id),
        }));
        edges.extend(self.places.iter().map(|p| SheetEdge {
            from: SheetRef::new("character", &p.character_id),
            to: SheetRef::new("location", &p.location_id),
        }));
        edges.extend(self.links.iter().map(|l| SheetEdge {
            from: SheetRef::new(&l.source_kind, &l.source_id),
            to: SheetRef::new(&l.target_kind, &l.target_id),
        }));

        edges.retain(|edge| edge.from != edge.to && known.contains(&edge.from) && known.contains(&edge.to));
        edges
    }

    /// Fiches au choix et liens entre elles.
    pub fn catalog(&self) -> SheetCatalog {
        SheetCatalog {
            sheets: self
                .sheets
                .iter()
                .map(|s| SheetChoice { kind: s.kind.clone(), id: s.id.clone(), name: s.display_name() })
                .collect(),
            links: self.edges(),
        }
    }

    /// Ne garde que les fiches choisies et les liens entre elles. Retourne
    /// aussi le nombre de liens laissés de côté (un seul côté choisi).
    fn restricted(mut self, chosen: &BTreeSet<SheetRef>) -> (Self, usize) {
        let left_out = self.edges().iter().filter(|e| chosen.contains(&e.from) != chosen.contains(&e.to)).count();

        let names: HashMap<SheetRef, String> =
            self.sheets.iter().map(|sheet| (sheet.sheet_ref(), sheet.display_name())).collect();
        let kept = |kind: &str, id: &str| {
            let item = SheetRef::new(kind, id);
            chosen.contains(&item) && names.contains_key(&item)
        };

        self.sheets.retain(|sheet| chosen.contains(&sheet.sheet_ref()));
        for sheet in &mut self.sheets {
            let kind = sheet.kind.clone();
            sheet.parent_id = sheet.parent_id.take().filter(|id| kept(&kind, id));
            sheet.character_id = sheet.character_id.take().filter(|id| kept("character", id));

            for (key, target) in sheet.field_refs() {
                if kept(&target.kind, &target.id) {
                    continue;
                }
                if kind != "character" {
                    sheet.fields.remove(key);
                } else if let Some(name) = names.get(&target) {
                    // « Origine » accepte un texte libre : le nom du lieu
                    // reste lisible même si sa fiche n'est pas reprise.
                    sheet.fields.insert(key.to_owned(), name.clone());
                }
            }
        }

        self.relations.retain(|r| kept("character", &r.source_id) && kept("character", &r.target_id));
        self.places.retain(|p| kept("character", &p.character_id) && kept("location", &p.location_id));
        self.links.retain(|l| kept(&l.source_kind, &l.source_id) && kept(&l.target_kind, &l.target_id));

        let used: BTreeSet<(&str, &str)> =
            self.sheets.iter().map(|s| (s.kind.as_str(), s.entry_type.as_str())).collect();
        self.types.retain(|t| used.contains(&(t.kind.as_str(), t.id.as_str())));
        (self, left_out)
    }

    /// Images citées par les fiches (une image partagée n'y est qu'une fois).
    fn image_files(&self) -> BTreeSet<&str> {
        self.sheets.iter().flat_map(|s| s.portrait.iter().chain(&s.gallery)).map(|i| i.file.as_str()).collect()
    }
}

// ----------------------------------------------------------------------------
// Lecture du projet
// ----------------------------------------------------------------------------

fn data_type(kind: &str, item: CustomType) -> DataType {
    DataType { kind: kind.to_owned(), id: item.id, name: item.name, category: item.category }
}

/// Toutes les fiches du projet et leurs liens, sans les images.
async fn load(pool: &SqlitePool) -> AppResult<PackageData> {
    let mut data = PackageData {
        powers_enabled: character_service::get_settings(pool).await?.powers_enabled,
        ..PackageData::default()
    };

    for character in character_service::list_characters(pool).await? {
        data.sheets.push(DataSheet {
            kind: "character".to_owned(),
            id: character.id,
            first_name: character.first_name,
            last_name: character.last_name,
            role: character.role,
            status: character.status,
            fields: character.fields,
            damaged: character.damaged,
            ..DataSheet::default()
        });
    }

    for location in location_service::list_locations(pool).await? {
        data.sheets.push(DataSheet {
            kind: "location".to_owned(),
            id: location.id,
            name: location.name,
            entry_type: location.kind,
            parent_id: location.parent_id,
            status: location.status,
            fields: location.fields,
            damaged: location.damaged,
            ..DataSheet::default()
        });
    }
    let settings = location_service::get_settings(pool).await?;
    if settings.damaged.contains(&"customTypes") {
        data.damaged_types.push("location".to_owned());
    }
    data.types.extend(settings.custom_types.into_iter().map(|t| data_type("location", t)));

    for module in SHEET_KINDS.into_iter().filter_map(Module::from_kind) {
        for entry in world_service::list_entries(pool, module).await? {
            data.sheets.push(DataSheet {
                kind: module.kind().to_owned(),
                id: entry.id,
                name: entry.name,
                entry_type: entry.kind,
                nature: entry.nature,
                parent_id: entry.parent_id,
                character_id: entry.character_id,
                status: entry.status,
                fields: entry.fields,
                damaged: entry.damaged,
                ..DataSheet::default()
            });
        }
        let settings = world_service::get_settings(pool, module).await?;
        if settings.damaged.contains(&"customTypes") {
            data.damaged_types.push(module.kind().to_owned());
        }
        data.types.extend(settings.custom_types.into_iter().map(|t| data_type(module.kind(), t)));
    }

    data.relations = sqlx::query_as(
        "SELECT source_id, target_id, type, label, description, directed, intensity, sentiment, family_link \
         FROM character_relations ORDER BY created_at, id",
    )
    .fetch_all(pool)
    .await?;
    data.places = sqlx::query_as(
        "SELECT character_id, location_id, type, label, description FROM character_locations ORDER BY created_at, id",
    )
    .fetch_all(pool)
    .await?;
    data.links = sqlx::query_as(
        "SELECT source_kind, source_id, target_kind, target_id, type, label, description \
         FROM world_links ORDER BY created_at, id",
    )
    .fetch_all(pool)
    .await?;

    Ok(data)
}

/// Fiches du projet à proposer au choix, avec leurs liens.
pub async fn project_sheets(pool: &SqlitePool) -> AppResult<SheetCatalog> {
    Ok(load(pool).await?.catalog())
}

// ----------------------------------------------------------------------------
// Export
// ----------------------------------------------------------------------------

type PackageWriter = zip::ZipWriter<BufWriter<File>>;

fn write_error(e: impl std::fmt::Display) -> AppError {
    io_error("Écriture du paquet", e)
}

fn write_entry(zip: &mut PackageWriter, name: &str, bytes: &[u8], compress: bool) -> AppResult<()> {
    let method = if compress { zip::CompressionMethod::Deflated } else { zip::CompressionMethod::Stored };
    let options = zip::write::SimpleFileOptions::default().compression_method(method);
    zip.start_file(name, options).map_err(write_error)?;
    zip.write_all(bytes).map_err(write_error)
}

/// Ajoute une image à l'archive (une seule fois par contenu). `None` : image
/// illisible ou trop lourde, que l'import refuserait.
fn write_image(zip: &mut PackageWriter, written: &mut BTreeSet<String>, bytes: &[u8]) -> AppResult<Option<String>> {
    let Some(extension) = image_extension(bytes).filter(|_| bytes.len() <= MAX_IMAGE_BYTES) else {
        return Ok(None);
    };
    let name = asset_entry_name(&sha256_hex(bytes), extension);
    if written.insert(name.clone()) {
        write_entry(zip, &name, bytes, false)?;
    }
    Ok(Some(name))
}

/// Écrit les fiches choisies dans `target` : nom temporaire, relecture
/// complète, puis renommage (un échec ne laisse jamais un faux paquet).
pub async fn write_data_package(
    pool: &SqlitePool,
    info: &PackageInfo,
    chosen: &[SheetRef],
    target: &Path,
) -> AppResult<DataExportReport> {
    let chosen: BTreeSet<SheetRef> = chosen.iter().cloned().collect();
    let (mut data, links_left_out) = load(pool).await?.restricted(&chosen);
    if data.sheets.is_empty() {
        return Err(package_empty());
    }
    // Elle partirait vide, sans que personne le sache.
    if let Some(sheet) = data.sheets.iter().find(|sheet| sheet.damaged) {
        let name = sheet.display_name();
        let message = format!("« {name} » est une fiche illisible : ses données sont abîmées. Rien n'a été exporté.");
        return Err(AppError::new(ErrorCode::Database, message)
            .with_key("sheet.exportUnreadable")
            .with_param("name", name));
    }
    // Son type ajouté serait perdu en route.
    if data.sheets.iter().any(|s| s.entry_type.starts_with("custom-") && data.damaged_types.contains(&s.kind)) {
        return Err(stored_json::unreadable());
    }
    let mut report = DataExportReport { sheets: data.sheets.len(), links_left_out, ..Default::default() };

    // Une valeur que la saisie refuserait aujourd'hui (champ retiré du
    // catalogue…) ne bloque pas l'export : elle est laissée de côté.
    for sheet in &mut data.sheets {
        let kind = sheet.kind.clone();
        let before = sheet.fields.len();
        sheet.fields.retain(|key, value| clean_field(&kind, key, value).is_ok());
        report.skipped += before - sheet.fields.len();
    }

    let part = part_path(target);
    let result = write_and_verify(pool, info, data, &part, &mut report)
        .await
        .and_then(|()| std::fs::rename(&part, target).map_err(|e| io_error("Renommage du fichier", e)));
    if let Err(e) = result {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    Ok(report)
}

/// Écrit l'archive puis la relit avec les mêmes contrôles qu'à l'ouverture.
async fn write_and_verify(
    pool: &SqlitePool,
    info: &PackageInfo,
    data: PackageData,
    part: &Path,
    report: &mut DataExportReport,
) -> AppResult<()> {
    let fingerprint = write_archive(pool, info, data, part, report).await?;
    let path = part.to_owned();
    let read = tokio::task::spawn_blocking(move || read_data_package(&path)).await.map_err(AppError::internal)??;
    if read.fingerprint != fingerprint || &read.info != info {
        return Err(package_damaged("Relecture différente du paquet écrit"));
    }
    Ok(())
}

/// Écrit l'archive, une image à la fois en mémoire. Retourne l'empreinte de
/// `data.json`.
async fn write_archive(
    pool: &SqlitePool,
    info: &PackageInfo,
    mut data: PackageData,
    part: &Path,
    report: &mut DataExportReport,
) -> AppResult<String> {
    let file = File::create(part).map_err(|e| io_error("Création du fichier", e))?;
    let mut zip = zip::ZipWriter::new(BufWriter::new(file));
    write_entry(&mut zip, MANIFEST, &package_manifest_xml(info, DATA_PACKAGE_FORMAT_VERSION)?, true)?;

    let frames: HashMap<String, Frame> = image_frame_service::list(pool)
        .await?
        .into_iter()
        .map(|f| (f.key, Frame { x: f.x, y: f.y, zoom: f.zoom }))
        .collect();

    let mut images = BTreeSet::new();
    for sheet in &mut data.sheets {
        let kind = sheet.kind.clone();

        let portrait: Option<Vec<u8>> =
            sqlx::query_scalar(&format!("SELECT data FROM {kind}_portraits WHERE {kind}_id = ?"))
                .bind(&sheet.id)
                .fetch_optional(pool)
                .await?;
        if let Some(bytes) = portrait {
            match write_image(&mut zip, &mut images, &bytes)? {
                Some(file) => {
                    let frame = frames.get(&format!("{kind}:{}", sheet.id)).copied();
                    sheet.portrait = Some(DataImage { file, caption: None, frame });
                }
                None => report.skipped += 1,
            }
        }

        // La galerie des personnages n'a pas de légendes.
        let caption = if kind == "character" { "NULL" } else { "caption" };
        let gallery: Vec<(String, Option<String>)> = sqlx::query_as(&format!(
            "SELECT id, {caption} FROM {kind}_images WHERE {kind}_id = ? ORDER BY position, created_at"
        ))
        .bind(&sheet.id)
        .fetch_all(pool)
        .await?;
        for (id, caption) in gallery {
            let bytes: Vec<u8> = sqlx::query_scalar(&format!("SELECT data FROM {kind}_images WHERE id = ?"))
                .bind(&id)
                .fetch_one(pool)
                .await?;
            match write_image(&mut zip, &mut images, &bytes)? {
                Some(file) => {
                    let frame = frames.get(&format!("image:{id}")).copied();
                    sheet.gallery.push(DataImage { file, caption, frame });
                }
                None => report.skipped += 1,
            }
        }
        report.images += usize::from(sheet.portrait.is_some()) + sheet.gallery.len();
    }

    let json = serde_json::to_vec(&data.validated()?)?;
    let fingerprint = sha256_hex(&json);
    let mut checksums = Checksums::default();
    checksums.files.insert(DATA_JSON.to_owned(), fingerprint.clone());
    write_entry(&mut zip, DATA_JSON, &json, true)?;
    write_entry(&mut zip, CHECKSUMS, &checksums_xml(&checksums)?, true)?;

    let writer = zip.finish().map_err(write_error)?;
    writer.into_inner().map_err(write_error)?.sync_all().map_err(write_error)?;
    Ok(fingerprint)
}

// ----------------------------------------------------------------------------
// Lecture d'un paquet
// ----------------------------------------------------------------------------

type PackageArchive = zip::ZipArchive<BufReader<File>>;

fn open_package_archive(path: &Path) -> AppResult<PackageArchive> {
    let file = File::open(path).map_err(unreadable)?;
    if file.metadata().map_err(unreadable)?.len() > MAX_ARCHIVE_BYTES {
        return Err(unsafe_archive("ZIP_TOO_LARGE : paquet"));
    }
    zip::ZipArchive::new(BufReader::new(file)).map_err(|e| not_package(format!("ZIP_INVALID : {e}")))
}

/// Le fichier est-il un paquet de données (sinon : un paquet de modèles) ?
pub fn is_data_package(path: &Path) -> AppResult<bool> {
    let mut archive = open_package_archive(path)?;
    let (_, version) = parse_package_manifest(&read_entry(&mut archive, MANIFEST)?)?;
    Ok(version == DATA_PACKAGE_FORMAT_VERSION)
}

/// Lit une entrée entière, jamais plus que `max`.
fn read_limited(archive: &mut PackageArchive, name: &str, max: u64) -> AppResult<Vec<u8>> {
    let entry = archive.by_name(name).map_err(|e| package_damaged(format!("{name} manquant : {e}")))?;
    let mut bytes = Vec::new();
    entry.take(max + 1).read_to_end(&mut bytes).map_err(|e| package_damaged(format!("{name} illisible : {e}")))?;
    if bytes.len() as u64 > max {
        return Err(unsafe_archive(format!("ZIP_TOO_LARGE : {name}")));
    }
    Ok(bytes)
}

/// Image de l'archive : contenu conforme à son nom (empreinte et type).
fn read_image(archive: &mut PackageArchive, name: &str) -> AppResult<Vec<u8>> {
    let (hash, extension) = parse_asset_name(name).ok_or_else(|| package_damaged("Nom d'image invalide"))?;
    let bytes = read_limited(archive, name, MAX_IMAGE_BYTES as u64)?;
    if sha256_hex(&bytes) != hash || image_extension(&bytes) != Some(extension) {
        return Err(package_damaged(format!("CHECKSUM_MISMATCH : {name}")));
    }
    Ok(bytes)
}

/// Ouvre et contrôle entièrement un paquet de données. Rien n'est importé.
pub fn read_data_package(path: &Path) -> AppResult<DataPackage> {
    let mut archive = open_package_archive(path)?;
    if archive.len() > MAX_ENTRIES {
        return Err(unsafe_archive("ZIP_TOO_LARGE : entrées"));
    }

    let mut names = BTreeSet::new();
    let mut total: u64 = 0;
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(|e| package_damaged(format!("ZIP_INVALID : {e}")))?;
        let name = entry.name().map_err(|e| unsafe_archive(format!("FILE_UNEXPECTED : {e}")))?.into_owned();
        let expected = matches!(name.as_str(), MANIFEST | CHECKSUMS | DATA_JSON) || is_image_name(&name);
        if entry.is_dir() || entry.is_symlink() || !expected || !names.insert(name.clone()) {
            return Err(unsafe_archive(format!("FILE_UNEXPECTED : {name}")));
        }
        total = total.saturating_add(entry.size());
    }
    if total > MAX_TOTAL_UNCOMPRESSED {
        return Err(unsafe_archive("ZIP_TOO_LARGE : contenu"));
    }

    let (info, version) = parse_package_manifest(&read_entry(&mut archive, MANIFEST)?)?;
    if version != DATA_PACKAGE_FORMAT_VERSION {
        return Err(package_damaged(format!("Version de format inattendue : {version}")));
    }
    validate_info(&info)?;

    let json = read_limited(&mut archive, DATA_JSON, MAX_DATA_JSON_BYTES)?;
    let fingerprint = sha256_hex(&json);
    let checksums = parse_checksums(&read_entry(&mut archive, CHECKSUMS)?)?;
    if checksums.files.len() != 1 || checksums.files.get(DATA_JSON) != Some(&fingerprint) {
        return Err(package_damaged("CHECKSUM_MISMATCH : data.json"));
    }

    let data: PackageData =
        serde_json::from_slice(&json).map_err(|e| package_damaged(format!("data.json illisible : {e}")))?;
    let data = data.validated()?;

    // Exactement les images citées par les fiches.
    let files = data.image_files();
    if names.iter().map(String::as_str).filter(|name| is_image_name(name)).ne(files.iter().copied()) {
        return Err(package_damaged("Images manquantes ou inattendues"));
    }
    for name in files {
        read_image(&mut archive, name)?;
    }

    Ok(DataPackage { info, data, fingerprint })
}

// ----------------------------------------------------------------------------
// Import
// ----------------------------------------------------------------------------

/// Enregistre un réglage d'un module (la ligne est créée au besoin).
async fn save_setting(conn: &mut SqliteConnection, kind: &str, column: &str, value: &str) -> AppResult<()> {
    let now = now_utc();
    sqlx::query(&format!(
        "INSERT INTO {kind}_settings (id, updated_at) VALUES ('default', ?) ON CONFLICT (id) DO NOTHING"
    ))
    .bind(&now)
    .execute(&mut *conn)
    .await?;
    sqlx::query(&format!("UPDATE {kind}_settings SET {column} = ?, updated_at = ? WHERE id = 'default'"))
        .bind(value)
        .bind(&now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Types ajoutés par l'auteur : celui du projet qui porte le même nom est
/// réutilisé, sinon il est créé. Retourne (sorte, ancien) → nouvel identifiant.
async fn import_types(
    conn: &mut SqliteConnection,
    types: &[DataType],
    mut existing: HashMap<&'static str, Vec<CustomType>>,
) -> AppResult<HashMap<(String, String), String>> {
    let mut ids = HashMap::new();

    for kind in SHEET_KINDS {
        let current = existing.entry(kind).or_default();
        let before = current.len();

        for item in types.iter().filter(|t| t.kind == kind) {
            let id = match current.iter().find(|t| t.name.to_lowercase() == item.name.to_lowercase()) {
                Some(found) => found.id.clone(),
                None => {
                    let id = format!("custom-{}", new_id());
                    current.push(CustomType {
                        id: id.clone(),
                        name: item.name.clone(),
                        category: item.category.clone(),
                    });
                    id
                }
            };
            ids.insert((kind.to_owned(), item.id.clone()), id);
        }

        if current.len() > before {
            if current.len() > MAX_CUSTOM_TYPES {
                return Err(AppError::validation("Trop de types personnalisés.")
                    .with_key("world.tooManyTypes")
                    .with_param("max", MAX_CUSTOM_TYPES));
            }
            save_setting(&mut *conn, kind, "custom_types", &serde_json::to_string(current)?).await?;
        }
    }
    Ok(ids)
}

async fn insert_frame(conn: &mut SqliteConnection, key: &str, frame: Option<Frame>) -> AppResult<()> {
    let Some(frame) = frame else { return Ok(()) };
    sqlx::query("INSERT INTO image_frames (key, x, y, zoom, updated_at) VALUES (?, ?, ?, ?, ?)")
        .bind(key)
        .bind(frame.x)
        .bind(frame.y)
        .bind(frame.zoom)
        .bind(now_utc())
        .execute(conn)
        .await?;
    Ok(())
}

fn mime_of(bytes: &[u8]) -> AppResult<&'static str> {
    character_service::sniff_image(bytes).ok_or_else(|| package_damaged("Image illisible"))
}

/// Images d'une fiche, lues une à une dans l'archive.
async fn insert_images(
    conn: &mut SqliteConnection,
    archive: &mut PackageArchive,
    sheet: &DataSheet,
    id: &str,
    now: &str,
) -> AppResult<()> {
    let kind = sheet.kind.as_str();

    if let Some(image) = &sheet.portrait {
        let bytes = read_image(archive, &image.file)?;
        sqlx::query(&format!("INSERT INTO {kind}_portraits ({kind}_id, mime, data, updated_at) VALUES (?, ?, ?, ?)"))
            .bind(id)
            .bind(mime_of(&bytes)?)
            .bind(&bytes)
            .bind(now)
            .execute(&mut *conn)
            .await?;
        insert_frame(&mut *conn, &format!("{kind}:{id}"), image.frame).await?;
    }

    for (position, image) in sheet.gallery.iter().enumerate() {
        let bytes = read_image(archive, &image.file)?;
        let image_id = new_id();
        sqlx::query(&format!(
            "INSERT INTO {kind}_images (id, {kind}_id, mime, data, position, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        ))
        .bind(&image_id)
        .bind(id)
        .bind(mime_of(&bytes)?)
        .bind(&bytes)
        .bind(position as i64)
        .bind(now)
        .execute(&mut *conn)
        .await?;
        if kind != "character" && image.caption.is_some() {
            sqlx::query(&format!("UPDATE {kind}_images SET caption = ? WHERE id = ?"))
                .bind(&image.caption)
                .bind(&image_id)
                .execute(&mut *conn)
                .await?;
        }
        insert_frame(&mut *conn, &format!("image:{image_id}"), image.frame).await?;
    }
    Ok(())
}

/// Nouveaux identifiants des fiches importées.
struct NewIds(HashMap<SheetRef, String>);

impl NewIds {
    fn get(&self, kind: &str, id: &str) -> Option<&str> {
        self.0.get(&SheetRef::new(kind, id)).map(String::as_str)
    }
}

async fn insert_sheet(
    conn: &mut SqliteConnection,
    sheet: &DataSheet,
    ids: &NewIds,
    id: &str,
    entry_type: &str,
    now: &str,
) -> AppResult<()> {
    let mut fields = sheet.fields.clone();
    for (key, target) in sheet.field_refs() {
        if let Some(new) = ids.get(&target.kind, &target.id) {
            fields.insert(key.to_owned(), new.to_owned());
        }
    }
    let fields = serde_json::to_string(&fields)?;

    if sheet.kind == "character" {
        sqlx::query(
            "INSERT INTO characters (id, first_name, last_name, role, status, fields, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(&sheet.first_name)
        .bind(&sheet.last_name)
        .bind(&sheet.role)
        .bind(&sheet.status)
        .bind(&fields)
        .bind(now)
        .bind(now)
        .execute(conn)
        .await?;
        return Ok(());
    }

    let table = sheet_table(&sheet.kind)?;
    sqlx::query(&format!(
        "INSERT INTO {table} (id, name, type, status, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ))
    .bind(id)
    .bind(&sheet.name)
    .bind(entry_type)
    .bind(&sheet.status)
    .bind(&fields)
    .bind(now)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    if let Some(nature) = &sheet.nature {
        sqlx::query("UPDATE species SET nature = ? WHERE id = ?").bind(nature).bind(id).execute(conn).await?;
    }
    Ok(())
}

fn sheet_table(kind: &str) -> AppResult<&'static str> {
    table_of(kind).ok_or_else(|| package_damaged("Sorte de fiche inconnue"))
}

/// Liens entre fiches importées (toutes existent déjà).
async fn insert_links(conn: &mut SqliteConnection, data: &PackageData, ids: &NewIds, now: &str) -> AppResult<()> {
    for sheet in &data.sheets {
        let id = ids.get(&sheet.kind, &sheet.id);
        if let Some(parent) = sheet.parent_id.as_ref().and_then(|p| ids.get(&sheet.kind, p)) {
            sqlx::query(&format!("UPDATE {} SET parent_id = ? WHERE id = ?", sheet_table(&sheet.kind)?))
                .bind(parent)
                .bind(id)
                .execute(&mut *conn)
                .await?;
        }
        if let Some(character) = sheet.character_id.as_ref().and_then(|c| ids.get("character", c)) {
            sqlx::query("UPDATE species SET character_id = ? WHERE id = ?")
                .bind(character)
                .bind(id)
                .execute(&mut *conn)
                .await?;
        }
    }

    for item in &data.relations {
        sqlx::query(
            "INSERT INTO character_relations (id, source_id, target_id, type, label, description, directed, \
                                              intensity, sentiment, family_link, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(new_id())
        .bind(ids.get("character", &item.source_id))
        .bind(ids.get("character", &item.target_id))
        .bind(&item.link_type)
        .bind(&item.label)
        .bind(&item.description)
        .bind(item.directed)
        .bind(item.intensity)
        .bind(&item.sentiment)
        .bind(&item.family_link)
        .bind(now)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }

    for item in &data.places {
        sqlx::query(
            "INSERT INTO character_locations (id, character_id, location_id, type, label, description, \
                                              created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(new_id())
        .bind(ids.get("character", &item.character_id))
        .bind(ids.get("location", &item.location_id))
        .bind(&item.link_type)
        .bind(&item.label)
        .bind(&item.description)
        .bind(now)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }

    for item in &data.links {
        sqlx::query(
            "INSERT INTO world_links (id, source_kind, source_id, target_kind, target_id, type, label, description, \
                                      created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(new_id())
        .bind(&item.source_kind)
        .bind(ids.get(&item.source_kind, &item.source_id))
        .bind(&item.target_kind)
        .bind(ids.get(&item.target_kind, &item.target_id))
        .bind(&item.link_type)
        .bind(&item.label)
        .bind(&item.description)
        .bind(now)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Ajoute au projet les fiches choisies d'un paquet. `fingerprint` : celle
/// du paquet montré à l'auteur ; un fichier remplacé entre-temps est refusé.
pub async fn import_data_package(
    pool: &SqlitePool,
    path: &Path,
    fingerprint: &str,
    chosen: &[SheetRef],
) -> AppResult<DataImportReport> {
    let source = path.to_owned();
    let package =
        tokio::task::spawn_blocking(move || read_data_package(&source)).await.map_err(AppError::internal)??;
    if package.fingerprint != fingerprint {
        return Err(package_damaged("Le fichier a changé depuis son ouverture"));
    }

    let chosen: BTreeSet<SheetRef> = chosen.iter().cloned().collect();
    let (data, links_left_out) = package.data.restricted(&chosen);
    if data.sheets.is_empty() {
        return Err(package_empty());
    }

    // Réglages du projet, lus avant d'écrire.
    let imports_types = |kind: &str| data.types.iter().any(|t| t.kind == kind);
    let location_settings = location_service::get_settings(pool).await?;
    if imports_types("location") {
        stored_json::ensure_readable(&location_settings.damaged, "customTypes")?;
    }
    let location_types = location_settings.custom_types;
    let mut existing_types = HashMap::from([("location", location_types)]);
    let mut to_enable = Vec::new();
    for module in SHEET_KINDS.into_iter().filter_map(Module::from_kind) {
        let settings = world_service::get_settings(pool, module).await?;
        if !settings.enabled && data.sheets.iter().any(|s| s.kind == module.kind()) {
            to_enable.push((module, settings.categories.is_empty()));
        }
        if imports_types(module.kind()) {
            stored_json::ensure_readable(&settings.damaged, "customTypes")?;
        }
        existing_types.insert(module.kind(), settings.custom_types);
    }
    let has_powers = data
        .sheets
        .iter()
        .any(|s| s.kind == "character" && character_service::POWER_FIELDS.iter().any(|f| s.fields.contains_key(f.key)));
    let powers_enabled =
        data.powers_enabled && has_powers && !character_service::get_settings(pool).await?.powers_enabled;

    let mut archive = open_package_archive(path)?;
    let ids = NewIds(data.sheets.iter().map(|s| (s.sheet_ref(), new_id())).collect());
    let mut created = Vec::with_capacity(data.sheets.len());
    let now = now_utc();

    let mut tx = pool.begin().await?;

    let types = import_types(&mut tx, &data.types, existing_types).await?;
    for sheet in &data.sheets {
        let id = &ids.0[&sheet.sheet_ref()];
        let entry_type = types.get(&(sheet.kind.clone(), sheet.entry_type.clone())).unwrap_or(&sheet.entry_type);
        insert_sheet(&mut tx, sheet, &ids, id, entry_type, &now).await?;
        insert_images(&mut tx, &mut archive, sheet, id, &now).await?;
        created.push(SheetChoice { kind: sheet.kind.clone(), id: id.clone(), name: sheet.display_name() });
    }
    insert_links(&mut tx, &data, &ids, &now).await?;

    // Module désactivé : activé, sinon les fiches ajoutées seraient cachées.
    for (module, no_category) in &to_enable {
        if *no_category {
            let all = serde_json::to_string(&module.catalog().categories)?;
            save_setting(&mut tx, module.kind(), "categories", &all).await?;
        }
        save_setting(&mut tx, module.kind(), "enabled", "1").await?;
    }
    if powers_enabled {
        save_setting(&mut tx, "character", "powers_enabled", "1").await?;
    }

    tx.commit().await?;

    Ok(DataImportReport {
        sheets: created,
        links_left_out,
        modules_enabled: to_enable.iter().map(|(module, _)| module.kind().to_owned()).collect(),
        powers_enabled,
    })
}

#[cfg(test)]
#[path = "data_package_tests.rs"]
mod data_package_tests;
