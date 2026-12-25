-- ============================================================================
-- GANIS — Base de données de l'application
-- Migration 015 : copies dans un dossier externe
-- ============================================================================
-- Réglage propre à chaque compte : le dossier et la clé des copies sont
-- chiffrés avec la clé du compte. Le mot de passe n'est gardé nulle part.
--
-- Pas de clé étrangère, comme `received_documents` : les lignes sont effacées
-- avec le compte et avec le projet par `external_backup_service`.
-- ============================================================================

CREATE TABLE IF NOT EXISTS external_backups (
    user_id         TEXT PRIMARY KEY NOT NULL,
    folder_sealed   TEXT NOT NULL,
    key_sealed      TEXT NOT NULL,
    kdf_salt        TEXT NOT NULL,
    kdf_memory_kib  INTEGER NOT NULL,
    kdf_iterations  INTEGER NOT NULL,
    kdf_parallelism INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS external_backup_projects (
    user_id       TEXT NOT NULL,
    project_id    TEXT NOT NULL,
    -- Dernière copie réussie (RFC 3339).
    last_copy_at  TEXT,
    -- Dernier essai raté, pour ne pas recommencer chaque minute.
    failed_at     TEXT,
    -- Depuis quand une copie attendue n'a pas pu être faite.
    pending_since TEXT,
    PRIMARY KEY (user_id, project_id)
);
