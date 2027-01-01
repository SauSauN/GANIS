//! Format `.ganixpkg` : paquet de modèles et de réglages réutilisables d'un
//! projet, à partager ou à appliquer à un autre projet.
//!
//! Un paquet de modèles ne contient **aucun contenu** de projet (ni
//! personnage, ni lieu, ni texte, ni image) : seulement la façon de
//! travailler du projet (découpage, modèles de fiches, listes, mots du
//! glossaire, réglages). Les paquets de **données** (fiches choisies par
//! l'auteur) ont la même extension et la version de format 2 : voir
//! `data_package.rs`.
//!
//! ```text
//! mon-paquet.ganixpkg
//! ├── manifest.xml   nom, description, auteur, versions
//! ├── checksums.xml  empreinte SHA-256 de package.xml
//! └── package.xml    les éléments choisis
//! ```
//!
//! ```xml
//! <package formatVersion="1">
//!   <structure template="novel" autoNumbering="true">
//!     <level one="Chapitre" other="Chapitres" numbering="continuous" start="1" digits="1"/>
//!   </structure>
//!   <sheet module="character" detailLevel="advanced" powersEnabled="true">
//!     <display showStory="true" showPlot="true" panelTree="false"/>
//!     <list key="role"><value>Héros</value></list>
//!   </sheet>
//!   <sheet module="location">
//!     <type category="nature">Forêt sacrée</type>
//!   </sheet>
//!   <glossary>
//!     <term name="Ki" category="Magie"><definition>Énergie vitale.</definition></term>
//!   </glossary>
//!   <coherence><disabledRule id="time.order"/></coherence>
//!   <manga panelWordsMax="40" pageWordsMax="220"/>
//! </package>
//! ```
//!
//! Le fichier n'est pas chiffré (il est fait pour être partagé). À la
//! lecture : archive limitée à ces trois fichiers, tailles bornées,
//! empreinte vérifiée, XML sans DTD ni entité, chaque valeur contrôlée.
//! L'interface applique ensuite les éléments choisis par les commandes
//! habituelles du projet, qui revalident tout.

use super::*;

/// Version de la structure d'un paquet.
pub const PACKAGE_FORMAT_VERSION: u32 = 1;
/// Extension des paquets.
pub const PACKAGE_EXTENSION: &str = "ganixpkg";

const PACKAGE_FORMAT: &str = "ganixpkg";
const PACKAGE_DATA: &str = "package.xml";

/// Taille maximale d'un paquet et de chacun de ses fichiers.
const MAX_PACKAGE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_PACKAGE_ENTRY_BYTES: u64 = 16 * 1024 * 1024;

/// Limites du contenu.
const MAX_NAME: usize = 120;
const MAX_DESCRIPTION: usize = 2_000;
const MAX_SHORT: usize = 200;
const MAX_DEFINITION: usize = 20_000;
const MAX_LEVELS: usize = 5;
const MAX_LIST_VALUES: usize = 200;
const MAX_TYPES: usize = 200;
const MAX_CATEGORIES: usize = 50;
const MAX_TERMS: usize = 10_000;
const MAX_RULES: usize = 200;
const MAX_WORDS: i64 = 100_000;

const SHEET_MODULES: &[&str] = &["character", "location", "item", "species", "faction", "people", "magic"];
const TEMPLATES: &[&str] = &["novel", "manga", "webtoon", "film", "series", "game", "rpg", "generic"];
const NUMBERINGS: &[&str] = &["continuous", "perParent", "none"];
const DETAIL_LEVELS: &[&str] = &["basic", "intermediate", "advanced"];

// ----------------------------------------------------------------------------
// Modèle (échangé avec l'interface en JSON)
// ----------------------------------------------------------------------------

/// Identité du paquet (`manifest.xml`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub author: Option<String>,
    pub created_at: String,
    pub created_with: String,
    /// Type du projet d'origine (roman, manga…), pour information.
    pub source_project_type: Option<String>,
}

/// Éléments du paquet (`package.xml`). Chaque partie est facultative.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageContent {
    pub structure: Option<PackageStructure>,
    #[serde(default)]
    pub sheets: Vec<PackageSheet>,
    #[serde(default)]
    pub glossary: Vec<PackageTerm>,
    pub coherence: Option<PackageCoherence>,
    pub manga: Option<PackageManga>,
}

/// Découpage du récit : modèle, ou niveaux personnalisés.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageStructure {
    pub template: String,
    /// Niveaux personnalisés (`None` : ceux du modèle).
    pub levels: Option<Vec<PackageLevel>>,
    pub auto_numbering: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageLevel {
    pub one: String,
    pub other: String,
    pub numbering: String,
    pub start: i64,
    pub digits: i64,
    pub color: Option<String>,
}

