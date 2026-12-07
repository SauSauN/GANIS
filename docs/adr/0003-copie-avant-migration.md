# 0003 — Copie de la base avant chaque migration

- État : acceptée (décembre 2026)
- Code : `backup_service::backup_before_migration`, appelé par
  `db::project_db::open_db`

## Contexte

Une nouvelle version de GANIS met à jour la base des projets (migrations
sqlx) à leur ouverture. Une migration ratée ou boguée peut laisser une base
inutilisable, sans retour possible.

## Décision

À l'ouverture d'une base chiffrée, si des migrations sont en attente, une
copie vérifiée est faite d'abord :
`<date>-avant-migration-v<version appliquée>.db`. Si la copie échoue, la
migration n'est **pas** lancée (erreur `backup.beforeMigrationFailed`) : le
projet reste dans son ancien état.

## Conséquences

- La première ouverture après une mise à jour est un peu plus lente (une
  copie par projet).
- L'interface signale ces copies (« Avant mise à jour ») dans le centre de
  restauration.
- Une base neuve (aucune migration appliquée) n'est pas copiée.

## Options écartées

- Migrations dans une transaction seulement : SQLite ne couvre pas tous les
  cas (certaines opérations sur le schéma), et un bogue logique dans une
  migration réussie n'est pas annulable.
