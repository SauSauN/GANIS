<p align="center">
  <img src="ganis-icon.png" alt="GANIS logo" width="96" />
</p>

<h1 align="center">GANIS</h1>

<p align="center"><strong>A desktop studio for designing stories — local-first, offline, encrypted.</strong></p>

<p align="center">
  <a href=".github/workflows/playwright.yml"><img alt="Tests workflow" src="https://github.com/SauSauN/GANIS/actions/workflows/playwright.yml/badge.svg" /></a>
  <img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-informational" />
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB" />
</p>

<p align="center"><b>English</b> · <a href="README.fr.md">Français</a></p>

GANIS gathers everything an author or screenwriter needs to build a story in one workspace: characters, places, world-building, the story outline, parallel plotlines, notes and working documents, all linked to one another, up to a readable and exportable version of the work.

It is a desktop application built with **Tauri 2** (Rust back end) and **React 19** (TypeScript interface). Projects stay on the user's computer, private projects are encrypted, and the interface is available in **French and English**.

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [Tests and quality](#tests-and-quality)
- [Building installers](#building-installers)
- [Data storage](#data-storage)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Troubleshooting](#troubleshooting)
- [Licence](#licence)

## Overview

**The problem.** A long-form story is spread over many tools: a word processor for the text, spreadsheets for characters, boards for the plot, folders for references. Links between them (who appears where, which plotline advances in which chapter) are kept by hand and drift out of date.

**The approach.** GANIS stores the whole project in one database and links every element: a scene knows its characters and places, a plot event knows the chapter that tells it, a character sheet lists its relationships and appearances. The tools shown depend on the kind of work:

| Project type | Default outline | Dedicated tools |
|---|---|---|
| Novel | Parts › chapters › scenes | Manuscript |
| Manga / comic | Volumes › chapters › pages › panels | Manga script, flatplan |
| Webtoon | Seasons › episodes › sequences › panels | Manga script, vertical strip |
| Film | Acts › sequences › scenes | Screenplay |
| Series | Seasons › episodes › scenes | Screenplay per episode |
| Custom | Parts › sections › items (renamable) | Common modules |

**Intended users.** Novelists, comic and webtoon writers, screenwriters, and anyone building a fictional world who wants to keep their work private and offline.

**Status.** Version `1.0.0` (`package.json`, `Cargo.toml`, `tauri.conf.json`). The application is under active development; the database schema evolves through numbered migrations that upgrade existing projects on opening.

## Features

The list below summarises what is implemented. The exhaustive, up-to-date list (in French) is in [`FONCTIONNALITES.md`](FONCTIONNALITES.md).

### Accounts, spaces and security

- **Public space** (no account): projects usable by anyone on the computer, not protected by a password.
- **Private space** (local account): projects encrypted and visible only from that account. The two spaces are never mixed.
- Local accounts with password, **recovery key** (6 groups of 6 characters), optional **automatic lock** after inactivity, and sign-in throttling.
- **Device key**: the application database is bound to the computer (DPAPI on Windows); a device recovery file can be saved to reopen the data on another machine.
- Optional **password recovery by e-mail code**, through Supabase (see [Configuration](#configuration)).

### Story building

- **Characters**: sheets with three levels of detail, portrait and gallery, colour palette, optional *Powers* card, character arcs with an evolution curve.
- **Relationships**: 12 typed relationships, displayed as a graph, matrix or list, with a family-tree layout.
- **Places**: nested sheets (continent to room), type-specific fields, character ↔ place links with a story period.
- **Optional world modules**, enabled per project: Items, Flora and fauna, Factions, Peoples / cultures / religions, Magic and powers.
- **Outline**: 1 to 5 configurable levels, automatic numbering, colour per level, links from each element to the world.
- **Plot**: a board of parallel plotlines, cause-and-effect links, tension curve, mysteries and clues, structure templates (three acts, hero's journey, Save the Cat…), a chronological timeline with eras.
- **Coherence check**: compares sheets, links, outline and plot, and reports contradictions (a character present after their death, a destroyed item reused, a clue planted after its reveal…). User-defined world rules are supported. Nothing is corrected automatically.
- **Notes**: a rich-text editor (Tiptap) with tables, callouts, diagrams, mentions of project elements, folders, a sticky-note wall and spell checking (Hunspell, French and English).
- **Documents**: files attached to outline elements, built-in viewer, editing in an external application with automatic pick-up of changes, document versions.
- **Gallery and inspiration boards**: project logo, world images in folders, free-form mood boards.

### Format-specific tools

- **Novel**: text written in each scene, word goals, writing states, point of view and narration; the assembled manuscript with export to **Word, PDF, plain text and EPUB**; review comments; daily writing goal; project-wide find and replace; **manuscript import** from `.docx`, `.md` or `.txt`; editorial file (pitch, short and long summaries).
- **Manga / webtoon**: pages and panels with framing, balloons and sound effects; page artwork; **flatplan** with spreads and page-turn warnings; production tracking; script and lettering exports; artwork export as PDF or ZIP; vertical strip export for webtoons.
- **Film / series**: screenplay in standard format with autocomplete; locked scene numbers and coloured revisions; breakdown sheets and shooting schedule; cork board; speaking-time statistics; **Fountain and Final Draft (`.fdx`) import**; export to Word, PDF, text and Fountain; season arcs and series bible for series.

### Project management and data safety

- Dashboard with recent projects, favourites, archives, search, duplication and a **30-day project trash**.
- Manual and automatic saving, **automatic and named versions** with comparison and restore, item trash (30 days), activity history (90 days).
- **Encrypted local backups** of each project, verified before being kept, taken regularly and before every database migration ([ADR 0002](docs/adr/0002-copies-de-securite-chiffrees-locales.md), [ADR 0003](docs/adr/0003-copie-avant-migration.md)).
- **`.ganix` export / import**: a ZIP archive of XML and images for sharing or moving a project. It is **not encrypted**.
- **`.ganixpkg` packages**, of two kinds: *templates* (outline, sheet templates, glossary terms… without any story content) and *data* (chosen character, place and world sheets, with their images and mutual links, to reuse in another project). They are not encrypted.
- Full-story **reading mode** (`F5`), compiled in outline order, exportable.

### Interface

- Activity bar, side panel and central area, shown either as **tabs** (preview tabs, pinning, reordering) or as a **single screen**, depending on a setting.
- Global search (case- and accent-insensitive) and command palette (`Ctrl+K`).
- Light, dark and system themes, built-in colour themes, and a theme editor in developer mode.
- Getting-started guide, per-module tutorials and an in-app help centre (`F1`).
- Optional update check (see [Network access](#network-access)).

### Partially implemented

- **Packages**: only colour themes can be created and imported today. Icon packs, lists, sheet templates, code extensions and community sharing are listed as planned in [`FONCTIONNALITES.md`](FONCTIONNALITES.md#23-packages-thèmes-et-mode-développeur).
- **Platforms**: the code targets Windows, macOS and Linux, but continuous integration only builds and runs the application on Windows. The device key uses DPAPI on Windows only; elsewhere it is stored as a user-readable file (`0600` permissions).

## Tech stack

| Category | Technology | Role |
|---|---|---|
| Desktop shell | [Tauri 2](https://tauri.app) | Native window, IPC between the interface and Rust, bundling |
| Tauri plugins | `opener`, `dialog`, `clipboard-manager`, `single-instance` | Opening files, save dialogs, native clipboard, single running instance |
| Back end | Rust (edition 2021), Tokio | Business logic, validation, file and database access |
| Database | SQLite via sqlx 0.8, **SQLCipher** (`libsqlite3-sys` with bundled SQLCipher and vendored OpenSSL) | One encrypted database per project, embedded migrations |
| Cryptography | `argon2`, `chacha20poly1305`, `zeroize`, `sha2`, Windows DPAPI | Key derivation, field encryption, key wiping, device key |
| Exchange format | `zip`, `quick-xml` | `.ganix` and `.ganixpkg` archives |
| Interface | React 19, React Router 7, TypeScript 6 | Screens and components |
| State | Zustand 5 | Stores per domain |
| UI | Tailwind CSS 4, shadcn (Base UI), Lucide | Styling and base components |
| Editing and visuals | Tiptap 3, React Flow (`@xyflow/react`), dnd-kit | Rich text, graphs and boards, drag and drop |
| Documents | `docx`, `pdfmake`, `mammoth`, `jszip` | Word / PDF exports, Word preview, archives |
| Spell checking | `hunspell-asm` | French and English dictionaries |
| Internationalisation | i18next, react-i18next | French and English interface |
| Optional service | Supabase (`@supabase/supabase-js`) | Password recovery by e-mail code |
| Build | Vite 8 | Dev server (port 1420) and interface build |
| Tests | Vitest 5, Testing Library, Playwright, `cargo test` | Unit, component and end-to-end tests |
| Quality | ESLint 10, Prettier 3, rustfmt, Clippy, `npm audit`, `cargo audit` | Linting, formatting, dependency advisories |
| Type sharing | `ts-rs` | TypeScript types generated from Rust models |

Versions are those declared in [`package.json`](package.json) and [`src-tauri/Cargo.toml`](src-tauri/Cargo.toml).

## Architecture

```mermaid
flowchart TB
    subgraph UI["Interface — WebView (React + TypeScript, src/)"]
        Pages["pages/ — routed screens"]
        Components["components/ — workspace modules"]
        Stores["stores/ — Zustand"]
        Api["lib/api/ — typed invoke() calls"]
        Pages --> Components --> Stores --> Api
    end

    subgraph Core["Back end — Rust (src-tauri/src/)"]
        Commands["commands/ — thin entry layer: session and permission checks"]
        Services["services/ — business logic, one service per domain"]
        Security["security/ — crypto, device key, recovery key"]
        Db["db/ — pools and embedded migrations"]
        Commands --> Services
        Services --> Security
        Services --> Db
    end

    Api -- "Tauri IPC" --> Commands
    Db --> AppDb[("app.db<br/>accounts, key slots, project list")]
    Db --> ProjectDb[("projets/&lt;id&gt;/project.db<br/>one SQLCipher database per project")]
    Api -. "optional, HTTPS" .-> Supabase["Supabase<br/>e-mail recovery"]
```

### Principles

- **Rust is the authority.** Permissions, sizes, formats and theme values are validated in Rust; checks in the interface are for convenience only.
- **One database per project.** Each project is isolated in its own encrypted file, opened through `services/project_storage.rs`.
- **Embedded migrations.** SQL files in [`src-tauri/migrations/`](src-tauri/migrations) (`app/` for the application database, `project/` for each project) are compiled into the binary. A published migration is never modified: a new numbered file is added instead.
- **Module registry.** [`src/components/workspace/modules.ts`](src/components/workspace/modules.ts) describes the workspace modules and features read by the activity bar, the side panel and the views.
- **Generated types.** TypeScript types for Rust models are generated by `ts-rs` into `src/types/generated` ([ADR 0005](docs/adr/0005-types-generes-ts-rs.md)).

### Key hierarchy

```text
password ──(Argon2id)──┐
recovery key ──────────┼─► key slots ─► account key ─┬─► project key ─► project.db (SQLCipher)
e-mail secret (opt.) ──┘                             └─► sensitive fields of app.db

device key (DPAPI on Windows) ─► app.db (SQLCipher)
```

The account key exists only in memory during a session and is wiped on sign-out. Public projects have no owner: their key is stored in `app.db`, so they can be opened without signing in. See [`src-tauri/src/security/mod.rs`](src-tauri/src/security/mod.rs) and [`AUDIT_SECURITE.md`](AUDIT_SECURITE.md) for details.

> **Without the password, the recovery key or (if enabled) the e-mail recovery, private data cannot be recovered.** There is no back door.

### Repository layout

```text
GANIS/
├── src/                      React interface
│   ├── components/           Workspace modules (characters, plot, notes, novel, manga, series…) and UI
│   ├── i18n/locales/{fr,en}/ Translations, one JSON file per domain
│   ├── lib/                  Pure logic, exports, API client (lib/api/) and unit tests
│   ├── pages/                Routed screens (Welcome, Login, Dashboard, Workspace, Settings…)
│   ├── stores/               Zustand stores
│   └── types/generated/      Types generated from Rust (do not edit by hand)
├── src-tauri/                Rust back end and Tauri configuration
│   ├── src/commands/         Commands exposed to the interface
│   ├── src/services/         Business logic and Rust tests
│   ├── src/security/         Encryption primitives and keys
│   ├── src/db/               Database connections and migrations
│   ├── migrations/           SQL schema (app/ and project/)
│   ├── demo/                 Content of the demo projects
│   └── tauri.conf.json       Window, CSP, bundle and file associations
├── tests/                    Playwright end-to-end tests (drive the real application)
├── supabase/                 Optional e-mail recovery back end (SQL and setup guide)
├── docs/                     Architecture decision records and audits
└── vendor/nanoid-compat/     Local compatibility package used by npm overrides
```

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| [Node.js](https://nodejs.org) and npm | Current LTS | CI uses `lts/*`; no `engines` field is declared |
| [Rust](https://rustup.rs) | Stable toolchain | CI uses `dtolnay/rust-toolchain@stable` |
| Tauri 2 system dependencies | — | See [tauri.app/start/prerequisites](https://tauri.app/start/prerequisites/) (WebView2 on Windows, WebKitGTK on Linux, Xcode command-line tools on macOS) |
| [Strawberry Perl](https://strawberryperl.com) | — | **Windows only**: required to compile the vendored OpenSSL used by SQLCipher |

No database server is needed: SQLite and SQLCipher are compiled into the application. Supabase is only needed for the optional e-mail recovery.

## Installation

```bash
git clone https://github.com/SauSauN/GANIS.git
cd GANIS
npm install
```

The Rust dependencies are fetched and compiled on the first `npm run tauri dev` or `npm run tauri build`.

## Configuration

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | No | URL of the Supabase project used for e-mail recovery |
| `VITE_SUPABASE_ANON_KEY` | No | Public `anon` key of that Supabase project |
| `GANIS_DATA_DIR` | No | Uses another data folder instead of the system one (end-to-end tests, demos) |

The two `VITE_SUPABASE_*` variables go in a `.env` file at the repository root, created from [`.env.example`](.env.example):

```bash
cp .env.example .env
```

Without them, the e-mail recovery feature is hidden and GANIS works normally. The `anon` key is public by design; access is restricted by row-level security rules. **Never put the `service_role` key in `.env`.** The Supabase setup is described in [`supabase/README.md`](supabase/README.md) (in French).

### Configuration files

| File | Content |
|---|---|
| [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json) | Application identifier (`app.ganis.studio`), window, Content Security Policy, bundle targets, `.ganix` / `.ganixpkg` file associations |
| [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json) | Tauri permissions granted to the interface |
| [`vite.config.ts`](vite.config.ts) | Dev server on port 1420 (`strictPort`), `@/` alias, Vitest scope |
| [`src-tauri/.cargo/config.toml`](src-tauri/.cargo/config.toml) | Output folder of the `ts-rs` generated types |

### Network access

GANIS works offline. The Content Security Policy only allows two outside hosts, both optional:

- `*.supabase.co`, for e-mail recovery when it is configured and enabled;
- `api.github.com`, to read the latest release number of this repository when the user checks for updates (manually, or at start-up if enabled; off by default). Nothing is downloaded or installed automatically.

## Usage

### Running in development

```bash
npm run tauri dev
```

This starts Vite (`beforeDevCommand`), compiles the Rust side and opens the GANIS window. The first run takes several minutes because SQLCipher and OpenSSL are compiled; later runs are incremental. On first launch, GANIS opens the setup screen to create the first account, or the user can continue in the public space.

> `npm run dev` alone serves the interface on `http://localhost:1420` **without** the Rust commands: accounts, projects and the database do not work there.

### Demo projects

Five example projects (novel, manga, film, series, webtoon) can be generated into the data folder. Close GANIS first, then run one of:

```bash
npm run seed:roman
npm run seed:manga
npm run seed:film
npm run seed:serie
npm run seed:webtoon
npm run seed:all          # all five, one after the other
npm run seed:roman-geant  # a large novel, for performance testing
```

These scripts run Rust tests marked `ignored` (see [`src-tauri/src/seed_demo.rs`](src-tauri/src/seed_demo.rs)); their content lives in [`src-tauri/demo/`](src-tauri/demo).

### Available scripts

| Command | Purpose |
|---|---|
| `npm run tauri dev` | Full application in development |
| `npm run tauri build` | Production build and installers |
| `npm run dev` | Interface only, on port 1420 |
| `npm run build` | TypeScript check (`tsc`) then Vite build into `dist/` |
| `npm run preview` | Preview of the interface build |
| `npm test` | Unit and component tests (Vitest, `src/**/*.test.{ts,tsx}`) |
| `npm run test:e2e` | End-to-end tests (Playwright) |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier on `src` and `tests` |
| `npm run types` | Regenerate the TypeScript types from Rust models |
| `npm run seed:*` | Generate demo projects (see above) |

## Tests and quality

| Suite | Command | Scope |
|---|---|---|
| Rust | `cd src-tauri && cargo test --lib` | Services on in-memory databases, encryption, migrations, sign-in throttling, `.ganix` export and import, demo content |
| Interface | `npm test` | Pure logic in `src/lib/` and selected components |
| End-to-end | `npm run test:e2e` | The real application: first launch, accounts and spaces, modules, persistence after restart, a visual snapshot |

**End-to-end prerequisites.** The tests drive `src-tauri/target/debug/ganis.exe` through WebView2's debugging port ([`tests/ganis-app.ts`](tests/ganis-app.ts)), so they currently run **on Windows only**. Build the debug executable first:

```bash
cd src-tauri && cargo build
cd .. && npm run test:e2e
```

Each run uses a temporary data folder (`GANIS_DATA_DIR`), so the user's own accounts and projects are not touched. The Vite server is started or reused by [`playwright.config.ts`](playwright.config.ts). After a failure, `npx playwright show-report` opens the HTML report.

**Continuous integration.** [`.github/workflows/playwright.yml`](.github/workflows/playwright.yml) runs on pushes and pull requests to `main` / `master`:

| Job | Runner | Checks |
|---|---|---|
| `audit` | Ubuntu | `npm audit --audit-level=high`, `cargo audit` (two advisories ignored, see [ADR 0001](docs/adr/0001-avis-de-securite-ignores.md)) |
| `ui` | Ubuntu | `tsc --noEmit`, ESLint, Prettier check, Vitest |
| `desktop` | Windows | `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test --lib`, generated types up to date, debug build, Playwright |

## Building installers

```bash
npm run tauri build
```

Bundles are written to `src-tauri/target/release/bundle/`. `tauri.conf.json` sets `"targets": "all"`, so the formats are those Tauri produces for the host system (for example `.msi` and `.exe` on Windows). The release profile enables LTO, `strip` and `panic = "abort"`. No release or code-signing pipeline is defined in the repository.

## Data storage

GANIS stores its data in the system application-data folder under the identifier `app.ganis.studio` (for example `%APPDATA%\app.ganis.studio\` on Windows), unless `GANIS_DATA_DIR` is set.

```text
app.ganis.studio/
├── app.db                  accounts, key slots, project list (encrypted with the device key)
├── device.key              device key (sealed with DPAPI on Windows)
├── projets/<id>/project.db one encrypted database per project
├── copies-de-securite/     verified, encrypted backups of each project
├── open-documents/         temporary copies of documents opened externally
├── staging/                staging area for .ganix imports
└── tmp/                    working files (exports in progress)
```

Folder names on disk are in French (`projets` = projects, `copies-de-securite` = backups). Logs go to the system log folder of the application.

The `.ganix` exchange format is a ZIP archive containing `manifest.xml`, `checksums.xml`, `project.xml` and an `assets/` folder; it never contains a database or account data. Imports rebuild a fresh database through GANIS's own migrations after validating paths, hashes and image types.

## Roadmap

The only planned items documented in the repository concern packages: icon packs, lists, sheet templates, code extensions and community sharing ([`FONCTIONNALITES.md` §23](FONCTIONNALITES.md#23-packages-thèmes-et-mode-développeur)). Architecture decisions are recorded in [`docs/adr/`](docs/adr/README.md).

## Contributing

The repository has no `CONTRIBUTING` file; the conventions below are those followed in the code.

- **Language**: comments, commit messages and internal documentation are in French; identifiers are in English.
- **TypeScript**: `strict` mode; import from `src/` with the `@/` alias; run `npm run lint` and `npm run format:check`.
- **Rust**: run `cargo fmt` and `cargo clippy` (CI fails on any warning). Commands stay thin; logic goes into `services/` with its tests.
- **Database**: every schema change is a new numbered migration in `src-tauri/migrations/app/` or `src-tauri/migrations/project/`.
- **Security**: validate in Rust, never log passwords or story content, never write a key in clear.
- **Texts**: add every new key in both `src/i18n/locales/fr/` and `src/i18n/locales/en/`.
- **Decisions**: record a decision that the code does not explain as a new ADR in [`docs/adr/`](docs/adr/README.md).

### Adding a Rust command

1. Write the logic in `src-tauri/src/services/<domain>_service.rs`, with its tests.
2. Expose it in `src-tauri/src/commands/<domain>.rs`.
3. Register it in `tauri::generate_handler!` in [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs).
4. Add the typed call in `src/lib/api/<domain>.ts` and export it from [`src/lib/api/index.ts`](src/lib/api/index.ts).
5. If a Rust model changed, run `npm run types`.

## Troubleshooting

| Problem | Solution |
|---|---|
| OpenSSL fails to build on Windows | Install Strawberry Perl, open a new terminal, retry |
| `Port 1420 is already in use` | Another Vite server is running; stop it (`strictPort` is enabled) |
| The interface opens but nothing works | You ran `npm run dev`; use `npm run tauri dev` |
| A new migration is not picked up | `cd src-tauri && cargo clean -p ganis`, then rebuild |
| CI reports out-of-date generated types | Run `npm run types` and commit `src/types/generated` |
| `src-tauri/target` uses a lot of disk space | `cd src-tauri && cargo clean` (the next build will be slower) |

## Licence

The repository does not contain a licence file for GANIS itself, and no licence is declared in `package.json` or `Cargo.toml`. Until one is added, no usage rights are granted beyond those provided by law.

Third-party resources bundled with the application keep their own licences:

- French spelling dictionary: [MPL 2.0](src/assets/dictionaries/LICENSE-fr.txt).
- English spelling dictionary: [SCOWL licence](src/assets/dictionaries/LICENSE-en.txt).
- npm and Cargo dependencies: see [`package-lock.json`](package-lock.json) and [`src-tauri/Cargo.lock`](src-tauri/Cargo.lock).
