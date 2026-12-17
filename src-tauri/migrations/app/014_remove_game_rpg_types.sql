-- ============================================================================
-- GANIS — Base de données de l'application
-- Migration 014 : retrait des types « jeu vidéo » et « jeu de rôle »
-- ============================================================================
-- Ces deux types n'avaient pas d'outils propres : seul leur découpage
-- changeait (Acte › Quête › Mission, Scénario › Session › Rencontre). Leurs
-- projets deviennent des projets libres.
--
-- Le découpage, lui, vit dans la base du projet (chiffrée) : il ne peut pas
-- être changé ici. Le modèle à garder est noté dans
-- `pending_structure_templates` ; il est appliqué à la prochaine ouverture
-- du projet (`project_storage`), puis la ligne est effacée. Les modèles
-- « game » et « rpg » restent proposés comme découpages.
--
-- SQLite ne permet pas de modifier une contrainte CHECK : la table des
-- projets est reconstruite à l'identique, sans ces deux types.
-- ============================================================================

CREATE TABLE IF NOT EXISTS pending_structure_templates (
    project_id  TEXT PRIMARY KEY,
    template    TEXT NOT NULL CHECK (template IN ('game', 'rpg'))
);

INSERT OR REPLACE INTO pending_structure_templates (project_id, template)
SELECT id, project_type
FROM projects
WHERE project_type IN ('game', 'rpg');

CREATE TABLE projects_new (
    id                  TEXT PRIMARY KEY,
    owner_id            TEXT,
    name                TEXT NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    project_type        TEXT NOT NULL
                        CHECK (
                            project_type IN (
                                'manga',
                                'webtoon',
                                'novel',
                                'film',
                                'series',
                                'custom'
                            )
                        ),
    status              TEXT NOT NULL DEFAULT 'preparing'
                        CHECK (
                            status IN (
                                'preparing',
                                'in_progress',
                                'paused',
                                'done'
                            )
                        ),
    is_favorite         INTEGER NOT NULL DEFAULT 0
                        CHECK (is_favorite IN (0, 1)),
    is_archived         INTEGER NOT NULL DEFAULT 0
                        CHECK (is_archived IN (0, 1)),
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    last_opened_at      TEXT,
    db_ready            INTEGER NOT NULL DEFAULT 0,
    name_sealed         TEXT,
    description_sealed  TEXT,
    wrapped_key         TEXT,
    visibility          TEXT NOT NULL DEFAULT 'private'
                        CHECK (visibility IN ('private', 'public')),
    public_key          TEXT,
    deleted_at          TEXT,
    demo_id             TEXT,

    CHECK (
        (visibility = 'private' AND owner_id IS NOT NULL AND public_key IS NULL)
        OR
        (visibility = 'public' AND owner_id IS NULL AND public_key IS NOT NULL)
    ),

    FOREIGN KEY (owner_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

INSERT INTO projects_new (
    id, owner_id, name, description, project_type, status,
    is_favorite, is_archived, created_at, updated_at, last_opened_at,
    db_ready, name_sealed, description_sealed, wrapped_key,
    visibility, public_key, deleted_at, demo_id
)
SELECT
    id, owner_id, name, description,
    CASE WHEN project_type IN ('game', 'rpg') THEN 'custom' ELSE project_type END,
    status,
    is_favorite, is_archived, created_at, updated_at, last_opened_at,
    db_ready, name_sealed, description_sealed, wrapped_key,
    visibility, public_key, deleted_at, demo_id
FROM projects;

DROP TABLE projects;

ALTER TABLE projects_new RENAME TO projects;

CREATE INDEX IF NOT EXISTS idx_projects_owner_id
    ON projects(owner_id);

CREATE INDEX IF NOT EXISTS idx_projects_updated_at
    ON projects(updated_at);

CREATE INDEX IF NOT EXISTS idx_projects_owner_updated
    ON projects(owner_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_projects_owner_last_opened
    ON projects(owner_id, last_opened_at);

CREATE INDEX IF NOT EXISTS idx_projects_visibility
    ON projects(visibility);

CREATE INDEX IF NOT EXISTS idx_projects_deleted_at
    ON projects(deleted_at);

CREATE INDEX IF NOT EXISTS idx_projects_demo_id
    ON projects(demo_id);
