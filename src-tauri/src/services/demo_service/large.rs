//! Roman géant : le roman d'exemple, agrandi jusqu'aux limites d'usage
//! réalistes, pour éprouver GANIS sur un très gros projet (vitesse des
//! listes, du découpage, de la trame, de la recherche, de la cohérence).
//!
//! Lancement : `npm run seed:roman-geant` (GANIS fermé). Réservé aux essais :
//! ce module n'est compilé que pour les tests, il n'est pas dans GANIS.
//!
//! On part du roman d'exemple construit normalement, puis on ajoute, par
//! les mêmes services que l'interface :
//! - des lieux en arborescence, des personnages en familles (dates de
//!   naissance cohérentes), les cinq modules du monde ;
//! - relations, liens personnage-lieu et liens du monde ;
//! - des parties, `chapters` chapitres et `scenes` scènes par chapitre, avec
//!   texte, personnages, lieu et fiches reliés ;
//! - glossaire, notes, post-it, arcs des personnages ;
//! - galerie d'images inventées (paysages, silhouettes, palettes) et
//!   planches d'inspiration qui les assemblent avec citations et notes ;
//! - la trame : trames, un événement daté par chapitre, liens, époques,
//!   mystères, indices, questions, tension.
//!
//! Tailles : variables `GANIS_XL_CHAPTERS` (1000), `GANIS_XL_SCENES` (5 par
//! chapitre), `GANIS_XL_ENTRIES` (200 par sorte de fiche).
//!
//! Le contenu est généré : il doit être **cohérent** (pas de personnage mort
//! dans une scène, pas d'enfant plus âgé que son parent, pas de personnage
//! en deux lieux le même jour), pour que les signalements du moteur de
//! cohérence restent ceux du roman d'exemple.

use std::collections::HashMap;
use std::time::Instant;

use chrono::{Datelike, Duration, NaiveDate};
use serde_json::{json, Value};
use sqlx::SqlitePool;

use super::*;

/// Tailles du projet géant.
#[derive(Debug, Clone, Copy)]
pub struct Scale {
    pub chapters: usize,
    pub scenes: usize,
    pub entries: usize,
}

impl Scale {
    pub fn from_env() -> Self {
        let read = |name: &str, default: usize| {
            std::env::var(name).ok().and_then(|v| v.parse().ok()).filter(|&n| n > 0).unwrap_or(default)
        };
        Self {
            chapters: read("GANIS_XL_CHAPTERS", 1000),
            scenes: read("GANIS_XL_SCENES", 5),
            entries: read("GANIS_XL_ENTRIES", 200),
        }
    }
}

/// Identifiant du projet géant (`projects.demo_id`) : distinct du roman d'exemple.
pub const DEMO_ID: &str = "roman-geant";

/// Crée le roman géant dans l'espace de `viewer` (rien si déjà créé).
pub async fn create(state: &AppState, viewer: &Viewer, scale: Scale) -> AppResult<DemoOutcome> {
    let source = source("roman")?;
    let mut parsed = parse(source)?;
    parsed.data.project.name = format!("{} (grand format)", parsed.data.project.name);

    let _guard = CREATING.lock().await;
    if let Some(id) = project_service::find_demo_for_viewer(&state.app_db, DEMO_ID, viewer).await? {
        let project = project_service::find_for_viewer(&state.app_db, &id, viewer)
            .await?
            .ok_or_else(|| AppError::internal("Projet géant introuvable"))?;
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
        let started = Instant::now();
        Builder::new(&pool, def.project_type, &parsed).run().await?;
        println!("Roman d'exemple : {:.1} s", started.elapsed().as_secs_f64());
        Grow::new(&pool, scale).run().await?;
        // La construction n'est pas une séance de travail de l'auteur.
        sqlx::query("DELETE FROM work_days").execute(&pool).await?;
        sqlx::query("DELETE FROM activity").execute(&pool).await?;
        project_service::set_demo_id(&state.app_db, &project.id, DEMO_ID).await?;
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
        Ok(project) => Ok(DemoOutcome { project, created: true }),
        Err(error) => {
            project_storage::delete_storage(state, &project.id).await;
            let _ = project_service::delete_for_viewer(&state.app_db, &project.id, viewer).await;
            Err(error)
        }
    }
}

// ----------------------------------------------------------------------------
// Vocabulaire
// ----------------------------------------------------------------------------

