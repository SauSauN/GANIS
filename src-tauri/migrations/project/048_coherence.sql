-- Moteur de cohérence (voir `src/lib/coherence/`) : réglages du projet,
-- en un document JSON comme la trame — signalements ignorés par l'auteur
-- et règles désactivées. L'interface met le document en forme ; Rust
-- vérifie seulement que c'est un objet JSON de taille raisonnable.
CREATE TABLE IF NOT EXISTS coherence_settings (
    id          TEXT PRIMARY KEY CHECK (id = 'default'),
    data        TEXT NOT NULL DEFAULT '',
    updated_at  TEXT NOT NULL
);

INSERT OR IGNORE INTO coherence_settings (id, data, updated_at)
VALUES ('default', '', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
