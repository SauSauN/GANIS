-- Webtoon : longueur visée d'un épisode, en cases (un épisode se compte en
-- cases à faire défiler, pas en pages). NULL : aucun objectif.
ALTER TABLE manga_settings ADD COLUMN episode_panels_target INTEGER;

UPDATE manga_settings SET episode_panels_target = 50 WHERE id = 'default';