const FIRST_F: [&str; 40] = [
    "Adèle",
    "Agathe",
    "Alice",
    "Anaïs",
    "Apolline",
    "Armelle",
    "Aurore",
    "Bérénice",
    "Blanche",
    "Camille",
    "Capucine",
    "Céleste",
    "Clémence",
    "Colette",
    "Delphine",
    "Éliane",
    "Elsa",
    "Faustine",
    "Garance",
    "Hortense",
    "Inès",
    "Irène",
    "Joséphine",
    "Judith",
    "Laure",
    "Léonie",
    "Lucie",
    "Madeleine",
    "Maëlle",
    "Mathilde",
    "Noémie",
    "Odile",
    "Pauline",
    "Rosalie",
    "Sabine",
    "Solène",
    "Suzanne",
    "Thaïs",
    "Victoire",
    "Yvonne",
];
const FIRST_M: [&str; 40] = [
    "Achille",
    "Adrien",
    "Amaury",
    "Anatole",
    "Antonin",
    "Armand",
    "Arsène",
    "Aurélien",
    "Baptiste",
    "Basile",
    "Benoît",
    "Célestin",
    "Clément",
    "Corentin",
    "Damien",
    "Edmond",
    "Éloi",
    "Étienne",
    "Fabien",
    "Félix",
    "Gaspard",
    "Gauthier",
    "Gustave",
    "Hector",
    "Hugo",
    "Isidore",
    "Jules",
    "Lazare",
    "Léandre",
    "Lucien",
    "Marius",
    "Maxence",
    "Octave",
    "Pacôme",
    "Quentin",
    "Raphaël",
    "Sacha",
    "Théodore",
    "Valentin",
    "Yves",
];
const LAST: [&str; 60] = [
    "Arnaudet",
    "Baylac",
    "Bergé",
    "Boissière",
    "Bordenave",
    "Cazaux",
    "Casteret",
    "Courtade",
    "Darrieux",
    "Dauga",
    "Duclos",
    "Dufau",
    "Escarré",
    "Esquerré",
    "Fabre",
    "Faget",
    "Fourcade",
    "Gaillard",
    "Garros",
    "Gayet",
    "Goudy",
    "Hourcade",
    "Labat",
    "Labarthe",
    "Lacaze",
    "Lafargue",
    "Lagarde",
    "Lamothe",
    "Lanne",
    "Larrieu",
    "Lassalle",
    "Latapie",
    "Laborde",
    "Loustau",
    "Marrot",
    "Massabie",
    "Mauran",
    "Médevielle",
    "Mengelatte",
    "Nogué",
    "Ortiz",
    "Pambrun",
    "Peyrègne",
    "Pujol",
    "Ribaut",
    "Rivière",
    "Rouède",
    "Sarrat",
    "Sempé",
    "Soulé",
    "Subervie",
    "Tarride",
    "Toujas",
    "Trescazes",
    "Vergé",
    "Vidal",
    "Vignaux",
    "Vives",
    "Barrère",
    "Abadie",
];
const SYLLABLES: [&str; 24] = [
    "ar", "bel", "cor", "dra", "el", "fen", "gal", "hor", "is", "jor", "kel", "lun", "mor", "nar", "or", "pel", "quin",
    "ros", "sar", "tal", "ur", "val", "vor", "zen",
];
const OCCUPATIONS: [&str; 16] = [
    "Guide de haute montagne",
    "Astronome",
    "Archiviste",
    "Gardien de refuge",
    "Météorologue",
    "Photographe",
    "Bibliothécaire",
    "Ingénieure",
    "Berger",
    "Journaliste",
    "Professeure",
    "Notaire",
    "Médecin",
    "Horloger",
    "Cheminot",
    "Hôtelière",
];
const TRAITS: [&str; 16] = [
    "Têtu",
    "Loyal",
    "Méfiant",
    "Rêveur",
    "Méthodique",
    "Colérique",
    "Généreux",
    "Secret",
    "Curieux",
    "Patient",
    "Ambitieux",
    "Timide",
    "Rieur",
    "Rancunier",
    "Courageux",
    "Distrait",
];
const MONTHS: [&str; 12] = [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
];
const PART_THEMES: [&str; 20] = [
    "Les neiges",
    "Le dégel",
    "Les archives",
    "La crue",
    "Le procès",
    "Les absents",
    "La coupole",
    "Le registre",
    "Les héritiers",
    "La traversée",
    "Le verre",
    "Les veilleurs",
    "La station",
    "L'éclipse",
    "Les cartes",
    "La descente",
    "Le silence",
    "Les relevés",
    "La tempête",
    "Le retour",
];
const CHAPTER_WORDS: [&str; 24] = [
    "La lettre",
    "Le refuge",
    "L'inventaire",
    "Le col",
    "La plaque",
    "Le témoin",
    "La benne",
    "Le carnet",
    "La nuit",
    "Le relevé",
    "L'aveu",
    "La panne",
    "Le passage",
    "La dette",
    "Le signal",
    "La veille",
    "Le partage",
    "La faille",
    "Le pacte",
    "La lampe",
    "Le seuil",
    "La preuve",
    "Le départ",
    "La promesse",
];
const SCENE_WORDS: [&str; 12] = [
    "Arrivée",
    "Dispute",
    "Découverte",
    "Fausse piste",
    "Confidence",
    "Poursuite",
    "Attente",
    "Rencontre",
    "Réparation",
    "Fuite",
    "Retour",
    "Décision",
];
const PLACE_ROOTS: [&str; 20] = [
    "Aure",
    "Baroussé",
    "Campan",
    "Esquièze",
    "Gavarnie",
    "Héas",
    "Isaby",
    "Lesponne",
    "Louron",
    "Méouille",
    "Néouvielle",
    "Oô",
    "Payolle",
    "Rioumajou",
    "Sost",
    "Troumouse",
    "Ustou",
    "Vielle",
    "Aragnouet",
    "Cauterets",
];
const SENTENCES: [&str; 14] = [
    "{a} posa la main sur la table et attendit que {b} relève la tête.",
    "Le vent montait de la vallée par rafales, et les vitres de {p} tremblaient dans leurs cadres.",
    "Personne ne parla pendant un long moment ; on entendait seulement le poêle et la neige contre la porte.",
    "{a} pensa à ce que {b} lui avait dit la veille, et n'en crut pas un mot.",
    "Sur l'étagère, {o} attendait toujours, à la place exacte où on l'avait laissé.",
    "Il faudrait redescendre avant la nuit, ou passer encore une nuit là-haut.",
    "{b} compta les jours sur le calendrier punaisé au mur : il en restait moins qu'elle ne l'avait cru.",
    "La lumière baissa d'un coup, comme si quelqu'un avait tiré un rideau sur toute la montagne.",
    "{a} nota l'heure dans le carnet, puis la raya, puis la nota de nouveau.",
    "Dehors, les traces de pas s'arrêtaient net au bord de la crête.",
    "On disait à {p} que les choses perdues finissaient toujours par revenir ; {a} n'en était plus si sûre.",
    "{b} sortit {o} de sa poche et le fit tourner entre ses doigts sans rien dire.",
    "Le téléphone sonna deux fois, puis se tut.",
    "Ce soir-là, {a} comprit que {b} mentait depuis le début, et qu'elle l'avait toujours su.",
];

/// Générateur pseudo-aléatoire déterministe (même projet à chaque lancement).
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
}

