<p align="center">
  <img src="ganis-icon.png" alt="Logo de GANIS" width="96" />
</p>

<h1 align="center">GANIS</h1>

<p align="center"><strong>Un atelier de bureau pour concevoir des histoires — local, hors ligne, chiffré.</strong></p>

<p align="center">
  <a href=".github/workflows/playwright.yml"><img alt="Workflow de tests" src="https://github.com/SauSauN/GANIS/actions/workflows/playwright.yml/badge.svg" /></a>
  <img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-informational" />
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB" />
</p>

<p align="center"><a href="README.md">English</a> · <b>Français</b></p>

GANIS réunit dans un seul espace de travail tout ce qu'il faut à un auteur ou à un scénariste pour construire une histoire : personnages, lieux, univers, découpage du récit, trames parallèles, notes et documents de travail, tous liés entre eux, jusqu'à une version lisible et exportable de l'œuvre.

C'est une application de bureau construite avec **Tauri 2** (moteur en Rust) et **React 19** (interface en TypeScript). Les projets restent sur l'ordinateur de l'utilisateur, les projets privés sont chiffrés, et l'interface est disponible en **français et en anglais**.

## Sommaire

- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Stack technique](#stack-technique)
- [Architecture](#architecture)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Configuration](#configuration)
- [Utilisation](#utilisation)
- [Tests et qualité](#tests-et-qualité)
- [Compilation des installateurs](#compilation-des-installateurs)
- [Stockage des données](#stockage-des-données)
- [Feuille de route](#feuille-de-route)
- [Contribuer](#contribuer)
- [Dépannage](#dépannage)
- [Licence](#licence)

## Présentation

**Le problème.** Une histoire longue est éparpillée entre plusieurs outils : un traitement de texte pour le texte, des tableurs pour les personnages, des tableaux pour l'intrigue, des dossiers pour les références. Les liens entre eux (qui apparaît où, quelle trame avance dans quel chapitre) sont tenus à la main et finissent par être faux.

**L'approche.** GANIS range tout le projet dans une seule base de données et relie chaque élément : une scène connaît ses personnages et ses lieux, un événement de la trame connaît le chapitre qui le raconte, une fiche de personnage liste ses relations et ses apparitions. Les outils affichés dépendent du type d'œuvre :

| Type de projet | Découpage par défaut | Outils dédiés |
|---|---|---|
| Roman | Parties › chapitres › scènes | Manuscrit |
| Manga / BD | Tomes › chapitres › pages › cases | Scénario manga, chemin de fer |
| Webtoon | Saisons › épisodes › séquences › cases | Scénario manga, bande verticale |
| Film | Actes › séquences › scènes | Scénario |
| Série | Saisons › épisodes › scènes | Scénario par épisode |
| Personnalisé | Parties › sections › éléments (renommables) | Modules communs |

**Pour qui.** Romanciers, scénaristes de BD, de manga et de webtoon, scénaristes de film et de série, et toute personne qui construit un univers de fiction et veut garder son travail privé et hors ligne.

**État.** Version `1.0.0` (`package.json`, `Cargo.toml`, `tauri.conf.json`). L'application est en développement actif ; le schéma de la base évolue par migrations numérotées, qui mettent à jour les projets existants à leur ouverture.

## Fonctionnalités

Cette liste résume ce qui est implémenté. La liste complète et à jour est dans [`FONCTIONNALITES.md`](FONCTIONNALITES.md).

### Comptes, espaces et sécurité

- **Espace public** (sans compte) : projets utilisables par toute personne sur l'ordinateur, non protégés par un mot de passe.
- **Espace privé** (compte local) : projets chiffrés, visibles seulement depuis ce compte. Les deux espaces ne se mélangent jamais.
- Comptes locaux avec mot de passe, **clé de récupération** (6 groupes de 6 caractères), **verrouillage automatique** facultatif après inactivité, et limitation des tentatives de connexion.
- **Clé d'appareil** : la base de l'application est liée à l'ordinateur (DPAPI sous Windows) ; un fichier de secours permet de rouvrir les données sur une autre machine.
- **Récupération du mot de passe par code e-mail**, facultative, via Supabase (voir [Configuration](#configuration)).

### Construction de l'histoire

- **Personnages** : fiches en trois niveaux de détail, portrait et galerie, palette de couleurs, carte *Pouvoirs* facultative, arcs de personnage avec courbe d'évolution.
- **Relations** : 12 types de relations, affichées en graphe, en matrice ou en liste, avec une disposition en arbre généalogique.
- **Lieux** : fiches emboîtées (du continent à la pièce), champs propres à chaque type, liens personnage ↔ lieu avec une période du récit.
- **Modules du monde facultatifs**, activés par projet : Objets, Faune et flore, Factions, Peuples / cultures / religions, Magie et pouvoirs.
- **Découpage** : 1 à 5 niveaux réglables, numérotation automatique, couleur par niveau, liens de chaque élément avec l'univers.
- **Trame** : plateau de trames parallèles, liens de cause à effet, courbe de tension, mystères et indices, modèles de structure (trois actes, voyage du héros, Save the Cat…), frise chronologique avec époques.
- **Cohérence** : compare les fiches, les liens, le découpage et la trame, et signale les contradictions (personnage présent après sa mort, objet détruit réutilisé, indice planté après sa révélation…). Les règles de l'univers définies par l'auteur sont prises en compte. Rien n'est corrigé automatiquement.
- **Notes** : éditeur riche (Tiptap) avec tableaux, encadrés, schémas, mentions des éléments du projet, dossiers, mur de post-it et correction orthographique (Hunspell, français et anglais).
- **Documents** : fichiers rattachés aux éléments du découpage, visionneuse intégrée, modification dans une application externe avec reprise automatique des changements, versions des documents.
- **Galerie et planches d'inspiration** : logo du projet, images de l'univers en dossiers, planches libres (moodboards).

### Outils propres à chaque format

- **Roman** : texte écrit dans chaque scène, objectifs de mots, états de rédaction, point de vue et narration ; manuscrit assemblé, exporté en **Word, PDF, texte et EPUB** ; commentaires de relecture ; objectif de mots par jour ; rechercher et remplacer dans tout le roman ; **import de manuscrit** depuis `.docx`, `.md` ou `.txt` ; dossier éditorial (pitch, résumés court et long).
- **Manga / webtoon** : pages et cases avec cadrage, bulles et onomatopées ; dessins des pages ; **chemin de fer** avec vis-à-vis et alertes de tourné de page ; suivi de fabrication ; exports du scénario et du lettrage ; export des planches en PDF ou ZIP ; bande verticale pour le webtoon.
- **Film / série** : scénario au format standard avec suggestions à la frappe ; numéros de scène verrouillés et révisions en couleur ; dépouillement et plan de travail ; tableau de liège ; temps de parole ; **import Fountain et Final Draft (`.fdx`)** ; export Word, PDF, texte et Fountain ; arcs de la saison et bible pour la série.

### Gestion des projets et sécurité des données

- Tableau de bord avec projets récents, favoris, archives, recherche, duplication et **corbeille des projets (30 jours)**.
- Enregistrement manuel et automatique, **versions automatiques et nommées** avec comparaison et restauration, corbeille des éléments (30 jours), historique des actions (90 jours).
- **Copies de sécurité locales chiffrées** de chaque projet, vérifiées avant d'être gardées, faites régulièrement et avant chaque migration de la base ([ADR 0002](docs/adr/0002-copies-de-securite-chiffrees-locales.md), [ADR 0003](docs/adr/0003-copie-avant-migration.md)).
- **Export / import `.ganix`** : archive ZIP de XML et d'images, pour partager ou déplacer un projet. Elle **n'est pas chiffrée**.
- **Paquets `.ganixpkg`**, de deux sortes : *modèles* (découpage, modèles de fiches, mots du glossaire…, sans aucun contenu de l'histoire) et *données* (fiches de personnages, de lieux et du monde choisies, avec leurs images et leurs liens, à reprendre dans un autre projet). Ils ne sont pas chiffrés.
- **Lecture complète** de l'histoire (`F5`), assemblée dans l'ordre du découpage et exportable.

### Interface

- Barre des modules, panneau latéral et zone centrale, affichés en **onglets** (onglets d'aperçu, épinglage, réordonnancement) ou en **écran unique**, selon un réglage.
- Recherche globale (insensible aux accents et aux majuscules) et palette de commandes (`Ctrl+K`).
- Thèmes clair, sombre et système, thèmes de couleurs intégrés, et éditeur de thème en mode développeur.
- Guide de démarrage, tutoriels par module et aide intégrée (`F1`).
- Vérification des mises à jour facultative (voir [Accès réseau](#accès-réseau)).

### Partiellement implémenté

- **Packages** : seuls les thèmes de couleurs peuvent être créés et importés aujourd'hui. Les packs d'icônes, listes, modèles de fiches, extensions avec code et le partage communautaire sont indiqués comme prévus dans [`FONCTIONNALITES.md`](FONCTIONNALITES.md#23-packages-thèmes-et-mode-développeur).
- **Plateformes** : le code vise Windows, macOS et Linux, mais l'intégration continue ne compile et ne lance l'application que sous Windows. La clé d'appareil utilise DPAPI sous Windows seulement ; ailleurs, elle est enregistrée dans un fichier lisible par le seul utilisateur (droits `0600`).

## Stack technique

| Catégorie | Technologie | Rôle |
|---|---|---|
| Application de bureau | [Tauri 2](https://tauri.app) | Fenêtre native, IPC entre l'interface et Rust, paquets d'installation |
| Plugins Tauri | `opener`, `dialog`, `clipboard-manager`, `single-instance` | Ouverture de fichiers, fenêtres d'enregistrement, presse-papiers natif, instance unique |
| Moteur | Rust (édition 2021), Tokio | Logique métier, validation, accès aux fichiers et aux bases |
| Base de données | SQLite via sqlx 0.8, **SQLCipher** (`libsqlite3-sys` avec SQLCipher et OpenSSL embarqués) | Une base chiffrée par projet, migrations embarquées |
| Cryptographie | `argon2`, `chacha20poly1305`, `zeroize`, `sha2`, DPAPI de Windows | Dérivation des clés, chiffrement des champs, effacement des clés, clé d'appareil |
| Format d'échange | `zip`, `quick-xml` | Archives `.ganix` et `.ganixpkg` |
| Interface | React 19, React Router 7, TypeScript 6 | Écrans et composants |
| État | Zustand 5 | Stores par domaine |
| UI | Tailwind CSS 4, shadcn (Base UI), Lucide | Styles et composants de base |
| Édition et visuels | Tiptap 3, React Flow (`@xyflow/react`), dnd-kit | Texte riche, graphes et plateaux, glisser-déposer |
| Documents | `docx`, `pdfmake`, `mammoth`, `jszip` | Exports Word / PDF, aperçu Word, archives |
| Correction orthographique | `hunspell-asm` | Dictionnaires français et anglais |
| Internationalisation | i18next, react-i18next | Interface en français et en anglais |
| Service facultatif | Supabase (`@supabase/supabase-js`) | Récupération du mot de passe par code e-mail |
| Build | Vite 8 | Serveur de développement (port 1420) et build de l'interface |
| Tests | Vitest 5, Testing Library, Playwright, `cargo test` | Tests unitaires, de composants et de bout en bout |
| Qualité | ESLint 10, Prettier 3, rustfmt, Clippy, `npm audit`, `cargo audit` | Analyse, mise en forme, avis de sécurité des dépendances |
| Partage des types | `ts-rs` | Types TypeScript générés depuis les modèles Rust |

Les versions sont celles déclarées dans [`package.json`](package.json) et [`src-tauri/Cargo.toml`](src-tauri/Cargo.toml).

## Architecture

```mermaid
flowchart TB
    subgraph UI["Interface — WebView (React + TypeScript, src/)"]
        Pages["pages/ — écrans routés"]
        Components["components/ — modules de l'espace de travail"]
        Stores["stores/ — Zustand"]
        Api["lib/api/ — appels invoke() typés"]
        Pages --> Components --> Stores --> Api
    end

    subgraph Core["Moteur — Rust (src-tauri/src/)"]
        Commands["commands/ — couche d'entrée : session et permissions"]
        Services["services/ — logique métier, un service par domaine"]
        Security["security/ — crypto, clé d'appareil, clé de récupération"]
        Db["db/ — connexions et migrations embarquées"]
        Commands --> Services
        Services --> Security
        Services --> Db
    end

    Api -- "IPC Tauri" --> Commands
    Db --> AppDb[("app.db<br/>comptes, verrous de clés, liste des projets")]
    Db --> ProjectDb[("projets/&lt;id&gt;/project.db<br/>une base SQLCipher par projet")]
    Api -. "facultatif, HTTPS" .-> Supabase["Supabase<br/>récupération par e-mail"]
```

### Principes

- **Rust fait autorité.** Permissions, tailles, formats et valeurs des thèmes sont validés en Rust ; les contrôles de l'interface ne servent qu'au confort.
- **Une base par projet.** Chaque projet est isolé dans son propre fichier chiffré, ouvert par `services/project_storage.rs`.
- **Migrations embarquées.** Les fichiers SQL de [`src-tauri/migrations/`](src-tauri/migrations) (`app/` pour la base de l'application, `project/` pour chaque projet) sont compilés dans l'exécutable. Une migration publiée n'est jamais modifiée : on ajoute un nouveau fichier numéroté.
- **Registre des modules.** [`src/components/workspace/modules.ts`](src/components/workspace/modules.ts) décrit les modules et les fonctions de l'espace de travail, lus par la barre des modules, le panneau latéral et les vues.
- **Types générés.** Les types TypeScript des modèles Rust sont générés par `ts-rs` dans `src/types/generated` ([ADR 0005](docs/adr/0005-types-generes-ts-rs.md)).

### Hiérarchie des clés

```text
mot de passe ──(Argon2id)──┐
clé de récupération ───────┼─► verrous ─► clé du compte ─┬─► clé du projet ─► project.db (SQLCipher)
secret e-mail (facult.) ───┘                             └─► champs sensibles de app.db

clé d'appareil (DPAPI sous Windows) ─► app.db (SQLCipher)
```

La clé du compte n'existe qu'en mémoire pendant la session et est effacée à la déconnexion. Les projets publics n'ont pas de propriétaire : leur clé est gardée dans `app.db`, ce qui permet de les ouvrir sans se connecter. Détails dans [`src-tauri/src/security/mod.rs`](src-tauri/src/security/mod.rs) et [`AUDIT_SECURITE.md`](AUDIT_SECURITE.md).

> **Sans le mot de passe, la clé de récupération ou (si elle est activée) la récupération par e-mail, les données privées sont irrécupérables.** Il n'y a pas de porte dérobée.

### Organisation du dépôt

```text
GANIS/
├── src/                      Interface React
│   ├── components/           Modules de l'espace de travail (personnages, trame, notes, roman, manga, série…) et UI
│   ├── i18n/locales/{fr,en}/ Traductions, un fichier JSON par domaine
│   ├── lib/                  Logique pure, exports, client de l'API (lib/api/) et tests unitaires
│   ├── pages/                Écrans routés (accueil, connexion, tableau de bord, espace de travail, paramètres…)
│   ├── stores/               Stores Zustand
│   └── types/generated/      Types générés depuis Rust (ne pas modifier à la main)
├── src-tauri/                Moteur Rust et configuration Tauri
│   ├── src/commands/         Commandes exposées à l'interface
│   ├── src/services/         Logique métier et tests Rust
│   ├── src/security/         Primitives de chiffrement et clés
│   ├── src/db/               Connexions aux bases et migrations
│   ├── migrations/           Schéma SQL (app/ et project/)
│   ├── demo/                 Contenu des projets d'exemple
│   └── tauri.conf.json       Fenêtre, CSP, paquets et associations de fichiers
├── tests/                    Tests de bout en bout Playwright (pilotent la vraie application)
├── supabase/                 Partie serveur facultative de la récupération par e-mail (SQL et guide)
├── docs/                     Décisions d'architecture (ADR) et audits
└── vendor/nanoid-compat/     Paquet de compatibilité local utilisé par les overrides npm
```

## Prérequis

| Outil | Version | Remarques |
|---|---|---|
| [Node.js](https://nodejs.org) et npm | LTS actuelle | La CI utilise `lts/*` ; aucun champ `engines` n'est déclaré |
| [Rust](https://rustup.rs) | Chaîne stable | La CI utilise `dtolnay/rust-toolchain@stable` |
| Dépendances système de Tauri 2 | — | Voir [tauri.app/start/prerequisites](https://tauri.app/start/prerequisites/) (WebView2 sous Windows, WebKitGTK sous Linux, outils en ligne de commande Xcode sous macOS) |
| [Strawberry Perl](https://strawberryperl.com) | — | **Windows seulement** : nécessaire pour compiler l'OpenSSL embarqué utilisé par SQLCipher |

Aucun serveur de base de données n'est nécessaire : SQLite et SQLCipher sont compilés dans l'application. Supabase ne sert qu'à la récupération par e-mail, facultative.

## Installation

```bash
git clone https://github.com/SauSauN/GANIS.git
cd GANIS
npm install
```

Les dépendances Rust sont téléchargées et compilées au premier `npm run tauri dev` ou `npm run tauri build`.

## Configuration

### Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `VITE_SUPABASE_URL` | Non | URL du projet Supabase utilisé pour la récupération par e-mail |
| `VITE_SUPABASE_ANON_KEY` | Non | Clé publique `anon` de ce projet Supabase |
| `GANIS_DATA_DIR` | Non | Utilise un autre dossier de données que celui du système (tests de bout en bout, démonstrations) |

Les deux variables `VITE_SUPABASE_*` se placent dans un fichier `.env` à la racine du dépôt, créé à partir de [`.env.example`](.env.example) :

```bash
cp .env.example .env
```

Sans elles, la récupération par e-mail est cachée et GANIS fonctionne normalement. La clé `anon` est publique par conception ; l'accès est restreint par des règles de sécurité au niveau des lignes (RLS). **Ne mettez jamais la clé `service_role` dans `.env`.** La mise en place de Supabase est décrite dans [`supabase/README.md`](supabase/README.md).

### Fichiers de configuration

| Fichier | Contenu |
|---|---|
| [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json) | Identifiant de l'application (`app.ganis.studio`), fenêtre, politique de sécurité du contenu (CSP), cibles des paquets, associations des fichiers `.ganix` / `.ganixpkg` |
| [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json) | Permissions Tauri accordées à l'interface |
| [`vite.config.ts`](vite.config.ts) | Serveur de développement sur le port 1420 (`strictPort`), alias `@/`, périmètre de Vitest |
| [`src-tauri/.cargo/config.toml`](src-tauri/.cargo/config.toml) | Dossier de sortie des types générés par `ts-rs` |

### Accès réseau

GANIS fonctionne hors ligne. La politique de sécurité du contenu n'autorise que deux hôtes extérieurs, tous deux facultatifs :

- `*.supabase.co`, pour la récupération par e-mail, quand elle est configurée et activée ;
- `api.github.com`, pour lire le numéro de la dernière version publiée de ce dépôt quand l'utilisateur vérifie les mises à jour (à la main, ou au démarrage si c'est activé ; désactivé par défaut). Rien n'est téléchargé ni installé automatiquement.

## Utilisation

### Lancement en développement

```bash
npm run tauri dev
```

Cette commande démarre Vite (`beforeDevCommand`), compile la partie Rust et ouvre la fenêtre de GANIS. Le premier lancement prend plusieurs minutes, car SQLCipher et OpenSSL sont compilés ; les suivants sont incrémentaux. Au premier lancement, GANIS ouvre l'écran de configuration pour créer le premier compte ; on peut aussi continuer dans l'espace public.

> `npm run dev` seul sert l'interface sur `http://localhost:1420` **sans** les commandes Rust : comptes, projets et base de données n'y fonctionnent pas.

### Projets d'exemple

Cinq projets d'exemple (roman, manga, film, série, webtoon) peuvent être générés dans le dossier de données. Fermez d'abord GANIS, puis lancez l'une de ces commandes :

```bash
npm run seed:roman
npm run seed:manga
npm run seed:film
npm run seed:serie
npm run seed:webtoon
npm run seed:all          # les cinq, l'un après l'autre
npm run seed:roman-geant  # un très long roman, pour tester les performances
```

Ces scripts lancent des tests Rust marqués `ignored` (voir [`src-tauri/src/seed_demo.rs`](src-tauri/src/seed_demo.rs)) ; leur contenu se trouve dans [`src-tauri/demo/`](src-tauri/demo).

### Scripts disponibles

| Commande | Rôle |
|---|---|
| `npm run tauri dev` | Application complète en développement |
| `npm run tauri build` | Build de production et installateurs |
| `npm run dev` | Interface seule, sur le port 1420 |
| `npm run build` | Vérification TypeScript (`tsc`) puis build Vite dans `dist/` |
| `npm run preview` | Aperçu du build de l'interface |
| `npm test` | Tests unitaires et de composants (Vitest, `src/**/*.test.{ts,tsx}`) |
| `npm run test:e2e` | Tests de bout en bout (Playwright) |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier sur `src` et `tests` |
| `npm run types` | Régénère les types TypeScript depuis les modèles Rust |
| `npm run seed:*` | Génère les projets d'exemple (voir plus haut) |

## Tests et qualité

| Suite | Commande | Périmètre |
|---|---|---|
| Rust | `cd src-tauri && cargo test --lib` | Services sur des bases en mémoire, chiffrement, migrations, limitation des connexions, export et import `.ganix`, contenu des exemples |
| Interface | `npm test` | Logique pure de `src/lib/` et une partie des composants |
| Bout en bout | `npm run test:e2e` | La vraie application : premier lancement, comptes et espaces, modules, persistance après redémarrage, une capture de référence |

**Prérequis des tests de bout en bout.** Les tests pilotent `src-tauri/target/debug/ganis.exe` par le port de débogage de WebView2 ([`tests/ganis-app.ts`](tests/ganis-app.ts)) : ils ne tournent donc pour l'instant **que sous Windows**. Compilez d'abord l'exécutable de débogage :

```bash
cd src-tauri && cargo build
cd .. && npm run test:e2e
```

Chaque lancement utilise un dossier de données temporaire (`GANIS_DATA_DIR`) : les comptes et projets de l'utilisateur ne sont pas touchés. Le serveur Vite est lancé ou réutilisé par [`playwright.config.ts`](playwright.config.ts). Après un échec, `npx playwright show-report` ouvre le rapport HTML.

**Intégration continue.** [`.github/workflows/playwright.yml`](.github/workflows/playwright.yml) s'exécute à chaque push et pull request vers `main` / `master` :

| Job | Machine | Vérifications |
|---|---|---|
| `audit` | Ubuntu | `npm audit --audit-level=high`, `cargo audit` (deux avis ignorés, voir [ADR 0001](docs/adr/0001-avis-de-securite-ignores.md)) |
| `ui` | Ubuntu | `tsc --noEmit`, ESLint, vérification Prettier, Vitest |
| `desktop` | Windows | `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test --lib`, types générés à jour, build de débogage, Playwright |

## Compilation des installateurs

```bash
npm run tauri build
```

Les paquets sont écrits dans `src-tauri/target/release/bundle/`. `tauri.conf.json` indique `"targets": "all"` : les formats sont ceux que Tauri produit pour le système hôte (par exemple `.msi` et `.exe` sous Windows). Le profil `release` active LTO, `strip` et `panic = "abort"`. Le dépôt ne définit aucune chaîne de publication ni de signature du code.

## Stockage des données

GANIS range ses données dans le dossier de données d'application du système, sous l'identifiant `app.ganis.studio` (par exemple `%APPDATA%\app.ganis.studio\` sous Windows), sauf si `GANIS_DATA_DIR` est défini.

```text
app.ganis.studio/
├── app.db                  comptes, verrous de clés, liste des projets (chiffrée par la clé d'appareil)
├── device.key              clé d'appareil (enfermée par DPAPI sous Windows)
├── projets/<id>/project.db une base chiffrée par projet
├── copies-de-securite/     copies de sécurité chiffrées et vérifiées de chaque projet
├── open-documents/         copies temporaires des documents ouverts dans une autre application
├── staging/                zone d'attente des imports .ganix
└── tmp/                    fichiers de travail (exports en cours)
```

Les journaux vont dans le dossier de journaux de l'application fourni par le système.

Le format d'échange `.ganix` est une archive ZIP qui contient `manifest.xml`, `checksums.xml`, `project.xml` et un dossier `assets/` ; elle ne contient jamais de base de données ni de données de compte. Un import reconstruit une base neuve par les migrations de GANIS, après avoir vérifié les chemins, les empreintes et le type réel des images.

## Feuille de route

Les seuls éléments prévus documentés dans le dépôt concernent les packages : packs d'icônes, listes, modèles de fiches, extensions avec code et partage communautaire ([`FONCTIONNALITES.md` §23](FONCTIONNALITES.md#23-packages-thèmes-et-mode-développeur)). Les décisions d'architecture sont consignées dans [`docs/adr/`](docs/adr/README.md).

## Contribuer

Le dépôt n'a pas de fichier `CONTRIBUTING` ; les conventions ci-dessous sont celles suivies dans le code.

- **Langue** : commentaires, messages de commit et documentation interne en français ; identifiants en anglais.
- **TypeScript** : mode `strict` ; imports depuis `src/` par l'alias `@/` ; lancer `npm run lint` et `npm run format:check`.
- **Rust** : lancer `cargo fmt` et `cargo clippy` (la CI échoue au moindre avertissement). Les commandes restent minces ; la logique va dans `services/`, avec ses tests.
- **Base de données** : tout changement de schéma passe par une nouvelle migration numérotée dans `src-tauri/migrations/app/` ou `src-tauri/migrations/project/`.
- **Sécurité** : valider en Rust, ne jamais journaliser de mot de passe ni de contenu d'histoire, ne jamais écrire une clé en clair.
- **Textes** : ajouter chaque nouvelle clé dans `src/i18n/locales/fr/` et dans `src/i18n/locales/en/`.
- **Décisions** : consigner une décision que le code n'explique pas dans un nouvel ADR de [`docs/adr/`](docs/adr/README.md).

### Ajouter une commande Rust

1. Écrire la logique dans `src-tauri/src/services/<domaine>_service.rs`, avec ses tests.
2. L'exposer dans `src-tauri/src/commands/<domaine>.rs`.
3. L'enregistrer dans `tauri::generate_handler!` de [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs).
4. Ajouter l'appel typé dans `src/lib/api/<domaine>.ts` et l'exporter depuis [`src/lib/api/index.ts`](src/lib/api/index.ts).
5. Si un modèle Rust a changé, lancer `npm run types`.

## Dépannage

| Problème | Solution |
|---|---|
| La compilation d'OpenSSL échoue sous Windows | Installer Strawberry Perl, ouvrir un nouveau terminal, relancer |
| `Port 1420 is already in use` | Un autre serveur Vite tourne ; l'arrêter (`strictPort` est activé) |
| L'interface s'ouvre mais rien ne fonctionne | Vous avez lancé `npm run dev` ; utilisez `npm run tauri dev` |
| Une nouvelle migration n'est pas prise en compte | `cd src-tauri && cargo clean -p ganis`, puis recompiler |
| La CI signale des types générés pas à jour | Lancer `npm run types` et committer `src/types/generated` |
| `src-tauri/target` prend beaucoup de place | `cd src-tauri && cargo clean` (la compilation suivante sera plus lente) |

## Licence

Le dépôt ne contient pas de fichier de licence pour GANIS, et aucune licence n'est déclarée dans `package.json` ni dans `Cargo.toml`. Tant qu'il n'y en a pas, aucun droit d'utilisation n'est accordé au-delà de ceux prévus par la loi.

Les ressources tierces livrées avec l'application gardent leur propre licence :

- Dictionnaire orthographique français : [MPL 2.0](src/assets/dictionaries/LICENSE-fr.txt).
- Dictionnaire orthographique anglais : [licence SCOWL](src/assets/dictionaries/LICENSE-en.txt).
- Dépendances npm et Cargo : voir [`package-lock.json`](package-lock.json) et [`src-tauri/Cargo.lock`](src-tauri/Cargo.lock).