/// Modèle de fiche d'un module (personnages, lieux, objets…).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageSheet {
    pub module: String,
    pub detail_level: Option<String>,
    /// Module du monde activé (modules facultatifs seulement).
    pub enabled: Option<bool>,
    /// Carte « Pouvoirs » des personnages.
    pub powers_enabled: Option<bool>,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub custom_types: Vec<PackageType>,
    #[serde(default)]
    pub lists: Vec<PackageList>,
    pub display: Option<PackageDisplay>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageType {
    pub name: String,
    pub category: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageList {
    pub key: String,
    pub values: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageDisplay {
    pub show_story: bool,
    pub show_plot: bool,
    pub panel_tree: bool,
}

/// Mot du glossaire (sans ses liens vers les fiches du projet d'origine).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageTerm {
    pub term: String,
    pub definition: String,
    pub category: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageCoherence {
    pub disabled_rules: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageManga {
    pub panel_words_max: Option<i64>,
    pub page_words_max: Option<i64>,
}

/// Paquet lu ou écrit.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageFile {
    pub info: PackageInfo,
    pub content: PackageContent,
}

/// Ce que l'interface demande d'écrire (l'identité technique est ajoutée ici).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageDraft {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub author: Option<String>,
    pub source_project_type: Option<String>,
    pub content: PackageContent,
}

impl PackageDraft {
    /// Paquet complet, avec un identifiant et la date du jour.
    pub fn into_file(self) -> PackageFile {
        PackageFile {
            info: PackageInfo {
                id: new_id(),
                name: self.name,
                description: self.description,
                author: self.author.filter(|a| !a.trim().is_empty()),
                created_at: now_utc(),
                created_with: app_version().to_owned(),
                source_project_type: self.source_project_type,
            },
            content: self.content,
        }
    }
}

impl PackageContent {
    /// Le paquet ne contient rien.
    pub fn is_empty(&self) -> bool {
        self.structure.is_none()
            && self.sheets.is_empty()
            && self.glossary.is_empty()
            && self.coherence.as_ref().is_none_or(|c| c.disabled_rules.is_empty())
            && self.manga.is_none()
    }
}

// ----------------------------------------------------------------------------
// Erreurs
// ----------------------------------------------------------------------------

pub(super) fn not_package(detail: impl std::fmt::Display) -> AppError {
    ganix_error("ganixpkg.notPackage", "Ce fichier n'est pas un paquet GANIS.", detail)
}

pub(super) fn package_damaged(detail: impl std::fmt::Display) -> AppError {
    ganix_error("ganixpkg.damaged", "Ce paquet est endommagé ou contient des valeurs non valides.", detail)
}

pub(super) fn package_too_new(detail: impl std::fmt::Display) -> AppError {
    ganix_error(
        "ganixpkg.tooNew",
        "Ce paquet a été créé avec une version plus récente de GANIS : mettez l'application à jour.",
        detail,
    )
}

pub(super) fn package_empty() -> AppError {
    AppError::validation("Choisissez au moins un élément à mettre dans le paquet.").with_key("ganixpkg.empty")
}

// ----------------------------------------------------------------------------
// Contrôle du contenu (à l'écriture comme à la lecture)
// ----------------------------------------------------------------------------

/// Texte sur une ligne (attribut) : sans caractère de contrôle.
pub(super) fn check_line(value: &str, max: usize, what: &str) -> AppResult<()> {
    if value.chars().count() > max || value.chars().any(char::is_control) {
        return Err(package_damaged(format!("{what} invalide")));
    }
    Ok(())
}

/// Texte sur plusieurs lignes (définition, description).
pub(super) fn check_text(value: &str, max: usize, what: &str) -> AppResult<()> {
    if value.chars().count() > max || !xml_safe(value) {
        return Err(package_damaged(format!("{what} invalide")));
    }
    Ok(())
}

fn check_choice(value: &str, allowed: &[&str], what: &str) -> AppResult<()> {
    if !allowed.contains(&value) {
        return Err(package_damaged(format!("{what} inconnu : {value}")));
    }
    Ok(())
}

/// Identifiant technique (clé de liste, règle) : lettres, chiffres, `._-`.
fn check_key(value: &str, what: &str) -> AppResult<()> {
    let ok = !value.is_empty()
        && value.len() <= 100
        && value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
    if !ok {
        return Err(package_damaged(format!("{what} invalide")));
    }
    Ok(())
}

/// Vérifie l'identité et tout le contenu d'un paquet.
pub fn validate_package(package: &PackageFile) -> AppResult<()> {
    validate_info(&package.info)?;
    validate_content(&package.content)
}

pub(super) fn validate_info(info: &PackageInfo) -> AppResult<()> {
    if info.name.trim().is_empty() {
        return Err(AppError::validation("Donnez un nom au paquet.").with_key("ganixpkg.nameRequired"));
    }
    check_line(&info.name, MAX_NAME, "Nom")?;
    check_text(&info.description, MAX_DESCRIPTION, "Description")?;
    if let Some(author) = &info.author {
        check_line(author, MAX_NAME, "Auteur")?;
    }
    if let Some(kind) = &info.source_project_type {
        check_key(kind, "Type de projet")?;
    }
    check_line(&info.created_with, 40, "Version")?;
    check_line(&info.created_at, 40, "Date")?;
    check_line(&info.id, 100, "Identifiant")
}

fn validate_content(content: &PackageContent) -> AppResult<()> {
    if let Some(structure) = &content.structure {
        check_choice(&structure.template, TEMPLATES, "Modèle de découpage")?;
        if let Some(levels) = &structure.levels {
            if levels.is_empty() || levels.len() > MAX_LEVELS {
                return Err(package_damaged("Nombre de niveaux invalide"));
            }
            for level in levels {
                if level.one.trim().is_empty() {
                    return Err(package_damaged("Niveau sans nom"));
                }
                check_line(&level.one, 60, "Nom de niveau")?;
                check_line(&level.other, 60, "Nom de niveau")?;
                check_choice(&level.numbering, NUMBERINGS, "Numérotation")?;
                if !(0..=100_000).contains(&level.start) || !(1..=6).contains(&level.digits) {
                    return Err(package_damaged("Numérotation invalide"));
                }
                if let Some(color) = &level.color {
                    check_line(color, 20, "Couleur")?;
                }
            }
        }
    }

    let mut modules = BTreeSet::new();
    for sheet in &content.sheets {
        check_choice(&sheet.module, SHEET_MODULES, "Module")?;
        if !modules.insert(sheet.module.as_str()) {
            return Err(package_damaged(format!("Module en double : {}", sheet.module)));
        }
        if let Some(level) = &sheet.detail_level {
            check_choice(level, DETAIL_LEVELS, "Niveau de détail")?;
        }
        if sheet.categories.len() > MAX_CATEGORIES {
            return Err(package_damaged("Trop de catégories"));
        }
        for category in &sheet.categories {
            check_key(category, "Catégorie")?;
        }
        if sheet.custom_types.len() > MAX_TYPES {
            return Err(package_damaged("Trop de types"));
        }
        for custom in &sheet.custom_types {
            if custom.name.trim().is_empty() {
                return Err(package_damaged("Type sans nom"));
            }
            check_line(&custom.name, MAX_SHORT, "Type")?;
            check_key(&custom.category, "Catégorie de type")?;
        }
        let mut keys = BTreeSet::new();
        for list in &sheet.lists {
            check_key(&list.key, "Liste")?;
            if !keys.insert(list.key.as_str()) || list.values.len() > MAX_LIST_VALUES {
                return Err(package_damaged(format!("Liste invalide : {}", list.key)));
            }
            for value in &list.values {
                check_line(value, MAX_SHORT, "Valeur de liste")?;
            }
        }
    }

    if content.glossary.len() > MAX_TERMS {
        return Err(package_damaged("Trop de mots dans le glossaire"));
    }
    for term in &content.glossary {
        if term.term.trim().is_empty() {
            return Err(package_damaged("Mot vide"));
        }
        check_line(&term.term, MAX_SHORT, "Mot")?;
        check_line(&term.category, MAX_SHORT, "Catégorie de mot")?;
        check_text(&term.definition, MAX_DEFINITION, "Définition")?;
    }

    if let Some(coherence) = &content.coherence {
        if coherence.disabled_rules.len() > MAX_RULES {
            return Err(package_damaged("Trop de règles"));
        }
        for rule in &coherence.disabled_rules {
            check_key(rule, "Règle")?;
        }
    }

    if let Some(manga) = &content.manga {
        for value in [manga.panel_words_max, manga.page_words_max].into_iter().flatten() {
            if !(1..=MAX_WORDS).contains(&value) {
                return Err(package_damaged("Limite de mots invalide"));
            }
        }
    }

    Ok(())
}

/// Texte venant de l'interface : fins de ligne unifiées, caractères
/// interdits en XML retirés (les attributs deviennent une seule ligne).
fn clean_text(value: &str) -> String {
    value
        .replace("\r\n", "\n")
        .replace('\r', "\n")
        .chars()
        .filter(|&c| matches!(c, '\t' | '\n') || (c >= '\u{20}' && c != '\u{FFFE}' && c != '\u{FFFF}'))
        .collect()
}

fn clean_line(value: &str) -> String {
    clean_text(value).replace(['\n', '\t'], " ").trim().to_owned()
}

impl PackageInfo {
    pub(super) fn cleaned(mut self) -> Self {
        self.name = clean_line(&self.name);
        self.description = clean_text(&self.description).trim().to_owned();
        self.author = self.author.as_deref().map(clean_line).filter(|a| !a.is_empty());
        self
    }
}

impl PackageFile {
    /// Nettoie les textes (fins de ligne, caractères invisibles).
    pub fn cleaned(mut self) -> Self {
        self.info = self.info.cleaned();

        let content = &mut self.content;
        if let Some(structure) = &mut content.structure {
            for level in structure.levels.iter_mut().flatten() {
                level.one = clean_line(&level.one);
                level.other = clean_line(&level.other);
            }
        }
        for sheet in &mut content.sheets {
            for custom in &mut sheet.custom_types {
                custom.name = clean_line(&custom.name);
            }
            for list in &mut sheet.lists {
                list.values = list.values.iter().map(|v| clean_line(v)).filter(|v| !v.is_empty()).collect();
            }
        }
        for term in &mut content.glossary {
            term.term = clean_line(&term.term);
            term.category = clean_line(&term.category);
            term.definition = clean_text(&term.definition).trim().to_owned();
        }
        self
    }
}

// ----------------------------------------------------------------------------
// Écriture
// ----------------------------------------------------------------------------

fn io_other(e: AppError) -> std::io::Error {
    std::io::Error::other(e.to_string())
}

fn bool_text(value: bool) -> &'static str {
    if value {
        "true"
    } else {
        "false"
    }
}

