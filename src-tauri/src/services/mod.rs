//! Module des services métier.
//!
//! Les services contiennent la logique applicative utilisée par
//! les commandes Tauri.

pub mod app_backup_service;
pub mod auth_service;
pub mod backup_service;
pub mod board_service;
pub mod character_arc_service;
pub mod character_location_service;
pub mod character_service;
pub mod coherence_service;
pub mod demo_service;
pub mod diagnostics_service;
pub mod document_service;
pub mod external_backup_service;
pub mod ganix_service;
pub mod glossary_service;
pub mod history_service;
pub mod image_frame_service;
pub mod keyring_service;
pub mod location_service;
pub mod login_throttle;
pub mod manga_production_service;
pub mod manga_service;
pub mod nesting;
pub mod note_service;
pub mod novel_import_service;
pub mod novel_replace_service;
pub mod novel_service;
pub mod package_service;
pub mod plot_service;
pub mod project_image_service;
pub mod project_service;
pub mod project_storage;
pub mod publishing_service;
pub mod received_documents;
pub mod relation_service;
pub mod search_service;
pub mod series_service;
pub mod session_service;
pub mod sheet_display_service;
pub mod sheet_fields;
pub mod stored_json;
pub mod structure_link_service;
pub mod structure_service;
pub mod synopsis_service;
pub mod system_note_service;
pub mod trash_service;
pub mod update_service;
pub mod user_service;
pub mod world_link_service;
pub mod world_service;

#[cfg(test)]
mod concurrent_writes_tests;
#[cfg(test)]
mod encryption_tests;
#[cfg(test)]
mod unreadable_settings_tests;
#[cfg(test)]
mod unreadable_sheets_tests;
