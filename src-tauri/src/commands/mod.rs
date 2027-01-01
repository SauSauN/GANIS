//! Module des commandes Tauri.
//!
//! Chaque sous-module expose des fonctions `#[tauri::command]` qui sont
//! enregistrées dans `lib.rs`.

pub mod arcs_boards;
pub mod auth;
pub mod backups;
pub mod character_locations;
pub mod characters;
pub mod coherence;
pub mod demo;
pub mod device;
pub mod diagnostics;
pub mod dialogs;
pub mod documents;
pub mod exports;
pub mod ganix;
pub mod ganixpkg;
pub mod glossary;
pub mod history;
pub mod image_frames;
pub mod locations;
pub mod manga;
pub mod notes;
pub mod novel;
pub mod packages;
pub mod plot;
pub mod project_images;
pub mod projects;
pub mod publishing;
pub mod relations;
pub mod series;
pub mod sheets;
pub mod structure;
pub mod structure_links;
pub mod synopsis;
pub mod trash;
pub mod update;
pub mod users;
pub mod window;
pub mod world;