pub(super) fn package_manifest_xml(info: &PackageInfo, format_version: u32) -> AppResult<Vec<u8>> {
    let mut writer = Writer::new_with_indent(Vec::new(), b' ', 2);
    write_decl(&mut writer)?;

    let format_version = format_version.to_string();
    writer
        .create_element("manifest")
        .with_attributes([
            ("format", PACKAGE_FORMAT),
            ("formatVersion", format_version.as_str()),
            ("minAppVersion", MIN_APP_VERSION),
            ("createdWith", info.created_with.as_str()),
        ])
        .write_inner_content(|w| {
            let mut attributes =
                vec![("id", info.id.as_str()), ("name", info.name.as_str()), ("createdAt", info.created_at.as_str())];
            if let Some(kind) = &info.source_project_type {
                attributes.push(("sourceProjectType", kind.as_str()));
            }
            if let Some(author) = &info.author {
                attributes.push(("author", author.as_str()));
            }
            write_empty_element(w, "package", &attributes).map_err(io_other)?;
            write_text_element(w, "description", &[], &info.description).map_err(io_other)?;
            Ok(())
        })
        .map_err(xml_error)?;

    Ok(writer.into_inner())
}

fn package_data_xml(content: &PackageContent) -> AppResult<Vec<u8>> {
    let mut writer = Writer::new_with_indent(Vec::new(), b' ', 2);
    write_decl(&mut writer)?;

    let format_version = PACKAGE_FORMAT_VERSION.to_string();
    writer
        .create_element("package")
        .with_attribute(("formatVersion", format_version.as_str()))
        .write_inner_content(|w| {
            if let Some(structure) = &content.structure {
                write_structure(w, structure).map_err(io_other)?;
            }
            for sheet in &content.sheets {
                write_sheet(w, sheet).map_err(io_other)?;
            }
            if !content.glossary.is_empty() {
                w.create_element("glossary").write_inner_content(|w| {
                    for term in &content.glossary {
                        w.create_element("term")
                            .with_attributes([("name", term.term.as_str()), ("category", term.category.as_str())])
                            .write_inner_content(|w| {
                                write_text_element(w, "definition", &[], &term.definition).map_err(io_other)
                            })?;
                    }
                    Ok(())
                })?;
            }
            if let Some(coherence) = &content.coherence {
                w.create_element("coherence").write_inner_content(|w| {
                    for rule in &coherence.disabled_rules {
                        write_empty_element(w, "disabledRule", &[("id", rule)]).map_err(io_other)?;
                    }
                    Ok(())
                })?;
            }
            if let Some(manga) = &content.manga {
                let panel = manga.panel_words_max.map(|v| v.to_string());
                let page = manga.page_words_max.map(|v| v.to_string());
                let mut attributes = Vec::new();
                if let Some(panel) = &panel {
                    attributes.push(("panelWordsMax", panel.as_str()));
                }
                if let Some(page) = &page {
                    attributes.push(("pageWordsMax", page.as_str()));
                }
                write_empty_element(w, "manga", &attributes).map_err(io_other)?;
            }
            Ok(())
        })
        .map_err(xml_error)?;

    Ok(writer.into_inner())
}

