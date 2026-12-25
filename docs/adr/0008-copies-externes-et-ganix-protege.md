# 0008 — Copies externes et `.ganix` protégé par mot de passe

- État : acceptée (décembre 2026)
- Code : `src-tauri/src/services/ganix_service/protected.rs`,
  `src-tauri/src/services/external_backup_service.rs`,
  `components/settings/ExternalBackupCard.tsx`,
  `components/projects/GanixExportDialog.tsx`

## Contexte

Les copies de l'ADR 0002 sont sur le même disque que les projets, et ne
s'ouvrent que sur cet ordinateur : une panne ou un vol emporte tout. Le
`.ganix`, lui, s'ouvre partout mais était toujours en clair.

## Décision

- **Un `.ganix` peut être protégé.** L'archive entière est chiffrée : clé
  tirée du mot de passe par Argon2id, blocs de 64 Ko scellés par
  XChaCha20-Poly1305 en flux. Un fichier modifié, coupé ou réordonné est
  refusé ; un mauvais mot de passe se distingue d'un fichier abîmé.
- L'export sans mot de passe reste possible, et son format ne change pas.
- **Les copies externes sont des `.ganix` protégés**, relus en entier avant
  d'être gardés, dans le sous-dossier `Copies GANIS` du dossier choisi.
- Copie automatique : projets ouverts qui ont changé, une fois par jour ;
  5 copies gardées par projet. « Copier maintenant » : tous les projets.
- **Réglage par compte** : la clé est enfermée par la clé du compte, le mot
  de passe n'est gardé nulle part.
- Seuls les fichiers écrits avec la clé actuelle (même sel dans l'en-tête)
  sont triés. Tout autre fichier du dossier est laissé en place.
- Sous-dossier absent (clé débranchée, autre clé sur la même lettre) : rien
  n'est écrit, la copie attend ; rappel après 7 jours.

## Conséquences

- Mot de passe oublié : les fichiers sont définitivement illisibles.
- Le nom du projet est visible dans le nom du fichier.
- Un projet supprimé garde ses copies externes ; changer de mot de passe ne
  change pas celles déjà faites, qui ne sont plus triées.
- Les projets publics ne sont copiés que si un compte est connecté.
- Pendant l'export, l'archive en clair existe un instant dans le dossier de
  travail de GANIS (`tmp`), jamais à côté de la destination. Un reste après
  un arrêt brutal est effacé au démarrage.
- Une version plus ancienne de GANIS annonce un fichier protégé comme abîmé.

## Options écartées

- Recopier les copies locales : illisibles ailleurs (ADR 0002).
- Mot de passe du ZIP : chiffrement ancien ou mal pris en charge, et noms
  des fichiers visibles.
- Un réglage pour tout l'ordinateur : une autre personne pourrait lire les
  projets privés avec son propre mot de passe.
