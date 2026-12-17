//! Module des commandes Tauri.
//!
//! Chaque sous-module expose des fonctions `#[tauri::command]` qui sont
//! enregistrées dans `lib.rs`.

pub mod auth;
pub mod backups;
pub mod character_locations;
pub mod characters;
pub mod demo;
pub mod device;
pub mod diagnostics;
pub mod documents;
pub mod exports;
pub mod ganix;
pub mod ganixpkg;
pub mod glossary;
pub mod arcs_boards;
pub mod coherence;
pub mod publishing;
pub mod history;
pub mod image_frames;
pub mod locations;
pub mod notes;
pub mod manga;
pub mod novel;
pub mod packages;
pub mod plot;
pub mod project_images;
pub mod projects;
pub mod relations;
pub mod series;
pub mod sheets;
pub mod structure;
pub mod structure_links;
pub mod synopsis;
pub mod trash;
pub mod users;
pub mod window;
pub mod world;