fn write_structure<W: Write>(w: &mut XmlWriter<W>, structure: &PackageStructure) -> AppResult<()> {
    w.create_element("structure")
        .with_attributes([
            ("template", structure.template.as_str()),
            ("autoNumbering", bool_text(structure.auto_numbering)),
        ])
        .write_inner_content(|w| {
            for level in structure.levels.iter().flatten() {
                let start = level.start.to_string();
                let digits = level.digits.to_string();
                let mut attributes = vec![
                    ("one", level.one.as_str()),
                    ("other", level.other.as_str()),
                    ("numbering", level.numbering.as_str()),
                    ("start", start.as_str()),
                    ("digits", digits.as_str()),
                ];
                if let Some(color) = &level.color {
                    attributes.push(("color", color.as_str()));
                }
                write_empty_element(w, "level", &attributes).map_err(io_other)?;
            }
            Ok(())
        })
        .map_err(xml_error)?;
    Ok(())
}

fn write_sheet<W: Write>(w: &mut XmlWriter<W>, sheet: &PackageSheet) -> AppResult<()> {
    let mut attributes = vec![("module", sheet.module.as_str())];
    if let Some(level) = &sheet.detail_level {
        attributes.push(("detailLevel", level.as_str()));
    }
    if let Some(enabled) = sheet.enabled {
        attributes.push(("enabled", bool_text(enabled)));
    }
    if let Some(powers) = sheet.powers_enabled {
        attributes.push(("powersEnabled", bool_text(powers)));
    }

    w.create_element("sheet")
        .with_attributes(attributes)
        .write_inner_content(|w| {
            if let Some(display) = &sheet.display {
                write_empty_element(
                    w,
                    "display",
                    &[
                        ("showStory", bool_text(display.show_story)),
                        ("showPlot", bool_text(display.show_plot)),
                        ("panelTree", bool_text(display.panel_tree)),
                    ],
                )
                .map_err(io_other)?;
            }
            for category in &sheet.categories {
                write_text_element(w, "category", &[], category).map_err(io_other)?;
            }
            for custom in &sheet.custom_types {
                write_text_element(w, "type", &[("category", custom.category.as_str())], &custom.name)
                    .map_err(io_other)?;
            }
            for list in &sheet.lists {
                w.create_element("list").with_attribute(("key", list.key.as_str())).write_inner_content(|w| {
                    for value in &list.values {
                        write_text_element(w, "value", &[], value).map_err(io_other)?;
                    }
                    Ok(())
                })?;
            }
            Ok(())
        })
        .map_err(xml_error)?;
    Ok(())
}