/// Nom inventé, unique pour chaque `index` (deux à quatre syllabes).
fn coined(index: usize) -> String {
    let mut n = index;
    let mut word = String::new();
    loop {
        word.push_str(SYLLABLES[n % SYLLABLES.len()]);
        n /= SYLLABLES.len();
        if n == 0 {
            break;
        }
        n -= 1;
    }
    word.push_str(SYLLABLES[(index * 7 + 3) % SYLLABLES.len()]);
    let mut chars = word.chars();
    chars.next().map(|c| c.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

fn french_date(date: NaiveDate) -> String {
    format!("{} {} {}", date.day(), MONTHS[date.month0() as usize], date.year())
}

/// Personnage généré.
struct Person {
    key: String,
    id: String,
    name: String,
    alive: bool,
}

/// Fiche du monde générée.
struct WorldRef {
    kind: &'static str,
    id: String,
    name: String,
}

struct Grow<'a> {
    pool: &'a SqlitePool,
    scale: Scale,
    rng: Rng,
    /// `sorte:clé` → identifiant, pour le balisage des textes.
    refs: HashMap<String, String>,
    places: Vec<(String, String)>,
    people: Vec<Person>,
    world: Vec<WorldRef>,
    /// Premier élément de chaque chapitre (scène qui porte l'événement de la trame), par chapitre.
    chapter_scenes: Vec<(String, String, NaiveDate, Vec<usize>, usize)>,
    scenes: Vec<String>,
    notes: Vec<String>,
}

impl<'a> Grow<'a> {
    fn new(pool: &'a SqlitePool, scale: Scale) -> Self {
        Self {
            pool,
            scale,
            rng: Rng(0x9E37_79B9_7F4A_7C15),
            refs: HashMap::new(),
            places: Vec::new(),
            people: Vec::new(),
            world: Vec::new(),
            chapter_scenes: Vec::new(),
            scenes: Vec::new(),
            notes: Vec::new(),
        }
    }

    async fn run(mut self) -> AppResult<()> {
        let mut step = Instant::now();
        let done = |what: &str, step: &mut Instant| {
            println!("  {what} : {:.1} s", step.elapsed().as_secs_f64());
            *step = Instant::now();
        };
        self.places().await?;
        done("lieux", &mut step);
        self.characters().await?;
        done("personnages et relations", &mut step);
        self.world_entries().await?;
        done("fiches du monde et liens", &mut step);
        self.structure().await?;
        done("découpage, textes et liens des scènes", &mut step);
        self.glossary().await?;
        done("glossaire", &mut step);
        self.notes().await?;
        done("notes et post-it", &mut step);
        self.plot().await?;
        done("trame", &mut step);
        self.arcs().await?;
        done("arcs des personnages", &mut step);
        self.inspiration().await?;
        done("galerie et planches d'inspiration", &mut step);
        Ok(())
    }

    fn alive(&self) -> Vec<usize> {
        (0..self.people.len()).filter(|&i| self.people[i].alive).collect()
    }

    // ------------------------------------------------------------------ Lieux

    async fn places(&mut self) -> AppResult<()> {
        let n = self.scale.entries;
        let regions = (n / 20).max(1);
        let cities = (n / 5).max(1);
        for i in 0..n {
            let (kind, parent, name) = if i < regions {
                ("mountainRange", None, format!("Massif de {}", PLACE_ROOTS[i % PLACE_ROOTS.len()]))
            } else if i < regions + cities {
                (
                    "city",
                    Some(self.places[i % regions].1.clone()),
                    format!("{}-{}", PLACE_ROOTS[i % PLACE_ROOTS.len()], coined(i)),
                )
            } else {
                let parent = self.places[regions + i % cities].1.clone();
                match i % 3 {
                    0 => ("village", Some(parent), format!("Hameau de {}", coined(i))),
                    1 => ("library", Some(parent), format!("Bibliothèque {}", coined(i))),
                    _ => ("mountain", Some(parent), format!("Pic de {}", coined(i))),
                }
            };
            let input = LocationInput {
                name: name.clone(),
                kind: kind.to_owned(),
                parent_id: parent,
                status: "existing".to_owned(),
                fields: [("description".to_owned(), format!("{name}, lieu généré pour le roman géant."))].into(),
            };
            let created = locations::create_location(self.pool, &input).await?;
            self.refs.insert(format!("loc:x{i}"), created.id.clone());
            self.places.push((format!("x{i}"), created.id));
        }
        Ok(())
    }

    // ------------------------------------------------------------- Personnages

    async fn characters(&mut self) -> AppResult<()> {
        let n = self.scale.entries;
        let families = n.div_ceil(5);
        let mut created_family: Vec<Vec<usize>> = Vec::new();
        for f in 0..families {
            let last = if f < LAST.len() {
                LAST[f].to_owned()
            } else {
                format!("{}-{}", LAST[f % LAST.len()], LAST[(f / LAST.len() * 7 + 3) % LAST.len()])
            };
            let parent_year = 1948 + (f * 3) % 28;
            let mut members = Vec::new();
            for j in 0..5 {
                let i = f * 5 + j;
                if i >= n {
                    break;
                }
                let female = (f + j) % 2 == 0;
                let pool = if female { &FIRST_F } else { &FIRST_M };
                let first = pool[(f * 3 + j * 11) % pool.len()];
                let year = if j < 2 { parent_year + j } else { parent_year + 24 + (j - 2) * 3 };
                let born =
                    NaiveDate::from_ymd_opt(year as i32, 1 + (i % 12) as u32, 1 + (i % 28) as u32).unwrap_or_default();
                // Un parent sur dix est mort avant l'histoire : il n'apparaît dans aucune scène.
                let alive = !(j == 0 && f % 10 == 9);
                let role = match i {
                    0..=9 => "main",
                    _ if i % 17 == 0 => "antagonist",
                    _ if i % 13 == 0 => "mentor",
                    _ if i % 7 == 0 => "ally",
                    _ => "secondary",
                };
                let traits = json!([TRAITS[i % 16], TRAITS[(i * 5 + 3) % 16]]).to_string();
                let origin = self.places[(i * 7) % self.places.len()].1.clone();
                let input = CharacterInput {
                    first_name: first.to_owned(),
                    last_name: last.clone(),
                    role: role.to_owned(),
                    status: if alive { "alive" } else { "dead" }.to_owned(),
                    fields: [
                        ("birthDate".to_owned(), born.format("%Y-%m-%d").to_string()),
                        ("gender".to_owned(), if female { "female" } else { "male" }.to_owned()),
                        ("occupation".to_owned(), OCCUPATIONS[i % OCCUPATIONS.len()].to_owned()),
                        (
                            "description".to_owned(),
                            format!("{first} {last}, de la famille {last}, génération {}.", if j < 2 { 1 } else { 2 }),
                        ),
                        ("traits".to_owned(), traits),
                        ("origin".to_owned(), origin),
                    ]
                    .into(),
                };
                let created = characters::create_character(self.pool, &input).await?;
                let key = format!("x{i}");
                self.refs.insert(format!("char:{key}"), created.id.clone());
                self.people.push(Person { key, id: created.id, name: format!("{first} {last}"), alive });
                members.push(i);
            }
            created_family.push(members);
        }

        // Familles : couple, parents, frères et sœurs.
        let family = |source: &str, target: &str, link: &str| RelationInput {
            source_id: source.to_owned(),
            target_id: target.to_owned(),
            kind: "family".to_owned(),
            label: String::new(),
            description: String::new(),
            directed: link == "parent",
            intensity: 4,
            sentiment: "positive".to_owned(),
            since_node: None,
            until_node: None,
            family_link: Some(link.to_owned()),
        };
        for members in &created_family {
            let id = |k: usize| self.people[members[k]].id.clone();
            if members.len() >= 2 {
                relations::create_relation(self.pool, &family(&id(0), &id(1), "partner")).await?;
            }
            for child in 2..members.len() {
                relations::create_relation(self.pool, &family(&id(0), &id(child), "parent")).await?;
                relations::create_relation(self.pool, &family(&id(1), &id(child), "parent")).await?;
                if child > 2 {
                    relations::create_relation(self.pool, &family(&id(2), &id(child), "sibling")).await?;
                }
            }
        }

        // Autres relations : deux par personnage, entre familles différentes.
        const KINDS: [(&str, &str); 8] = [
            ("friendship", "positive"),
            ("rivalry", "negative"),
            ("professional", "neutral"),
            ("love", "positive"),
            ("alliance", "positive"),
            ("enmity", "negative"),
            ("mentor", "positive"),
            ("secret", "neutral"),
        ];
        let count = self.people.len();
        for i in 0..count {
            for step in [1usize, 2] {
                let j = (i + 5 * step * 7 + i % 11 * 5) % count;
                if j / 5 == i / 5 {
                    continue;
                }
                let (kind, sentiment) = KINDS[(i + step) % KINDS.len()];
                let input = RelationInput {
                    source_id: self.people[i].id.clone(),
                    target_id: self.people[j].id.clone(),
                    kind: kind.to_owned(),
                    label: format!("{} et {}", self.people[i].name, self.people[j].name),
                    description: String::new(),
                    directed: kind == "mentor",
                    intensity: 1 + (i % 5) as i64,
                    sentiment: sentiment.to_owned(),
                    since_node: None,
                    until_node: None,
                    family_link: None,
                };
                relations::create_relation(self.pool, &input).await?;
            }
        }

        // Liens personnage-lieu : né, vit, travaille.
        for i in 0..count {
            let links = [
                ("born", (i * 7) % self.places.len()),
                ("lives", (i * 11 + 3) % self.places.len()),
                ("works", (i * 13 + 5) % self.places.len()),
            ];
            for (kind, place) in links {
                if kind == "works" && i % 2 == 1 {
                    continue;
                }
                let input = CharacterLocationInput {
                    character_id: self.people[i].id.clone(),
                    location_id: self.places[place].1.clone(),
                    kind: kind.to_owned(),
                    label: String::new(),
                    description: String::new(),
                    since_node: None,
                    until_node: None,
                };
                character_places::create_link(self.pool, &input).await?;
            }
        }
        Ok(())
    }

    // ----------------------------------------------------------- Fiches du monde

    async fn world_entries(&mut self) -> AppResult<()> {
        /// Module, sorte de fiche, types avec leur état, début du nom.
        type WorldModule = (Module, &'static str, &'static [(&'static str, &'static str)], &'static str);

        let modules: [WorldModule; 5] = [
            (
                Module::Item,
                "item",
                &[
                    ("book", "intact"),
                    ("computer", "worn"),
                    ("container", "intact"),
                    ("diary", "worn"),
                    ("instrument", "worn"),
                    ("key", "intact"),
                    ("letter", "damaged"),
                    ("photo", "intact"),
                    ("tool", "worn"),
                ],
                "",
            ),
            (
                Module::Species,
                "species",
                &[
                    ("bird", "common"),
                    ("flower", "rare"),
                    ("herb", "common"),
                    ("mammal", "common"),
                    ("mushroom", "common"),
                    ("shrub", "common"),
                    ("tree", "common"),
                ],
                "",
            ),
            (
                Module::Faction,
                "faction",
                &[
                    ("academy", "declining"),
                    ("brotherhood", "dissolved"),
                    ("clan", "declining"),
                    ("club", "active"),
                    ("company", "rising"),
                    ("council", "active"),
                    ("guild", "declining"),
                    ("movement", "rising"),
                ],
                "Ordre de ",
            ),
            (
                Module::People,
                "people",
                &[
                    ("culture", "living"),
                    ("language", "endangered"),
                    ("mythology", "legendary"),
                    ("philosophy", "living"),
                    ("religion", "declining"),
                    ("tradition", "living"),
                ],
                "Peuple des ",
            ),
            (
                Module::Magic,
                "magic",
                &[("alchemy", "forgotten"), ("ritual", "active"), ("school", "active"), ("technique", "rare")],
                "Art du ",
            ),
        ];
        for (m, (module, kind, types, prefix)) in modules.into_iter().enumerate() {
            for i in 0..self.scale.entries {
                let (t, status) = types[i % types.len()];
                let name = format!("{prefix}{}", coined(1000 * (m + 1) + i));
                let input = WorldEntryInput {
                    name: name.clone(),
                    kind: t.to_owned(),
                    nature: None,
                    parent_id: None,
                    status: status.to_owned(),
                    fields: [("description".to_owned(), format!("{name} : fiche générée pour le roman géant."))].into(),
                };
                let created = world::create_entry(self.pool, module, &input).await?;
                self.refs.insert(format!("{kind}:x{i}"), created.id.clone());
                self.world.push(WorldRef { kind, id: created.id, name });
            }
        }

        // Liens du monde.
        let n = self.scale.entries;
        let of = |kind: &str| -> Vec<usize> { (0..self.world.len()).filter(|&i| self.world[i].kind == kind).collect() };
        let (items, species, factions, peoples, magic) =
            (of("item"), of("species"), of("faction"), of("people"), of("magic"));
        let people_count = self.people.len();
        let place = |i: usize| self.places[(i * 17 + 1) % self.places.len()].1.clone();
        let mut links: Vec<(&str, String, &str, String, &str)> = Vec::new();
        for i in 0..n {
            let ch = self.people[i % people_count].id.clone();
            links.push(("item", self.world[items[i]].id.clone(), "location", place(i), "locatedIn"));
            links.push(("character", ch.clone(), "item", self.world[items[i]].id.clone(), "owns"));
            links.push(("character", ch.clone(), "faction", self.world[factions[(i * 3) % n]].id.clone(), "memberOf"));
            links.push(("character", ch.clone(), "people", self.world[peoples[(i * 5) % n]].id.clone(), "belongsTo"));
            links.push(("species", self.world[species[i]].id.clone(), "location", place(i + 3), "livesIn"));
            if i % 2 == 0 {
                links.push(("character", ch, "magic", self.world[magic[(i * 7) % n]].id.clone(), "masters"));
                links.push(("faction", self.world[factions[i]].id.clone(), "location", place(i + 5), "basedIn"));
            }
            if i % 4 == 0 {
                let other = factions[(i + n / 2 + 1) % n];
                if other != factions[i] {
                    let kind = if i % 8 == 0 { "allyOf" } else { "enemyOf" };
                    links.push((
                        "faction",
                        self.world[factions[i]].id.clone(),
                        "faction",
                        self.world[other].id.clone(),
                        kind,
                    ));
                }
            }
        }
        for (source_kind, source_id, target_kind, target_id, kind) in links {
            let input = WorldLinkInput {
                source_kind: source_kind.to_owned(),
                source_id,
                target_kind: target_kind.to_owned(),
                target_id,
                kind: kind.to_owned(),
                label: String::new(),
                description: String::new(),
                since_node: None,
                until_node: None,
            };
            world_links::create_link(self.pool, &input).await?;
        }
        Ok(())
    }

    // --------------------------------------------------------------- Découpage

    fn scene_text(&mut self, cast: &[usize], place: usize, object: usize) -> AppResult<String> {
        let mention = |p: &Person| format!("[[char:{}|{}]]", p.key, p.name);
        let a = mention(&self.people[cast[0]]);
        let b = cast.get(1).map(|&i| mention(&self.people[i])).unwrap_or_else(|| "personne".to_owned());
        let p = format!("[[loc:{}|{}]]", self.places[place].0, "la maison");
        let o = self.world[object].name.clone();
        let mut text = String::new();
        let paragraphs = 5 + self.rng.below(3);
        for k in 0..paragraphs {
            if k > 0 {
                text.push_str("\n\n");
            }
            let sentences = 3 + self.rng.below(3);
            for s in 0..sentences {
                if s > 0 {
                    text.push(' ');
                }
                let line = SENTENCES[self.rng.below(SENTENCES.len())];
                // Une seule mention balisée par paragraphe et par fiche : le reste en clair.
                let first = s == 0;
                let pick = |m: &str, plain: &str| if first { m.to_owned() } else { plain.to_owned() };
                let a_plain = self.people[cast[0]].name.clone();
                let b_plain =
                    cast.get(1).map(|&i| self.people[i].name.clone()).unwrap_or_else(|| "personne".to_owned());
                text.push_str(
                    &line
                        .replace("{a}", &pick(&a, &a_plain))
                        .replace("{b}", &pick(&b, &b_plain))
                        .replace("{p}", &pick(&p, "la maison"))
                        .replace("{o}", &o),
                );
            }
        }
        let refs = &self.refs;
        markup::to_html(&text, &|kind, key| {
            refs.get(&format!("{kind}:{key}")).cloned().ok_or_else(|| invalid(format!("@{kind}:{key}")))
        })
    }

    async fn structure(&mut self) -> AppResult<()> {
        let pool = self.pool;
        let project_type = ProjectType::Novel;
        let alive = self.alive();
        let items: Vec<usize> = (0..self.world.len()).collect();
        let per_part = 25;
        let parts = self.scale.chapters.div_ceil(per_part);
        let start = NaiveDate::from_ymd_opt(2019, 7, 1).unwrap_or_default();
        let total = std::time::Instant::now();
        let mut chapter_index = 0usize;
        let mut scene_index = 0usize;
        for part in 0..parts {
            let title = format!("{} ({})", PART_THEMES[part % PART_THEMES.len()], part + 4);
            let node = structure::create_node(pool, project_type, None, 0, &title, None).await?;
            structure::update_node(pool, &node.id, None, Some(&format!("Partie générée n° {}.", part + 4)), None, None)
                .await?;
            for _ in 0..per_part {
                if chapter_index >= self.scale.chapters {
                    break;
                }
                let date = start + Duration::days(5 * chapter_index as i64);
                let ch_title =
                    format!("{} {}", CHAPTER_WORDS[chapter_index % CHAPTER_WORDS.len()], coined(chapter_index));
                let chapter = structure::create_node(pool, project_type, Some(&node.id), 1, &ch_title, None).await?;
                structure::update_node(
                    pool,
                    &chapter.id,
                    None,
                    Some(&format!("{} : chapitre généré.", french_date(date))),
                    None,
                    None,
                )
                .await?;
                let status = WRITING_STATUSES_GEN[chapter_index % WRITING_STATUSES_GEN.len()];
                novel::set_fields(
                    pool,
                    &chapter.id,
                    NovelFields {
                        word_goal: Some(1500),
                        writing_status: Some(status.to_owned()),
                        narrative_person: None,
                        narrative_tense: None,
                    },
                )
                .await?;

                let mut first_scene = None;
                let mut event_cast = Vec::new();
                let mut event_place = 0;
                for s in 0..self.scale.scenes {
                    let k = scene_index;
                    // Distribution : chaque personnage vivant revient régulièrement.
                    let pov = alive[(k * 7) % alive.len()];
                    let other = alive[(k * 13 + 5) % alive.len()];
                    let third = alive[(k * 29 + 11) % alive.len()];
                    let mut cast = vec![pov];
                    for c in [other, third] {
                        if !cast.contains(&c) {
                            cast.push(c);
                        }
                    }
                    let place = (k * 17) % self.places.len();
                    let object = items[(k * 3) % items.len()];
                    let scene_title = format!("{} {}", SCENE_WORDS[k % SCENE_WORDS.len()], s + 1);
                    let scene =
                        structure::create_node(pool, project_type, Some(&chapter.id), 2, &scene_title, None).await?;
                    let html = self.scene_text(&cast, place, object)?;
                    novel::write_content(pool, &scene.id, &html, false).await?;
                    node_links::link_character(pool, &scene.id, &self.people[pov].id, "pov").await?;
                    for &c in &cast[1..] {
                        node_links::link_character(pool, &scene.id, &self.people[c].id, "present").await?;
                    }
                    if k.is_multiple_of(4) {
                        node_links::set_character_state(
                            pool,
                            &scene.id,
                            &self.people[pov].id,
                            "Fatigué, les mains gelées",
                        )
                        .await?;
                    }
                    node_links::link_location(pool, &scene.id, &self.places[place].1, "setting").await?;
                    let w = &self.world[object];
                    node_links::link_entry(
                        pool,
                        &scene.id,
                        w.kind,
                        &w.id,
                        if k.is_multiple_of(3) { "central" } else { "present" },
                    )
                    .await?;
                    if s == 0 {
                        first_scene = Some(scene.id.clone());
                        event_cast = cast.clone();
                        event_place = place;
                    }
                    self.scenes.push(scene.id);
                    scene_index += 1;
                }
                if let Some(scene) = first_scene {
                    self.chapter_scenes.push((chapter.id.clone(), scene, date, event_cast, event_place));
                }
                chapter_index += 1;
                if chapter_index.is_multiple_of(100) {
                    println!(
                        "    {chapter_index} chapitres, {scene_index} scènes ({:.0} s)",
                        total.elapsed().as_secs_f64()
                    );
                }
            }
        }
        Ok(())
    }

    // --------------------------------------------------------------- Glossaire

    async fn glossary(&mut self) -> AppResult<()> {
        for i in 0..self.scale.entries {
            let w = &self.world[i * 5 % self.world.len()];
            let input = GlossaryInput {
                term: format!("{} ({})", coined(5000 + i), i + 1),
                definition: format!("Terme généré, lié à « {} ».", w.name),
                category: ["Montagne", "Astronomie", "Archives", "Métier", "Folklore"][i % 5].to_owned(),
                links: vec![
                    glossary::GlossaryLink { kind: w.kind.to_owned(), id: w.id.clone() },
                    glossary::GlossaryLink {
                        kind: "character".to_owned(),
                        id: self.people[i % self.people.len()].id.clone(),
                    },
                ],
            };
            glossary::create(self.pool, &input).await?;
        }
        Ok(())
    }

    // ------------------------------------------------------------------- Notes

    async fn notes(&mut self) -> AppResult<()> {
        let pool = self.pool;
        let mut folders = Vec::new();
        for f in 0..10 {
            let folder = notes::create_folder(pool, None, &format!("Grand format {}", f + 1)).await?;
            let sub = notes::create_folder(pool, Some(&folder.id), "Brouillons").await?;
            folders.push(folder.id);
            folders.push(sub.id);
        }
        for i in 0..self.scale.entries {
            let note =
                notes::create_note(pool, Some(&folders[i % folders.len()]), &format!("Note de travail {}", i + 1))
                    .await?;
            let p = &self.people[i % self.people.len()];
            let text = format!(
                "Idée pour [[char:{}|{}]] : la faire revenir au chapitre {}.\n\nÀ vérifier : dates, lieux, objets. **Ne pas oublier** la scène du col.",
                p.key,
                p.name,
                1 + i * 5 % self.scale.chapters
            );
            let refs = &self.refs;
            let doc = markup::to_note(&text, &|kind, key| {
                refs.get(&format!("{kind}:{key}")).cloned().ok_or_else(|| invalid(format!("@{kind}:{key}")))
            })?;
            notes::update_note(
                pool,
                &note.id,
                &NoteUpdate {
                    title: None,
                    content: Some(doc.content),
                    excerpt: Some(doc.excerpt),
                    pinned: Some(i % 50 == 0),
                },
            )
            .await?;
            self.notes.push(note.id);
        }
        const COLORS: [&str; 4] = ["yellow", "orange", "green", "blue"];
        for i in 0..100 {
            let x = 40.0 + (i % 10) as f64 * 230.0;
            let y = 300.0 + (i / 10) as f64 * 180.0;
            let sticky = notes::create_sticky(pool, COLORS[i % 4], x, y).await?;
            notes::update_sticky(
                pool,
                &sticky.id,
                &StickyUpdate {
                    text: Some(format!("Post-it {} : relire le chapitre {}", i + 1, 1 + i * 10)),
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
        Ok(())
    }

    // ------------------------------------------------------------------- Trame

    async fn plot(&mut self) -> AppResult<()> {
        let current = plot_service::get(self.pool).await?;
        let mut data: Value = serde_json::from_str(&current.data).map_err(|e| invalid(format!("trame : {e}")))?;
        let map = data.as_object_mut().ok_or_else(|| invalid("trame : objet attendu"))?;
        let first_row = map
            .get("events")
            .and_then(Value::as_array)
            .map(|events| events.iter().filter_map(|e| e.get("row").and_then(Value::as_i64)).max().unwrap_or(0))
            .unwrap_or(0)
            + 4;

        // Une trame par personnage principal généré, et une trame commune.
        let lanes_for: Vec<usize> = (0..10.min(self.people.len())).filter(|&i| self.people[i].alive).collect();
        let mut lanes = Vec::new();
        lanes.push(json!({"id": "xl-common", "name": "Le grand récit", "color": "#7a8a99", "main": false, "hidden": false, "characterId": null}));
        for (n, &i) in lanes_for.iter().enumerate() {
            let palette = ["#e0483d", "#2b7de9", "#e3a21a", "#1fa37a", "#8e5bd6", "#e2599c", "#0fa3b8"];
            lanes.push(json!({"id": format!("xl-{i}"), "name": format!("Trame de {}", self.people[i].name), "color": palette[n % palette.len()], "main": false, "hidden": false, "characterId": self.people[i].id}));
        }

        let mut events = Vec::new();
        let mut links = Vec::new();
        let mut row_labels = serde_json::Map::new();
        let mut tension = serde_json::Map::new();
        let mut acts = serde_json::Map::new();
        let mut last_in_lane: HashMap<String, String> = HashMap::new();
        for (c, (_, scene, date, cast, place)) in self.chapter_scenes.iter().enumerate() {
            let row = first_row + c as i64;
            let lane = cast
                .iter()
                .find(|i| lanes_for.contains(i))
                .map(|i| format!("xl-{i}"))
                .unwrap_or_else(|| "xl-common".to_owned());
            let id = format!("xl-e{c}");
            let w = &self.world[(c * 3) % self.world.len()];
            events.push(json!({
                "id": id,
                "laneId": lane,
                "row": row,
                "title": format!("Événement {} : {}", c + 1, CHAPTER_WORDS[c % CHAPTER_WORDS.len()]),
                "note": format!("Généré pour le chapitre {}.", c + 1),
                "pivot": c % 25 == 0,
                "status": (["idea", "draft", "written", "revised"][c % 4]),
                "tags": [(["enquête", "famille", "montagne", "archives"][c % 4])],
                "characterIds": cast.iter().map(|&i| self.people[i].id.clone()).collect::<Vec<_>>(),
                "povId": self.people[cast[0]].id,
                "locationId": self.places[*place].1,
                "entries": [{"kind": w.kind, "id": w.id}],
                "nodeId": scene,
                "alsoNodeIds": [],
                "noteIds": if c < self.notes.len() && c % 10 == 0 { vec![self.notes[c].clone()] } else { vec![] },
                "date": french_date(*date),
                "year": date.year(),
                "yearEnd": null,
                "yearDetail": {"month": date.month(), "day": date.day(), "hour": null},
                "yearEndDetail": null,
                "words": 0,
            }));
            if let Some(previous) = last_in_lane.insert(lane.clone(), id.clone()) {
                if c % 2 == 0 {
                    links.push(json!({"id": format!("xl-k{c}"), "from": previous, "to": id, "kind": (["impact", "influence", "meeting"][c % 3]), "label": "", "note": ""}));
                }
            }
            if c % 10 == 0 {
                row_labels.insert(row.to_string(), Value::String(french_date(*date)));
            }
            if c % 25 == 0 {
                acts.insert(row.to_string(), Value::String(format!("Partie {}", c / 25 + 4)));
            }
            tension.insert(row.to_string(), Value::from(((c * 7) % 11) as i64));
        }

        // Mystères (révélés plus loin), indices plantés avant la révélation, questions.
        let count = events.len();
        let mut mysteries = Vec::new();
        let mut clues = Vec::new();
        let mut questions = Vec::new();
        for m in 0..(count / 10) {
            let payoff = (m * 10 + 9).min(count - 1);
            mysteries.push(json!({"id": format!("xl-y{m}"), "question": format!("Qui a déplacé {} ?", self.world[m % self.world.len()].name), "status": (["open", "solved", "dropped"][m % 3]), "answer": "", "payoff": "", "payoffEventId": format!("xl-e{payoff}")}));
            for k in 0..3 {
                clues.push(json!({"id": format!("xl-i{m}-{k}"), "text": format!("Indice {} du mystère {}", k + 1, m + 1), "eventId": format!("xl-e{}", m * 10 + k * 3), "mysteryId": format!("xl-y{m}")}));
            }
            questions.push(json!({"id": format!("xl-q{m}"), "text": format!("Relire la fin de la partie {}", m / 3 + 4), "done": m % 2 == 0, "eventId": format!("xl-e{}", m * 10)}));
        }

        // Époques de la frise : une par année.
        let mut eras = Vec::new();
        if let (Some(first), Some(last)) = (self.chapter_scenes.first(), self.chapter_scenes.last()) {
            for (n, year) in (first.2.year()..=last.2.year()).enumerate() {
                eras.push(json!({"id": format!("xl-era{year}"), "name": format!("Année {year}"), "from": year, "to": year + 1, "color": (["#2b7de9", "#1fa37a", "#e3a21a"][n % 3])}));
            }
        }

        let push = |map: &mut serde_json::Map<String, Value>, key: &str, values: Vec<Value>| {
            let list = map.entry(key).or_insert_with(|| Value::Array(Vec::new()));
            if let Some(array) = list.as_array_mut() {
                array.extend(values);
            }
        };
        let merge = |map: &mut serde_json::Map<String, Value>, key: &str, values: serde_json::Map<String, Value>| {
            let object = map.entry(key).or_insert_with(|| Value::Object(Default::default()));
            if let Some(object) = object.as_object_mut() {
                object.extend(values);
            }
        };
        push(map, "lanes", lanes);
        push(map, "events", events);
        push(map, "links", links);
        push(map, "mysteries", mysteries);
        push(map, "clues", clues);
        push(map, "questions", questions);
        push(map, "eras", eras);
        merge(map, "rowLabels", row_labels);
        merge(map, "acts", acts);
        merge(map, "tension", tension);
        map.insert("timePrecision".to_owned(), Value::String("day".to_owned()));
        map.insert("goal".to_owned(), Value::from((self.scale.chapters * 1500) as i64));

        let text = data.to_string();
        println!("    trame : {} Ko", text.len() / 1024);
        plot_service::save(self.pool, &text).await?;
        Ok(())
    }

    // ----------------------------------------------------------------- Arcs

    async fn arcs(&mut self) -> AppResult<()> {
        const TYPES: [&str; 8] =
            ["positive", "redemption", "flat", "circular", "negative", "corruption", "disillusionment", "tragic"];
        let chapters = self.chapter_scenes.len();
        if chapters == 0 {
            return Ok(());
        }
        let alive = self.alive();
        for (n, &i) in alive.iter().take(50).enumerate() {
            let beats: Vec<Value> = (0..8)
                .map(|b| {
                    json!({
                        "id": crate::utils::new_id(),
                        "nodeId": self.chapter_scenes[(b * chapters / 8 + n) % chapters].0,
                        "value": ((b as i64 + n as i64) % 11) - 5,
                        "step": format!("Étape {}", b + 1),
                        "choice": "Rester ou partir",
                        "consequence": "La famille s'en souviendra.",
                    })
                })
                .collect();
            let arc = json!({
                "version": 1,
                "type": TYPES[n % TYPES.len()],
                "lie": "On ne peut compter que sur soi.",
                "truth": "Les autres aussi gardent la mémoire.",
                "want": "Partir avant l'hiver.",
                "need": "Rester pour finir le travail.",
                "beats": beats,
            });
            crate::services::character_arc_service::save(self.pool, &self.people[i].id, &arc.to_string()).await?;
        }
        Ok(())
    }

    // ------------------------------------------------- Inspiration

    /// Galerie d'images inventées et planches d'inspiration fictives : une
    /// par grand thème du roman, avec images, palettes, citations d'auteurs
    /// imaginaires, notes et titres, liées aux personnages, lieux et chapitres.
    async fn inspiration(&mut self) -> AppResult<()> {
        use super::images::ImageSpec;
        use crate::services::board_service;

        const QUOTES: [(&str, &str); 12] = [
            ("Le verre garde tout, même ce qu'on n'a pas voulu voir.", "Odile Sarrat, Carnets du col"),
            ("Une montagne ne ment pas ; ce sont les cartes qui mentent.", "Proverbe de la vallée d'Estérac"),
            ("On ne descend jamais deux fois par le même couloir.", "Gustave Lanne, guide"),
            ("Chaque nuit d'observation est une lettre au siècle suivant.", "Mathilde Ribaut, astronome"),
            ("La neige efface les traces, pas les dettes.", "Chanson des bergers de Sost"),
            ("Ce qui n'est pas noté n'a pas eu lieu.", "Règlement de la plaquothèque, 1911"),
            ("Il faut monter lentement pour arriver vivant.", "Isidore Pujol, gardien de refuge"),
            ("Les archives sont patientes : elles attendent qu'on ait le courage.", "Solène Vidal, archiviste"),
            ("Le vent d'ouest apporte la tempête et les nouvelles.", "Almanach de Troumouse"),
            ("Une famille, c'est une cordée : on tombe ensemble.", "Adèle Arnaudet"),
            ("La lumière met des années à nous trouver.", "Félix Garros, Le Ciel d'en haut"),
            ("On ferme une maison, jamais une mémoire.", "Hortense Lacaze"),
        ];
        const THEMES: [(&str, [u8; 3], [u8; 3]); 10] = [
            ("Neiges et crêtes", [168, 190, 214], [236, 240, 244]),
            ("Nuits d'observation", [24, 30, 62], [52, 58, 92]),
            ("Archives et poussière", [196, 176, 140], [120, 98, 70]),
            ("Dégel et torrents", [150, 196, 210], [92, 128, 90]),
            ("Familles de la vallée", [222, 186, 150], [140, 110, 80]),
            ("Tempêtes", [70, 80, 96], [180, 186, 196]),
            ("Villes d'en bas", [210, 200, 188], [150, 140, 130]),
            ("Le verre et la lumière", [228, 232, 210], [120, 150, 170]),
            ("Forêts de sapins", [120, 150, 130], [40, 70, 50]),
            ("Retours et départs", [240, 190, 140], [90, 80, 110]),
        ];

        let pool = self.pool;
        let root = gallery::create_folder(pool, None, "Inspiration (grand format)").await?;
        let mut folders = Vec::new();
        for (theme, _, _) in THEMES {
            folders.push(gallery::create_folder(pool, Some(&root.id), theme).await?.id);
        }

        // Images inventées : 20 par thème (paysages, silhouettes, palettes).
        let mut images: Vec<Vec<String>> = vec![Vec::new(); THEMES.len()];
        for (t, (theme, sky, ground)) in THEMES.iter().enumerate() {
            for i in 0..20 {
                let shade =
                    |c: [u8; 3], k: usize| c.map(|v| v.saturating_add(((k * 37) % 40) as u8).saturating_sub(20));
                let (spec, caption) = match i % 3 {
                    0 => (
                        ImageSpec::Landscape {
                            sky: shade(*sky, i),
                            ground: shade(*ground, i + 1),
                            width: 240,
                            height: 160,
                        },
                        format!("{theme} : paysage {}", i + 1),
                    ),
                    1 => (
                        ImageSpec::Portrait { background: shade(*sky, i), figure: shade(*ground, i + 2) },
                        format!("{theme} : silhouette {}", i + 1),
                    ),
                    _ => (
                        ImageSpec::Swatches {
                            colors: vec![*sky, shade(*sky, i), *ground, shade(*ground, i)],
                            width: 240,
                            height: 160,
                        },
                        format!("{theme} : nuancier {}", i + 1),
                    ),
                };
                let image =
                    gallery::add_gallery_image(pool, &spec.base64()?, Some(&caption), Some(&folders[t])).await?;
                images[t].push(image.id);
            }
        }

        // Planches : cinq par thème, une douzaine d'éléments chacune.
        let hex = |c: [u8; 3]| format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2]);
        let chapters = self.chapter_scenes.len().max(1);
        for (t, (theme, sky, ground)) in THEMES.iter().enumerate() {
            for b in 0..5 {
                let n = t * 5 + b;
                let board = board_service::create(pool, &format!("{theme} ({})", b + 1)).await?;
                let mut items = Vec::new();
                let mut z = 1;
                let mut push = |kind: &str, x: i64, y: i64, w: i64, extra: Value| {
                    let mut item = json!({"id": crate::utils::new_id(), "kind": kind, "x": x, "y": y, "w": w, "z": z, "rot": ((z * 7) % 9) as i64 - 4, "imageId": null, "text": "", "by": "", "colors": []});
                    if let (Some(item), Value::Object(extra)) = (item.as_object_mut(), extra) {
                        item.extend(extra);
                    }
                    items.push(item);
                    z += 1;
                };
                push("label", 80, 40, 420, json!({"text": format!("{theme} — planche {}", b + 1)}));
                for k in 0..6 {
                    let image = &images[t][(b * 4 + k) % images[t].len()];
                    push(
                        "image",
                        80 + (k as i64 % 3) * 300,
                        160 + (k as i64 / 3) * 260,
                        260,
                        json!({"imageId": image, "text": format!("Repère {}", k + 1)}),
                    );
                }
                push(
                    "palette",
                    1060,
                    160,
                    240,
                    json!({"colors": [hex(*sky), hex(*ground), "#e07a3f", "#f2c14e"], "text": "Couleurs du thème"}),
                );
                for q in 0..2 {
                    let (text, by) = QUOTES[(n * 2 + q) % QUOTES.len()];
                    push("quote", 1060, 460 + q as i64 * 220, 360, json!({"text": text, "by": by}));
                }
                let p = &self.people[n % self.people.len()];
                push(
                    "note",
                    1500,
                    160,
                    280,
                    json!({"text": format!("Ambiance pour {} : garder la lumière froide, le silence.", p.name)}),
                );
                push(
                    "note",
                    1500,
                    420,
                    280,
                    json!({"text": format!("À relire avant le chapitre {}.", 1 + n * 20 % chapters)}),
                );

                let mut links = vec![
                    json!({"kind": "character", "id": p.id}),
                    json!({"kind": "location", "id": self.places[(n * 7) % self.places.len()].1}),
                ];
                if let Some((chapter, ..)) = self.chapter_scenes.get(n * 20 % chapters) {
                    links.push(json!({"kind": "node", "id": chapter}));
                }
                if let Some(note) = self.notes.get(n % self.notes.len().max(1)) {
                    links.push(json!({"kind": "note", "id": note}));
                }
                let w = &self.world[n % self.world.len()];
                links.push(json!({"kind": w.kind, "id": w.id}));

                let data = json!({"version": 1, "items": items, "links": links}).to_string();
                board_service::save_items(pool, &board.id, &data).await?;
            }
        }
        Ok(())
    }
}

/// États d'écriture attribués aux chapitres générés, en rotation.
const WRITING_STATUSES_GEN: [&str; 5] = ["todo", "draft", "revision", "proofread", "corrected"];
