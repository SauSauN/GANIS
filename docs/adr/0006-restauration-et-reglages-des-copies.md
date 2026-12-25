# 0006 — Restauration des copies et réglages par ordinateur

- État : acceptée (décembre 2026)
- Code : `backup_service::restore_backup`, `project_storage::replace_db_with_copy`,
  `components/project-settings/BackupsSection.tsx`,
  `components/settings/BackupSettingsCard.tsx`

## Contexte

Les copies de l'ADR 0002 n'étaient utiles qu'à la main. Il fallait pouvoir
revenir à une copie depuis GANIS, sans risque de perdre l'état actuel.

## Décision

- Seule une copie **listée** du projet peut être restaurée (pas de chemin
  libre) ; elle doit s'ouvrir avec la clé actuelle (`backup.wrongKey` sinon).
- L'état actuel est d'abord copié : une restauration s'annule en restaurant
  cette copie. Le tri des anciennes copies n'a lieu qu'après, pour ne pas
  effacer celle qu'on restaure.
- Le remplacement passe par `project.db.restoring` puis un échange de
  fichiers ; une restauration interrompue est terminée à l'ouverture suivante.
- L'interface enregistre les brouillons, restaure, puis recrée l'espace de
  travail (le projet est relu de zéro).
- Fréquence des copies automatiques et nombre gardé : réglés **pour tout
  l'ordinateur** (`reglages-copies.json` dans le dossier de données), depuis
  Paramètres › Enregistrement. Un fichier absent ou invalide donne les
  valeurs par défaut (toutes les heures, 10 copies).

## Conséquences

- Réduire le nombre gardé ne supprime les copies en trop qu'à la copie
  suivante de chaque projet.
- Couper les copies régulières garde celles de la déconnexion et d'avant
  migration.

## Options écartées

- Réglages par projet : plus fins, mais compliqués pour un gain faible.
- Dossier de destination externe : voir ADR 0002, puis ADR 0008.