/// Écrit le paquet dans `target` : nom temporaire, relecture complète, puis
/// renommage (un échec ne laisse jamais un faux paquet).
pub fn write_package(package: &PackageFile, target: &Path) -> AppResult<()> {
    if package.content.is_empty() {
        return Err(package_empty());
    }
    validate_package(package)?;

    let data = package_data_xml(&package.content)?;
    let mut checksums = Checksums::default();
    checksums.files.insert(PACKAGE_DATA.to_owned(), sha256_hex(&data));

    let part = part_path(target);
    let written = (|| -> AppResult<()> {
        let file = File::create(&part).map_err(|e| io_error("Création du fichier", e))?;
        let mut zip = zip::ZipWriter::new(BufWriter::new(file));
        let deflated = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        let zip_err = |e: zip::result::ZipError| io_error("Écriture du paquet", e);
        let write_err = |e: std::io::Error| io_error("Écriture du paquet", e);

        zip.start_file(MANIFEST, deflated).map_err(zip_err)?;
        zip.write_all(&package_manifest_xml(&package.info, PACKAGE_FORMAT_VERSION)?).map_err(write_err)?;
        zip.start_file(CHECKSUMS, deflated).map_err(zip_err)?;
        zip.write_all(&checksums_xml(&checksums)?).map_err(write_err)?;
        zip.start_file(PACKAGE_DATA, deflated).map_err(zip_err)?;
        zip.write_all(&data).map_err(write_err)?;

        let writer = zip.finish().map_err(zip_err)?;
        writer.into_inner().map_err(|e| io_error("Écriture", e))?.sync_all().map_err(write_err)?;

        // Relecture : mêmes contrôles qu'à l'ouverture.
        let reread = read_package(&part)?;
        if reread.content != package.content || reread.info != package.info {
            return Err(package_damaged("Relecture différente du paquet écrit"));
        }
        Ok(())
    })();

    if let Err(e) = written {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }

    std::fs::rename(&part, target).map_err(|e| io_error("Renommage du fichier", e))
}

// ----------------------------------------------------------------------------
// Lecture
// ----------------------------------------------------------------------------

/// Lit une entrée entière (taille annoncée vérifiée, jamais plus que la limite).
pub(super) fn read_entry(archive: &mut zip::ZipArchive<BufReader<File>>, name: &str) -> AppResult<Vec<u8>> {
    let entry = archive.by_name(name).map_err(|e| not_package(format!("{name} manquant : {e}")))?;
    let declared = entry.size();
    if declared > MAX_PACKAGE_ENTRY_BYTES {
        return Err(unsafe_archive(format!("ZIP_TOO_LARGE : {name}")));
    }

    let mut bytes = Vec::with_capacity(declared as usize);
    entry.take(declared + 1).read_to_end(&mut bytes).map_err(|e| package_damaged(format!("{name} illisible : {e}")))?;
    if bytes.len() as u64 != declared {
        return Err(package_damaged(format!("{name} : taille inattendue")));
    }
    Ok(bytes)
}

