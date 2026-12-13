-- Réglages de publication du projet (voir `src/lib/publishing.ts`) : mise
-- en page des exports (police, interligne, en-têtes, page de titre…), en un
-- document JSON enregistré d'un bloc, comme les réglages de cohérence.
-- L'interface le met en forme ; Rust vérifie seulement que c'est un objet
-- JSON de taille raisonnable.
CREATE TABLE IF NOT EXISTS publishing_settings (
    id          TEXT PRIMARY KEY CHECK (id = 'default'),
    data        TEXT NOT NULL DEFAULT '',
    updated_at  TEXT NOT NULL
);

INSERT OR IGNORE INTO publishing_settings (id, data, updated_at)
VALUES ('default', '', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
