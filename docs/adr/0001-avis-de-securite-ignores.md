# 0001 — Deux avis de sécurité Rust ignorés dans l'audit

- État : acceptée (décembre 2026)
- À revoir : à chaque mise à jour de sqlx ou de SQLCipher

## Contexte

`cargo audit` (job `audit` de `.github/workflows/playwright.yml`) signale deux
avis sans correctif applicable à GANIS :

- **RUSTSEC-2023-0071** (`rsa`, attaque temporelle « Marvin ») : la caisse
  vient du pilote MySQL de sqlx. Elle figure dans `Cargo.lock` mais n'est pas
  compilée : seul SQLite est activé. Aucune version corrigée de `rsa`
  n'existe.
- **RUSTSEC-2026-0459** (`libsqlite3-sys`, SQLite < 3.54) : ne touche qu'un
  programme qui ouvre une base (et son fichier `-wal`) fournie par un tiers.
  Même la dernière version de SQLCipher embarque un SQLite concerné.

## Décision

Les deux avis sont ignorés explicitement (`--ignore`) dans l'audit ; tout
autre avis fait échouer la CI.

## Conséquences

- GANIS ne doit jamais ouvrir directement une base SQLite venue d'ailleurs.
  Un import `.ganix` lit du XML et reconstruit une base neuve ; une copie de
  sécurité restaurée est un fichier écrit et vérifié par GANIS lui-même,
  dans son propre dossier de données (voir ADR 0006).
- Retirer `--ignore RUSTSEC-2026-0459` dès que SQLCipher passe à SQLite 3.54.

## Options écartées

- Passer à sqlx 0.9 : l'avis `rsa` y reste, et l'API impose `AssertSqlSafe`
  sur plus d'une centaine d'appels.
- Désactiver l'audit : on perdrait l'alerte sur les avis suivants.