fn attr<'a>(node: &'a XmlNode, name: &str) -> Option<&'a str> {
    node.attributes.get(name).map(String::as_str)
}

fn required_attr<'a>(node: &'a XmlNode, name: &str) -> AppResult<&'a str> {
    attr(node, name).ok_or_else(|| package_damaged(format!("{}@{name} manquant", node.name)))
}

fn bool_attr(node: &XmlNode, name: &str) -> AppResult<Option<bool>> {
    match attr(node, name) {
        None => Ok(None),
        Some("true") => Ok(Some(true)),
        Some("false") => Ok(Some(false)),
        Some(other) => Err(package_damaged(format!("{}@{name} : {other}", node.name))),
    }
}

fn int_attr(node: &XmlNode, name: &str) -> AppResult<Option<i64>> {
    attr(node, name)
        .map(|v| v.trim().parse::<i64>().map_err(|_| package_damaged(format!("{}@{name}", node.name))))
        .transpose()
}

fn children<'a>(node: &'a XmlNode, name: &'a str) -> impl Iterator<Item = &'a XmlNode> {
    node.children.iter().filter(move |c| c.name == name)
}

/// Seuls les éléments attendus sont acceptés.
fn only_children(node: &XmlNode, allowed: &[&str]) -> AppResult<()> {
    match node.children.iter().find(|c| !allowed.contains(&c.name.as_str())) {
        Some(child) => Err(package_damaged(format!("Élément inattendu : {}", child.name))),
        None => Ok(()),
    }
}

/// Identité du paquet et version de son format (1 : modèles, 2 : données).
pub(super) fn parse_package_manifest(bytes: &[u8]) -> AppResult<(PackageInfo, u32)> {
    let root = parse_tree(bytes).map_err(|e| not_package(format!("manifest.xml : {:?}", e.detail())))?;

    if root.name != "manifest" || attr(&root, "format") != Some(PACKAGE_FORMAT) {
        return Err(not_package("Format inconnu"));
    }
    let version: u32 =
        required_attr(&root, "formatVersion")?.parse().map_err(|_| not_package("formatVersion invalide"))?;
    if version > DATA_PACKAGE_FORMAT_VERSION {
        return Err(package_too_new(format!("FORMAT_TOO_NEW : {version}")));
    }
    let min_app = required_attr(&root, "minAppVersion")?;
    if !version_le(min_app, app_version()) {
        return Err(package_too_new(format!("APP_UPDATE_REQUIRED : {min_app}")));
    }

    let package = children(&root, "package").next().ok_or_else(|| not_package("package manquant"))?;
    let description = children(&root, "description").next().map(|d| d.text.clone()).unwrap_or_default();

    let info = PackageInfo {
        id: required_attr(package, "id")?.to_owned(),
        name: required_attr(package, "name")?.to_owned(),
        description,
        author: attr(package, "author").map(str::to_owned),
        created_at: required_attr(package, "createdAt")?.to_owned(),
        created_with: attr(&root, "createdWith").unwrap_or_default().to_owned(),
        source_project_type: attr(package, "sourceProjectType").map(str::to_owned),
    };
    Ok((info, version))
}

fn parse_package_data(bytes: &[u8]) -> AppResult<PackageContent> {
    let root = parse_tree(bytes)?;
    if root.name != "package" {
        return Err(not_package("package.xml : racine inattendue"));
    }
    only_children(&root, &["structure", "sheet", "glossary", "coherence", "manga"])?;

    let mut content = PackageContent::default();

    if let Some(node) = children(&root, "structure").next() {
        only_children(node, &["level"])?;
        let levels: Vec<PackageLevel> = children(node, "level")
            .map(|level| {
                Ok(PackageLevel {
                    one: required_attr(level, "one")?.to_owned(),
                    other: attr(level, "other").unwrap_or_default().to_owned(),
                    numbering: required_attr(level, "numbering")?.to_owned(),
                    start: int_attr(level, "start")?.unwrap_or(1),
                    digits: int_attr(level, "digits")?.unwrap_or(1),
                    color: attr(level, "color").map(str::to_owned),
                })
            })
            .collect::<AppResult<_>>()?;
        content.structure = Some(PackageStructure {
            template: required_attr(node, "template")?.to_owned(),
            levels: (!levels.is_empty()).then_some(levels),
            auto_numbering: bool_attr(node, "autoNumbering")?.unwrap_or(false),
        });
    }

    for node in children(&root, "sheet") {
        only_children(node, &["display", "category", "type", "list"])?;
        let display = match children(node, "display").next() {
            Some(d) => Some(PackageDisplay {
                show_story: bool_attr(d, "showStory")?.unwrap_or(true),
                show_plot: bool_attr(d, "showPlot")?.unwrap_or(true),
                panel_tree: bool_attr(d, "panelTree")?.unwrap_or(false),
            }),
            None => None,
        };
        let lists = children(node, "list")
            .map(|list| {
                only_children(list, &["value"])?;
                Ok(PackageList {
                    key: required_attr(list, "key")?.to_owned(),
                    values: children(list, "value").map(|v| v.text.clone()).collect(),
                })
            })
            .collect::<AppResult<_>>()?;
        let custom_types = children(node, "type")
            .map(|t| Ok(PackageType { name: t.text.clone(), category: required_attr(t, "category")?.to_owned() }))
            .collect::<AppResult<_>>()?;

        content.sheets.push(PackageSheet {
            module: required_attr(node, "module")?.to_owned(),
            detail_level: attr(node, "detailLevel").map(str::to_owned),
            enabled: bool_attr(node, "enabled")?,
            powers_enabled: bool_attr(node, "powersEnabled")?,
            categories: children(node, "category").map(|c| c.text.clone()).collect(),
            custom_types,
            lists,
            display,
        });
    }

    if let Some(node) = children(&root, "glossary").next() {
        only_children(node, &["term"])?;
        for term in children(node, "term") {
            only_children(term, &["definition"])?;
            content.glossary.push(PackageTerm {
                term: required_attr(term, "name")?.to_owned(),
                category: attr(term, "category").unwrap_or_default().to_owned(),
                definition: children(term, "definition").next().map(|d| d.text.clone()).unwrap_or_default(),
            });
        }
    }

    if let Some(node) = children(&root, "coherence").next() {
        only_children(node, &["disabledRule"])?;
        content.coherence = Some(PackageCoherence {
            disabled_rules: children(node, "disabledRule")
                .map(|r| required_attr(r, "id").map(str::to_owned))
                .collect::<AppResult<_>>()?,
        });
    }

    if let Some(node) = children(&root, "manga").next() {
        content.manga = Some(PackageManga {
            panel_words_max: int_attr(node, "panelWordsMax")?,
            page_words_max: int_attr(node, "pageWordsMax")?,
        });
    }

    Ok(content)
}

/// Ouvre et contrôle un paquet. Rien n'est appliqué ici.
pub fn read_package(path: &Path) -> AppResult<PackageFile> {
    let size = std::fs::metadata(path).map_err(unreadable)?.len();
    if size > MAX_PACKAGE_BYTES {
        return Err(unsafe_archive("ZIP_TOO_LARGE : paquet"));
    }

    let file = File::open(path).map_err(unreadable)?;
    let mut archive =
        zip::ZipArchive::new(BufReader::new(file)).map_err(|e| not_package(format!("ZIP_INVALID : {e}")))?;

    // Exactement les trois fichiers attendus, rien d'autre.
    let mut names = BTreeSet::new();
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(|e| package_damaged(format!("ZIP_INVALID : {e}")))?;
        let name = entry.name().map_err(|e| unsafe_archive(format!("FILE_UNEXPECTED : {e}")))?.into_owned();
        if entry.is_dir() || entry.is_symlink() {
            return Err(unsafe_archive(format!("FILE_UNEXPECTED : {name}")));
        }
        if !matches!(name.as_str(), MANIFEST | CHECKSUMS | PACKAGE_DATA) || !names.insert(name.clone()) {
            return Err(unsafe_archive(format!("FILE_UNEXPECTED : {name}")));
        }
    }
    if names.len() != 3 {
        return Err(not_package("Fichiers manquants"));
    }

    let (info, version) = parse_package_manifest(&read_entry(&mut archive, MANIFEST)?)?;
    if version != PACKAGE_FORMAT_VERSION {
        return Err(package_damaged(format!("Version de format inattendue : {version}")));
    }

    let checksums = parse_checksums(&read_entry(&mut archive, CHECKSUMS)?)?;
    if checksums.files.len() != 1 {
        return Err(package_damaged("checksums.xml inattendu"));
    }
    let expected =
        checksums.files.get(PACKAGE_DATA).ok_or_else(|| package_damaged("Empreinte de package.xml manquante"))?;

    let data = read_entry(&mut archive, PACKAGE_DATA)?;
    if &sha256_hex(&data) != expected {
        return Err(package_damaged("CHECKSUM_MISMATCH : package.xml"));
    }

    let package = PackageFile { info, content: parse_package_data(&data)? };
    validate_package(&package)?;
    Ok(package)
}

/// Nom de fichier proposé : `<nom du paquet>.ganixpkg`.
pub fn suggested_package_file_name(name: &str) -> String {
    let base = suggested_file_name(name);
    let stem = base.strip_suffix(".ganix").unwrap_or(&base);
    format!("{stem}.{PACKAGE_EXTENSION}")
}

#[cfg(test)]
mod package_tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("ganis-pkg-{name}-{}.ganixpkg", uuid::Uuid::new_v4()))
    }

    fn sample() -> PackageFile {
        PackageDraft {
            name: "Mon univers <manga> & co".into(),
            description: "Ligne 1\r\nLigne 2 « guillemets » \"doubles\"".into(),
            author: Some("Camille Durand".into()),
            source_project_type: Some("manga".into()),
            content: PackageContent {
                structure: Some(PackageStructure {
                    template: "manga".into(),
                    levels: Some(vec![
                        PackageLevel {
                            one: "Tome".into(),
                            other: "Tomes".into(),
                            numbering: "continuous".into(),
                            start: 1,
                            digits: 1,
                            color: Some("#ff0000".into()),
                        },
                        PackageLevel {
                            one: "Chapitre".into(),
                            other: "Chapitres".into(),
                            numbering: "perParent".into(),
                            start: 0,
                            digits: 2,
                            color: None,
                        },
                    ]),
                    auto_numbering: true,
                }),
                sheets: vec![
                    PackageSheet {
                        module: "character".into(),
                        detail_level: Some("advanced".into()),
                        powers_enabled: Some(true),
                        lists: vec![PackageList {
                            key: "role".into(),
                            values: vec!["Héros".into(), "Rival <&>".into()],
                        }],
                        display: Some(PackageDisplay { show_story: true, show_plot: false, panel_tree: true }),
                        ..PackageSheet::default()
                    },
                    PackageSheet {
                        module: "item".into(),
                        enabled: Some(true),
                        categories: vec!["weapon".into(), "artifact".into()],
                        custom_types: vec![PackageType { name: "Lame lunaire".into(), category: "weapon".into() }],
                        ..PackageSheet::default()
                    },
                ],
                glossary: vec![
                    PackageTerm {
                        term: "Ki".into(),
                        definition: "Énergie\nvitale & <secrète>".into(),
                        category: "Magie".into(),
                    },
                    PackageTerm { term: "Sans-Lune".into(), definition: String::new(), category: String::new() },
                ],
                coherence: Some(PackageCoherence { disabled_rules: vec!["time.order".into()] }),
                manga: Some(PackageManga { panel_words_max: Some(40), page_words_max: None }),
            },
        }
        .into_file()
        .cleaned()
    }

    #[test]
    fn aller_retour_identique() {
        let path = temp_path("roundtrip");
        let package = sample();
        write_package(&package, &path).unwrap();

        let read = read_package(&path).unwrap();
        assert_eq!(read, package);
        assert_eq!(read.info.description, "Ligne 1\nLigne 2 « guillemets » \"doubles\"");
        assert!(!part_path(&path).exists());
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn refuse_un_paquet_vide() {
        let mut package = sample();
        package.content = PackageContent::default();
        let path = temp_path("empty");
        assert!(write_package(&package, &path).is_err());
        assert!(!path.exists());
    }

    #[test]
    fn refuse_un_module_inconnu() {
        let mut package = sample();
        package.content.sheets[0].module = "characters; DROP".into();
        let path = temp_path("module");
        assert!(write_package(&package, &path).is_err());
        assert!(!path.exists() && !part_path(&path).exists());
    }

    #[test]
    fn refuse_un_projet_ganix_ou_un_fichier_modifie() {
        // Archive avec un fichier en trop.
        let path = temp_path("extra");
        {
            let mut zip = zip::ZipWriter::new(File::create(&path).unwrap());
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file("project.xml", options).unwrap();
            zip.write_all(b"<project/>").unwrap();
            zip.finish().unwrap();
        }
        assert!(read_package(&path).is_err());
        let _ = std::fs::remove_file(&path);

        // Données modifiées après coup : empreinte fausse.
        let path = temp_path("tampered");
        write_package(&sample(), &path).unwrap();
        let mut archive = zip::ZipArchive::new(File::open(&path).unwrap()).unwrap();
        let mut files = Vec::new();
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).unwrap();
            let mut bytes = Vec::new();
            entry.read_to_end(&mut bytes).unwrap();
            files.push((entry.name().unwrap().into_owned(), bytes));
        }
        drop(archive);
        let mut zip = zip::ZipWriter::new(File::create(&path).unwrap());
        for (name, bytes) in files {
            zip.start_file(name.as_str(), zip::write::SimpleFileOptions::default()).unwrap();
            let bytes = if name == PACKAGE_DATA {
                String::from_utf8(bytes).unwrap().replace("Ki", "Ko").into_bytes()
            } else {
                bytes
            };
            zip.write_all(&bytes).unwrap();
        }
        zip.finish().unwrap();
        let error = read_package(&path).unwrap_err();
        assert_eq!(error.key, Some("ganixpkg.damaged"));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn nom_de_fichier_propose() {
        assert_eq!(suggested_package_file_name("Mes modèles: manga"), "Mes modèles_ manga.ganixpkg");
        assert_eq!(suggested_package_file_name("  "), "projet.ganixpkg");
    }
}
