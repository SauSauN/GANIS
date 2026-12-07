# Audit de sécurité — GANIS

| | |
|---|---|
| **Application** | GANIS 1.0.0 — studio de conception narrative de bureau |
| **Pile** | Tauri 2.12 (Rust 2021) · React 19 / TypeScript 6 / Vite 8 · SQLite + SQLCipher · Supabase (optionnel) · API GitHub (optionnelle) |
| **Branche auditée** | `nauS` (commit `252c652` + modifications non commitées de l'arbre de travail, auditées telles quelles) |
| **Date** | 6 décembre 2026 |
| **Type d'audit** | Revue de code statique approfondie, revue de configuration, analyse des dépendances, exécution des tests existants et de sondes locales non intrusives |
| **Auditeur** | Revue AppSec assistée (Claude Code) |

> Aucun fichier source n'a été modifié, aucune dépendance installée, aucune donnée utilisateur touchée, aucun test mené contre Supabase, GitHub ou un autre système tiers. Aucune valeur de secret n'est reproduite dans ce document.

---

## 1. Résumé exécutif

GANIS est une application de bureau **hors ligne par conception** dont la sécurité repose sur un modèle de chiffrement local soigné : une clé de compte aléatoire enfermée dans des « verrous » Argon2id (mot de passe, clé de récupération, e-mail), une clé par projet (SQLCipher), une base applicative elle‑même chiffrée par une clé d'appareil protégée par DPAPI, et une isolation stricte des projets côté Rust. Le traitement des fichiers `.ganix`/`.ganixpkg` venus de l'extérieur est l'un des plus défensifs que l'on rencontre dans ce type de logiciel (liste blanche de noms, anti zip‑slip, anti zip‑bomb, empreintes SHA‑256, XML borné, reconstruction de la base au lieu de copier un fichier SQLite étranger).

**Aucune vulnérabilité P0 (critique) ni P1 (haute) n'a été confirmée.** Les vecteurs les plus graves habituellement rencontrés dans une application Tauri (XSS menant à l'IPC, path traversal à l'import, exécution de fichiers reçus, injection SQL, fuite de secrets dans Git) ont été recherchés et sont soit absents, soit couverts par au moins deux contrôles indépendants (CSP stricte + nettoyage HTML, liste blanche + confirmation + marque « venu d'Internet »…).

Les constats restants relèvent surtout de la **préparation à la mise en production** et de la **défense en profondeur** :

| Criticité | Nombre | Thèmes principaux |
|---|---|---|
| P0 — critique | 0 | — |
| P1 — haute | 0 | — |
| P2 — moyenne | 3 | binaires et installateurs non signés ; dépendance `react-router` vulnérable (non exploitable en l'état) ; chaîne CI sans contrôle de sécurité |
| P3 — basse | 9 | permissions WebView plus larges que nécessaire, formats Office anciens ouvrables, sessions sans expiration et verrouillage désactivé par défaut, données en clair dans `localStorage`, projets publics effaçables par un invité, séquestre e‑mail en clair chez Supabase, copies temporaires en clair, clé d'appareil en clair hors Windows, absence de garde de navigation |
| P4 — information | 9 | durcissements mineurs (journalisation, `Debug` sur des entrées sensibles, DOM clobbering, contrôles lexicaux de chemins…) |

**Score de maturité : 72 / 100** (méthode au § 14). Le socle technique est solide ; les points à traiter avant une diffusion publique concernent la **signature du code**, la **chaîne d'approvisionnement (CI/CD, audit des dépendances Rust)** et quelques **réglages par défaut** (verrouillage automatique, permissions).

---

## 2. Architecture auditée

```
┌──────────────────────────── Processus GANIS (ganis.exe) ─────────────────────────────┐
│                                                                                     │
│  WebView2 « startup » (525×320)          WebView2 « main » (sans décorations)        │
│  └── index.html (React)                  └── index.html (React, Zustand, TipTap…)   │
│            │  invoke() / événements (IPC Tauri, capability « default »)              │
│            ▼                                                                         │
│  Cœur Rust (src-tauri/src)                                                           │
│   ├─ commands/*  ≈ 250 commandes IPC                                                 │
│   ├─ state.rs : AppState { app_db, project_pools, current_user, account_key, … }     │
│   ├─ security/ : crypto (XChaCha20‑Poly1305, Argon2id), device_key (DPAPI),          │
│   │             recovery_key, weak_passwords                                         │
│   ├─ services/ : auth, keyring, project_storage, ganix_service, document_service…    │
│   └─ plugins : single-instance, opener, dialog, clipboard-manager                    │
│            │                                                                         │
│            ▼                                                                         │
│  %APPDATA%\app.ganis.studio\                                                         │
│   ├─ app.db (SQLCipher, clé d'appareil)      ├─ device.key (DPAPI)                   │
│   ├─ projets\<uuid>\project.db (SQLCipher, clé de projet)                            │
│   ├─ staging\, tmp\ (imports/exports en cours)  └─ open-documents\ (copies de travail)│
│  %LOCALAPPDATA%\…\logs\ganis.*.log (rotation 14 j)                                   │
└─────────────────────────────────────────────────────────────────────────────────────┘
        │ HTTPS (optionnel, à la demande)                │ HTTPS (optionnel)
        ▼                                                ▼
  api.github.com (dernière release)          *.supabase.co (OTP e-mail + table recovery_escrow)
```

**Hiérarchie des clés** (`src-tauri/src/security/mod.rs`) :

```
mot de passe ─(Argon2id 64 Mio, t=3, p=1)─┐
clé de récupération ──────────────────────┼─► verrous ─► clé du compte ─┬─► clé du projet ─► project.db (SQLCipher)
secret e-mail (séquestre Supabase) ───────┘                             └─► e-mail, profil, nom des projets (champ par champ, AAD lié à la ligne)
clé d'appareil (DPAPI) ─► app.db (SQLCipher)          projets publics : clé en base64 dans app.db (par conception)
```

**Modèle d'accès** : un *invité* (aucune session) n'atteint que les projets publics ; un *compte* atteint ses projets privés et les projets publics. Il n'existe plus de rôle administrateur global (migration `011_remove_admin_role.sql`) ; le rôle « développeur » est auto‑attribuable et ne donne accès qu'à l'édition de thèmes.

---

## 3. Périmètre et méthodologie

### 3.1 Périmètre couvert

- Intégralité du code suivi par Git (916 fichiers) et des modifications non commitées : `src-tauri/` (Rust, 35 500 lignes dans les modules audités), `src/` (React/TS), `supabase/`, `.github/workflows/`, `scripts/`, `vendor/`, configurations (`tauri.conf.json`, `capabilities/`, `Cargo.toml`, `package.json`, `vite.config.ts`, `.gitignore`, `.env.example`).
- Historique Git complet (115 commits, toutes branches) pour la recherche de secrets.
- Fichiers de verrouillage `Cargo.lock` et `package-lock.json`.

### 3.2 Méthode

1. Cartographie : arborescence, technologies, points d'entrée (commandes IPC, arguments de lancement, instance unique, boîtes de dialogue fichier, réseau), frontières de confiance.
2. Revue manuelle ciblée par domaine (ASVS 4.0.3 niveaux 1‑2 adaptés au bureau, OWASP Top 10 2021, OWASP API Security Top 10 2023 pour l'IPC, CWE Top 25, recommandations de sécurité Tauri 2 : capabilities, CSP, isolation, `dangerous*`).
3. Vérification de chaque constat dans le code (lecture de la fonction complète, des appelants et des tests).
4. Outils non intrusifs : `npm audit` (lecture seule, sans `fix`), recherche de motifs de secrets dans l'historique Git (comptage sans affichage de valeur), exécution des tests unitaires existants (Vitest, `cargo test --lib`), sonde locale du nettoyeur HTML avec des charges XSS connues (jsdom, hors projet).
5. Classement : **P0** critique · **P1** haute · **P2** moyenne · **P3** basse · **P4** information. Le statut distingue **Confirmé** (vérifié dans le code ou par un test), **Potentiel** (plausible, non démontré) et **Préventif** (bonne pratique absente, sans faille démontrée).

### 3.3 Hors périmètre / non réalisé

- Pas de test dynamique de l'application compilée (pas de fuzzing des imports, pas d'injection dans la WebView en cours d'exécution).
- Pas de test contre Supabase ni GitHub (interdit par le cadre de l'audit).
- `cargo audit` n'est pas installé : non exécuté (installation non autorisée). Voir § 7 et § 15.

---

## 4. Cartographie des surfaces d'attaque

| # | Point d'entrée | Source de la donnée | Frontière franchie | Contrôles observés |
|---|---|---|---|---|
| S1 | ≈ 250 commandes IPC (`lib.rs:202‑470`) | WebView (React) | WebView → Rust | `pool_for_request`/`require_session` systématiques, identifiants UUID validés, erreurs génériques (`error.rs`) |
| S2 | Arguments de lancement + instance unique (`lib.rs:92‑121`, `ganix.rs:217`, `ganixpkg.rs:152`) | Explorateur Windows, autre processus local | OS → Rust | Extension + `is_file()`, import seulement après connexion et confirmation |
| S3 | Import `.ganix` (`ganix_service/archive.rs`, `import.rs`, `rebuild.rs`, `xml.rs`) | Fichier tiers (non fiable) | Fichier → Rust → base | Taille, nb d'entrées, ratio, noms en liste blanche, symlinks, doublons, SHA‑256, XML borné, colonnes connues, identifiants SQL quotés, zone d'attente liée au propriétaire |
| S4 | Import `.ganixpkg` (`ganix_service/package.rs`) | Fichier tiers | Fichier → Rust → UI | Tailles, longueurs, choix fermés, validation complète avant usage |
| S5 | Documents joints (ajout, aperçu, ouverture externe) (`document_service.rs`, `commands/documents.rs`) | Fichiers de l'utilisateur ou d'un `.ganix` importé | Base → disque → application tierce | Liste blanche d'extensions, `Zone.Identifier` (zone 3), confirmation pour les documents reçus |
| S6 | Rendu HTML (manuscrit, aperçu Word, notes TipTap) | Contenu de projet (éventuellement importé) | Données → DOM | `sanitizeHtml` (liste blanche), schéma ProseMirror, CSP `script-src 'self'` |
| S7 | Réseau sortant : Supabase (`lib/emailRecovery.ts`), GitHub (`lib/updates.ts`) | Serveurs tiers | Internet → WebView | HTTPS, `connect-src` restreint, session Supabase en mémoire |
| S8 | Stockage local : `app.db`, `project.db`, `device.key`, journaux, `localStorage` WebView2, copies de travail | Autre utilisateur/processus du poste | Disque → Rust | SQLCipher, DPAPI, `secure_delete`, effacement des clés en mémoire (`zeroize`) |
| S9 | Variables d'environnement (`GANIS_DATA_DIR`, `GANIS_SKIP_STARTUP`, `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`) | Environnement du processus | OS → Rust/WebView2 | Aucun (usage de test) |
| S10 | Plugins Tauri exposés à la WebView (`capabilities/default.json`) | WebView | WebView → OS | `opener:default`, `clipboard-manager:allow-read/write-text`, fenêtre |
| S11 | Chaîne de build et CI (`package.json`, `Cargo.toml`, `.github/workflows/playwright.yml`) | Registres npm/crates, GitHub Actions | Fournisseurs → binaire | Lockfiles présents, `npm ci` ; pas d'audit ni de signature |

**Frontières de confiance principales** : (1) WebView ↔ Rust ; (2) fichiers importés ↔ application ; (3) invité ↔ compte ↔ autre compte du même poste ; (4) poste ↔ Supabase ; (5) développeur ↔ chaîne de distribution.

---

## 5. Tableau récapitulatif

| ID | Vulnérabilité / faiblesse | Criticité | Fichier | Impact | Confiance | Effort de correction | Priorité |
|---|---|---|---|---|---|---|---|
| GAN-01 | Exécutables et installateurs non signés, pas de canal de mise à jour vérifié | P2 | `src-tauri/tauri.conf.json:67` | Binaire substitué ou modifié non détectable, alertes SmartScreen | Haute | Moyen | 1 |
| GAN-02 | `react-router` 7.18.4 concerné par GHSA‑2rq8‑3rm6‑2w8f et GHSA‑qhgm‑jj2j‑75wj | P2 | `package.json` | Faible ici (SPA sans SSR) ; dette de dépendance | Haute | Faible | 2 |
| GAN-03 | CI sans contrôle de sécurité (pas d'audit npm/cargo, actions non épinglées, permissions par défaut) | P2 | `.github/workflows/playwright.yml` | Dépendance ou action compromise non détectée | Haute | Faible | 3 |
| GAN-04 | Permissions WebView plus larges que nécessaire (`opener:default`, lecture du presse‑papiers) | P3 | `src-tauri/capabilities/default.json:17‑18` | En cas de script injecté : ouverture d'URL quelconque, lecture du presse‑papiers | Haute | Faible | 4 |
| GAN-05 | Formats Office anciens (`.doc`, `.xls`, `.ppt`, `.rtf`) ouvrables malgré l'intention « sans macros » | P3 | `src-tauri/src/services/document_service.rs:677` | Macro/OLE ouverte dans Office (atténué par MOTW) | Haute | Faible | 5 |
| GAN-06 | Session sans expiration et verrouillage d'inactivité désactivé par défaut | P3 | `src-tauri/src/state.rs:107` ; `src/lib/preferences.ts:275` | Projets privés accessibles sur un poste laissé ouvert | Haute | Faible | 6 |
| GAN-07 | Données d'usage en clair dans `localStorage`, partagées entre comptes GANIS | P3 | `src/lib/spellcheck/index.ts:40,62` ; `src/lib/tabLayout.ts` | Fuite de noms propres/mots du récit hors chiffrement | Haute | Moyen | 7 |
| GAN-08 | Invité ou autre compte peut mettre à la corbeille, purger ou s'approprier un projet public | P3 | `src-tauri/src/services/project_service.rs:898,1003,1081` | Perte d'un projet public partagé | Haute | Moyen | 8 |
| GAN-09 | Séquestre de récupération e‑mail stocké en clair chez Supabase | P3 | `supabase/recovery_escrow.sql` ; `src/lib/emailRecovery.ts:159` | Boîte mail **ou** projet Supabase + accès au poste ⇒ prise de compte | Moyenne | Moyen | 9 |
| GAN-10 | Copies temporaires en clair (staging import, export, documents ouverts) | P3 | `ganix_service/import.rs`, `export.rs` ; `document_service.rs:940` | Contenu de projet privé lisible sur disque après un arrêt brutal | Haute | Moyen | 10 |
| GAN-11 | Clé d'appareil stockée en clair hors Windows | P3 | `src-tauri/src/security/device_key.rs:148‑159` | `app.db` déchiffrable par tout processus de l'utilisateur (macOS/Linux) | Haute | Moyen | 11 |
| GAN-12 | Pas de garde de navigation ni de bac à sable pour l'`iframe` PDF | P3 | `src-tauri/src/lib.rs` ; `src/components/documents/DocumentViewer.tsx:237` | Défense en profondeur manquante si une injection survenait | Moyenne | Faible | 12 |
| GAN-13 | `style-src 'unsafe-inline'` + `dangerousDisableAssetCspModification` | P4 | `src-tauri/tauri.conf.json:38,63` | Injection CSS possible là où du HTML non nettoyé serait inséré | Haute | Moyen | 13 |
| GAN-14 | Attribut `id` libre dans le HTML nettoyé (DOM clobbering) | P4 | `src/lib/sanitizeHtml.ts:73‑84` | Collision d'identifiants avec l'interface | Moyenne | Faible | 14 |
| GAN-15 | `#[derive(Debug)]` sur des entrées contenant mots de passe et clés | P4 | `src-tauri/src/commands/auth.rs:224‑257`, `users.rs:86` | Fuite future dans un journal | Haute | Faible | 15 |
| GAN-16 | Nom d'utilisateur et données d'archive écrits dans le journal | P4 | `commands/packages.rs:45,67` ; `ganix_service/archive.rs:66` ; `error.rs:159` | Donnée personnelle en clair ; injection de lignes de journal | Haute | Faible | 16 |
| GAN-17 | Variables d'environnement de test actives en production | P4 | `src-tauri/src/lib.rs:62,158` | Redirection du dossier de données par un processus local | Haute | Faible | 17 |
| GAN-18 | Contrôle lexical « hors dossier de données » de la clé de secours | P4 | `src-tauri/src/commands/device.rs:145` | Contournable par jonction/lien (action de l'utilisateur) | Haute | Faible | 18 |
| GAN-19 | Chemins UNC acceptés en argument de lancement | P4 | `src-tauri/src/commands/ganix.rs:217` | Authentification SMB/NTLM vers un hôte distant | Moyenne | Faible | 19 |
| GAN-20 | Lecture non atomique de l'utilisateur et de la clé de session | P4 | `src-tauri/src/state.rs:167‑175` | Incohérence transitoire (échec, pas de fuite) | Moyenne | Faible | 20 |
| GAN-21 | Récupération e‑mail limitée à 10 secrets non triés | P4 | `src/lib/emailRecovery.ts:187` | Récupération impossible au‑delà de 10 comptes par adresse | Haute | Faible | 21 |

---

## 6. Analyse détaillée

> Format : ID — titre · criticité · statut · catégorie · CWE · emplacement · extrait · description · cause racine · conditions d'exploitation · impact · preuve · recommandation · correctif · complexité · test de vérification. CVSS 3.1 n'est donné que lorsqu'il est significatif.

### GAN-01 — Exécutables et installateurs non signés, pas de canal de mise à jour vérifié

- **Criticité** : P2 · **Statut** : Confirmé (configuration) / risque potentiel · **Catégorie** : Intégrité logicielle (OWASP A08:2021), NIST SSDF PS.2/PS.3 · **CWE** : CWE‑494, CWE‑345
- **Fichier** : `src-tauri/tauri.conf.json:67‑99` (bloc `bundle`) ; `src/lib/updates.ts:57‑83`
- **Extrait** :
  ```json
  "bundle": { "active": true, "targets": "all", "fileAssociations": [...], "icon": [...] }
  ```
- **Description** : aucune configuration de signature (`bundle.windows.certificateThumbprint`/`signCommand`, notarisation macOS) ni de plugin `updater` signé. La mise à jour consiste à ouvrir la page GitHub de la dernière release (`openUrl(release.html_url)`), sans vérification d'empreinte ni de signature de l'installateur téléchargé.
- **Cause racine** : chaîne de distribution non encore définie.
- **Conditions d'exploitation** : compromission du compte GitHub de publication, d'un miroir, ou distribution du binaire par un autre canal ; l'utilisateur ne peut pas distinguer un binaire légitime d'un binaire modifié. GANIS étant associé aux extensions `.ganix`/`.ganixpkg`, un faux installateur peut aussi détourner ces associations.
- **Impact** : exécution de code arbitraire au nom de l'utilisateur, accès à toutes ses données (déchiffrées après connexion).
- **Preuve** : absence de clé de signature dans `tauri.conf.json` ; absence de `tauri-plugin-updater` dans `Cargo.toml`.
- **Recommandation** : signer les binaires et installateurs Windows (Authenticode, certificat OV/EV ou Azure Trusted Signing), notariser les builds macOS, publier les sommes SHA‑256 et, si la mise à jour intégrée est souhaitée, utiliser `tauri-plugin-updater` avec sa clé de signature (minisign) et une clé publique embarquée. Générer les releases depuis la CI (pas depuis un poste) avec provenance (GitHub artifact attestations).
- **Exemple** :
  ```json
  "bundle": {
    "windows": { "signCommand": "trusted-signing-cli -e https://… -a <compte> -c <profil> %1",
                 "digestAlgorithm": "sha256", "timestampUrl": "http://timestamp.acs.microsoft.com" }
  }
  ```
- **Complexité** : moyenne (achat/obtention d'un certificat, intégration CI).
- **Vérification** : `Get-AuthenticodeSignature .\GANIS_1.0.0_x64-setup.exe` doit renvoyer `Valid` ; `signtool verify /pa /v` sur `ganis.exe`.

### GAN-02 — `react-router` 7.18.4 concerné par deux avis de sécurité

- **Criticité** : P2 (dette de dépendance ; exploitabilité faible ici) · **Statut** : Confirmé (présence), non exploitable démontré · **Catégorie** : Composants vulnérables (OWASP A06:2021) · **CWE** : CWE‑1321 (pollution de prototype), CWE‑400
- **Fichier** : `package.json` (`"react-router-dom": "^7.18.4"`), `package-lock.json` (`node_modules/react-router` 7.18.4, dépendance de production)
- **Description** : `npm audit` signale **GHSA‑2rq8‑3rm6‑2w8f** (déni de service lors du rendu SSR, expansion du manifeste de routes) et **GHSA‑qhgm‑jj2j‑75wj** (pollution de prototype dans le désérialiseur `turbo-stream` embarqué), versions concernées `>=7.0.0 <7.18.5`.
- **Cause racine** : version figée par le lockfile avant le correctif.
- **Conditions d'exploitation** : les deux avis visent le rendu serveur et le chargement de données « single fetch » ; GANIS est une SPA purement cliente embarquée sans serveur de données React Router. Exploitation non démontrée dans ce contexte.
- **Impact** : faible à nul aujourd'hui ; deviendrait réel si des *loaders/actions* ou du SSR étaient introduits.
- **Preuve** : `npm audit --json` (§ 8.1).
- **Recommandation** : mettre à jour vers `react-router-dom` ≥ 7.18.5 (correctif disponible, `fixAvailable: true`).
- **Complexité** : faible.
- **Vérification** : `npm ls react-router` ≥ 7.18.5 et `npm audit --omit=dev` sans avis.

### GAN-03 — Chaîne CI sans contrôle de sécurité

- **Criticité** : P2 · **Statut** : Confirmé (préventif) · **Catégorie** : Chaîne d'approvisionnement (NIST SSDF PW.4, PS.1 ; OWASP A08) · **CWE** : CWE‑1357, CWE‑829
- **Fichier** : `.github/workflows/playwright.yml:1‑60`
- **Extrait** :
  ```yaml
  - uses: actions/checkout@v4
  - uses: dtolnay/rust-toolchain@stable
  - uses: Swatinem/rust-cache@v2
  ```
- **Description** : actions tierces référencées par étiquette mobile (et non par SHA), pas de bloc `permissions:` (le `GITHUB_TOKEN` reçoit les droits par défaut du dépôt), aucun `npm audit`/`cargo audit`/`cargo deny`, pas d'analyse statique (CodeQL, Clippy en mode `-D warnings`), pas de Dependabot/Renovate. `cross-spawn` 7.0.6 (avis critiques GHSA‑ghv9‑86vm‑4v8m, GHSA‑m6qr‑m48x‑3xhh, GHSA‑w3gc‑668g‑rf8f) et `minimatch` 11.0.9 (faible) sont présents via ESLint (dépendances de développement) sans être détectés.
- **Conditions d'exploitation** : compromission d'une action référencée par étiquette ou d'un paquet de développement ; exécution dans la CI Windows qui compile `ganis.exe`.
- **Impact** : injection dans les artefacts de test aujourd'hui ; dans les binaires publiés si la CI devient la chaîne de release.
- **Recommandation** :
  ```yaml
  permissions:
    contents: read
  jobs:
    audit:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@<sha-épinglé>   # v4.x
        - run: npm ci && npm audit --audit-level=high
        - run: cargo install cargo-audit --locked && cargo audit --file src-tauri/Cargo.lock
  ```
  Ajouter Dependabot (npm, cargo, github-actions) et `cargo clippy -- -D warnings`.
- **Complexité** : faible.
- **Vérification** : le workflow échoue sur un avis connu ; `actions/…@<sha>` partout ; onglet « Security » alimenté.

### GAN-04 — Permissions WebView plus larges que nécessaire

- **Criticité** : P3 · **Statut** : Confirmé (configuration), préventif · **Catégorie** : Moindre privilège (Tauri capabilities ; OWASP A01/A05) · **CWE** : CWE‑250, CWE‑272
- **Fichier** : `src-tauri/capabilities/default.json:17‑19`
- **Extrait** :
  ```json
  "opener:default",
  "clipboard-manager:allow-read-text",
  "clipboard-manager:allow-write-text"
  ```
- **Description** : `opener:default` (tauri‑plugin‑opener 2.7.0) accorde à la WebView `allow-open-url` avec la portée par défaut (`http`, `https`, `mailto`, `tel`) **et** `allow-reveal-item-in-dir` sur n'importe quel chemin. Le frontend n'utilise que `openUrl` vers GitHub (`src/lib/updates.ts:78`) ; la révélation de fichiers passe déjà par la commande Rust contrôlée `reveal_exported_file`. La lecture du presse‑papiers est accessible à tout script de la page, pour les deux fenêtres (`main`, `startup`).
- **Conditions d'exploitation** : nécessite d'abord une exécution de script dans la WebView (aujourd'hui bloquée par la CSP, cf. § 8.3).
- **Impact** : ouverture d'une page d'hameçonnage dans le navigateur, lecture d'un mot de passe copié dans le presse‑papiers.
- **Recommandation** : restreindre l'URL autorisée et retirer les permissions inutiles ; limiter la capability à la fenêtre qui en a besoin.
  ```json
  { "identifier": "opener:allow-open-url",
    "allow": [{ "url": "https://github.com/SauSauN/GANIS/releases/*" }] }
  ```
  Exposer la lecture du presse‑papiers via une commande Rust appelée uniquement par le menu « Coller », ou n'accorder `allow-read-text` qu'à la fenêtre `main`.
- **Complexité** : faible.
- **Vérification** : dans les outils de développement (build de debug), `__TAURI_INTERNALS__.invoke('plugin:opener|open_url', {url:'https://example.org'})` doit être refusé.

### GAN-05 — Formats Office anciens ouvrables malgré l'intention « sans macros »

- **Criticité** : P3 · **Statut** : Confirmé (incohérence code/commentaire) · **Catégorie** : Ouverture de contenu non fiable · **CWE** : CWE‑434, CWE‑829
- **Fichier** : `src-tauri/src/services/document_service.rs:670‑697` (fonction `can_open_externally`), miroir `src/lib/documents.ts`
- **Extrait** :
  ```rust
  /// … Les formats Office à macros (`.docm`, `.xlsm`…) … n'y figurent pas.
  pub const OPENABLE_EXTENSIONS: &[&str] = &[
      "doc", "docx", "odt", "ott", "rtf", "txt", …, "xls", "xlsx", "ods", "csv", "ppt", "pptx", …
  ```
- **Description** : les formats binaires `.doc`, `.xls`, `.ppt` peuvent contenir des macros VBA ; `.rtf` peut embarquer des objets OLE (historique d'exploitation, ex. CVE‑2017‑11882 via l'éditeur d'équations) ; `.csv` ouvert dans Excel permet l'injection de formules (CWE‑1236).
- **Contrôles existants** : marque `Zone.Identifier` zone 3 (`mark_from_internet`, l. 702) ⇒ Mode protégé et blocage des macros Internet par Office ; confirmation pour les documents d'un projet importé (`commands/documents.rs:462‑467`).
- **Conditions d'exploitation** : document piégé dans un `.ganix` importé (confirmation demandée) ou ajouté par un invité dans un projet public (pas de confirmation, cf. GAN‑08), puis ouverture par une victime qui désactive le Mode protégé.
- **Impact** : exécution de code via Office (dépend des réglages Office du poste).
- **Recommandation** : retirer `doc`, `xls`, `ppt`, `rtf` de la liste (ou les ouvrir en lecture seule dans GANIS seulement) ; afficher la même confirmation que pour les documents reçus pour tout document **d'un projet public** ajouté par un autre compte.
- **Complexité** : faible.
- **Vérification** : test unitaire `programs_are_never_opened` étendu : `assert!(!can_open_externally("a.doc"))`, idem `xls`, `ppt`, `rtf`.

### GAN-06 — Session sans expiration et verrouillage d'inactivité désactivé par défaut

- **Criticité** : P3 · **Statut** : Confirmé · **Catégorie** : Gestion de session (ASVS V3.3), Secure by Default · **CWE** : CWE‑613
- **Fichiers** : `src-tauri/src/state.rs:107‑131` (session en mémoire), `src-tauri/src/services/session_service.rs:13‑44` (jeton créé mais inutilisé), `src/lib/preferences.ts:275‑287`
- **Extrait** :
  ```ts
  /** Délai avant verrouillage (minutes), 0 si désactivé (par défaut). */
  export function getIdleLock(): IdleLockDelay { … return 0; }
  ```
- **Description** : la session Rust (`current_user` + `account_key`) vit jusqu'à la déconnexion ou la fermeture. Le jeton de session (`sessions.expires_at`, 7 jours) n'est jamais vérifié. Le verrouillage d'inactivité existe (`IdleLock.tsx`) mais est désactivé par défaut et réglé côté frontend uniquement (`localStorage`).
- **Conditions d'exploitation** : poste laissé déverrouillé, autre personne utilisant le même compte Windows.
- **Impact** : lecture/modification de tous les projets privés, export `.ganix` en clair, enregistrement de la clé de secours de l'appareil.
- **Recommandation** : activer un délai par défaut (15 min) ; imposer côté Rust une durée de vie absolue et d'inactivité (horodatage de dernière commande dans `AppState`, refus et `close_session` au‑delà) ; redemander le mot de passe pour les actions sensibles qui ne le demandent pas encore (`export_project` d'un projet privé, `save_device_key_backup`).
- **Complexité** : faible à moyenne.
- **Vérification** : test Rust simulant une inactivité > délai ⇒ `pool_for_request` renvoie `Unauthorized` ; nouvelle installation ⇒ `getIdleLock() === 15`.

### GAN-07 — Données d'usage en clair dans `localStorage`, partagées entre comptes

- **Criticité** : P3 · **Statut** : Confirmé (dictionnaire personnel) / potentiel (autres clés) · **Catégorie** : Protection des données (ASVS V8.2) · **CWE** : CWE‑312, CWE‑359
- **Fichiers** : `src/lib/spellcheck/index.ts:40‑63` (`ganis.spellcheck.personal`), `src/lib/tabLayout.ts:302,350` (onglets épinglés/ouverts par projet), environ 40 autres clés de préférences
- **Description** : le profil WebView2 est commun à tous les comptes GANIS du même compte Windows et n'est pas chiffré. Le dictionnaire personnel contient les mots ajoutés par l'auteur — typiquement les noms de personnages et de lieux — qui sont, eux, chiffrés dans les projets privés. Il est lisible par tout autre compte GANIS (et par tout processus de l'utilisateur), et survit à la suppression du compte.
- **Impact** : fuite de métadonnées narratives d'un projet privé ; rupture de l'isolation entre comptes GANIS.
- **Recommandation** : stocker le dictionnaire et les états liés à un projet dans la base du compte (chiffrée) via IPC, ou préfixer les clés par l'identifiant du compte et les effacer à la suppression du compte ; ne garder dans `localStorage` que des préférences neutres (thème, langue).
- **Complexité** : moyenne.
- **Vérification** : après ajout d'un mot par le compte A, connexion du compte B : le mot n'est pas reconnu ; inspection du dossier `EBWebView\Default\Local Storage` sans le mot en clair.

### GAN-08 — Projets publics effaçables ou appropriables par un invité ou un autre compte

- **Criticité** : P3 · **Statut** : Confirmé (comportement par conception, à documenter) · **Catégorie** : Contrôle d'accès (OWASP A01, API1/API5:2023) · **CWE** : CWE‑284, CWE‑639
- **Fichiers** : `src-tauri/src/services/project_service.rs:50‑53` (`VIEWER_ACCESS`/`TRASH_ACCESS`), `:898` (`trash_for_viewer`), `:1003‑1024` (`purge_for_viewer`), `:1081‑1130` (`set_visibility`) ; `src-tauri/src/commands/projects.rs:213,258`
- **Extrait** :
  ```rust
  const VIEWER_ACCESS: &str = "(deleted_at IS NULL AND (visibility = 'public' OR owner_id = ?))";
  …
  if visibility == "public" && !confirm_public { return Err(…purgePublicConfirm) }
  ```
- **Description** : un invité (aucune session) peut appeler `delete_project` puis `purge_project(confirm_public = true)` sur un projet public : la « confirmation » est un booléen fourni par l'interface, pas un contrôle d'autorisation. Tout compte peut aussi rendre privé (donc s'approprier et retirer aux autres) un projet public en retapant son nom. Aucun créateur n'est enregistré.
- **Conditions d'exploitation** : accès au clavier du poste (même session Windows).
- **Impact** : perte ou capture d'un projet partagé. À relativiser : la même personne peut supprimer le dossier `projets\<id>` dans l'Explorateur ; la confidentialité des projets privés n'est pas concernée.
- **CVSS 3.1 (brut)** : AV:L/AC:L/PR:N/UI:N/S:U/C:N/I:H/A:H = 7.7 — non retenu pour la criticité, la capacité équivalente existant hors application.
- **Recommandation** : enregistrer `created_by` ; réserver la purge définitive et le passage en privé au créateur ou à un compte connecté avec mot de passe redemandé ; garder la corbeille comme seule action possible pour un invité ; journaliser ces opérations dans l'historique du projet.
- **Complexité** : moyenne (migration + règles).
- **Vérification** : test Rust : `Viewer::Guest` → `purge_for_viewer(.., true)` renvoie `Forbidden`.

### GAN-09 — Séquestre de récupération e‑mail stocké en clair chez Supabase

- **Criticité** : P3 · **Statut** : Potentiel (risque de conception, documenté) · **Catégorie** : Authentification / récupération (ASVS V2.5) · **CWE** : CWE‑640, CWE‑312
- **Fichiers** : `supabase/recovery_escrow.sql:15‑21` (colonne `secret text`), `src/lib/emailRecovery.ts:151‑202`, `src-tauri/src/services/auth_service.rs:959‑1150`
- **Description** : le secret de 256 bits du verrou « email » est déposé tel quel dans `recovery_escrow`. Les politiques RLS sont correctes (lecture/écriture limitées à `auth.uid() = user_id`, aucun accès `anon`) — vérification sur le fichier SQL seulement. En revanche : (a) quiconque détient la clé `service_role`, un accès administrateur au projet Supabase, une sauvegarde ou une fuite de la base obtient tous les secrets ; (b) la possession de la boîte mail suffit à obtenir le secret par OTP. Combiné à un accès au poste (même compte Windows, pour ouvrir `app.db` via DPAPI), cela permet de réinitialiser le mot de passe et d'ouvrir les projets privés. Le point (b) est explicitement assumé dans `supabase/README.md`.
- **Impact** : prise de contrôle d'un compte local et lecture de ses projets privés.
- **Recommandation** : chiffrer le secret avant dépôt avec une clé dérivée d'un élément propre au poste (ex. sous‑clé de la clé d'appareil) afin qu'une fuite serveur seule ne serve à rien hors du poste ; journaliser localement et notifier (prochaine connexion) toute récupération par e‑mail ; activer côté Supabase la limitation stricte des OTP et la confirmation d'adresse (non vérifiable ici) ; documenter la procédure de rotation si la clé `service_role` fuit.
- **Complexité** : moyenne.
- **Vérification** : un secret lu dans la table ne doit pas ouvrir le verrou sans le poste d'origine (test Rust avec deux clés d'appareil).

### GAN-10 — Copies temporaires en clair sur disque

- **Criticité** : P3 · **Statut** : Confirmé · **Catégorie** : Protection des données au repos (ASVS V8.3) · **CWE** : CWE‑312, CWE‑459
- **Fichiers** : `src-tauri/src/services/ganix_service/import.rs:59‑90` (`staged.db` en clair dans `staging\<uuid>`), `export.rs:36‑44` (`tmp\<uuid>`), `src-tauri/src/services/document_service.rs:940‑973` (`open-documents\…`, copie déchiffrée ouverte dans une autre application)
- **Description** : ces fichiers sont supprimés en fin d'opération et au démarrage (`clean_leftovers`, `prune_open_copies`), et les copies modifiées sont chiffrées à la déconnexion (`settle_open_copies_of`). Mais un arrêt brutal, un plantage ou une coupure laissent du contenu de projet privé **en clair** jusqu'au prochain lancement, et la suppression NTFS ordinaire ne l'efface pas physiquement. Pendant l'édition externe, la copie est par nature en clair et lisible par tout processus de l'utilisateur.
- **Impact** : exposition locale de contenus privés.
- **Recommandation** : garder la base de staging chiffrée avec une clé éphémère (SQLCipher) ; écrire les exports dans un fichier temporaire à côté de la cible ; afficher dans l'interface qu'un document ouvert ailleurs est en clair ; envisager un nettoyage au moment du `RunEvent::Exit` même sans `AppState`.
- **Complexité** : moyenne.
- **Vérification** : tuer le processus pendant un import, rechercher un texte connu du projet dans `staging\` : aucun résultat.

### GAN-11 — Clé d'appareil stockée en clair hors Windows

- **Criticité** : P3 (P4 si seuls des builds Windows sont publiés) · **Statut** : Confirmé · **Catégorie** : Stockage des secrets · **CWE** : CWE‑256, CWE‑522
- **Fichier** : `src-tauri/src/security/device_key.rs:148‑159`
- **Extrait** :
  ```rust
  #[cfg(not(windows))]
  mod system { pub fn protect(secret: &[u8]) -> Result<Vec<u8>, String> { Ok(secret.to_vec()) } … }
  ```
- **Description** : sur macOS/Linux, `device.key` est la clé brute (droits 0600). `bundle.targets = "all"` permet de produire ces builds.
- **Impact** : `app.db` (verrous des comptes, clés des projets publics) déchiffrable par tout processus de l'utilisateur ou par une sauvegarde du dossier.
- **Recommandation** : utiliser le trousseau du système (Keychain macOS, Secret Service/libsecret Linux) via la crate `keyring`, ou restreindre `targets` à Windows tant que ce n'est pas fait.
- **Complexité** : moyenne.
- **Vérification** : sur macOS, `device.key` ne contient qu'une référence de trousseau ; `security find-generic-password -s app.ganis.studio` montre l'entrée.

### GAN-12 — Pas de garde de navigation ni de bac à sable pour l'`iframe`

- **Criticité** : P3 · **Statut** : Préventif · **Catégorie** : Durcissement WebView (docs sécurité Tauri) · **CWE** : CWE‑1021, CWE‑601
- **Fichiers** : `src-tauri/src/lib.rs:67‑75` et fenêtre `main` (aucun `on_navigation`) ; `src/components/documents/DocumentViewer.tsx:237`
- **Description** : rien n'empêche la fenêtre principale de naviguer vers une origine externe si un lien ou une redirection y menait ; une page distante s'afficherait alors dans la fenêtre de confiance sans barre d'adresse (hameçonnage du mot de passe GANIS). L'aperçu PDF est un `<iframe src="blob:…">` de même origine, sans attribut `sandbox`. Aucun chemin d'exploitation n'a été trouvé (HTML nettoyé, `openOnClick: false` dans TipTap, CSP).
- **Recommandation** : ajouter un `on_navigation` qui n'autorise que `tauri://localhost`/`http://tauri.localhost` (et `http://localhost:1420` en debug) et renvoie le reste vers `opener` après confirmation ; pour l'`iframe`, tester `sandbox="allow-same-origin"` (si le lecteur PDF le permet) ou un `<embed type="application/pdf">`.
  ```rust
  tauri::WebviewWindowBuilder::new(app, "main", url)
      .on_navigation(|u| matches!(u.scheme(), "tauri") || u.host_str() == Some("tauri.localhost"))
  ```
- **Complexité** : faible.
- **Vérification** : `window.location.href = "https://example.org"` dans un build de debug : navigation refusée.

### GAN-13 — `style-src 'unsafe-inline'` et `dangerousDisableAssetCspModification`

- **Criticité** : P4 · **Statut** : Confirmé (configuration) · **CWE** : CWE‑1021 · **Fichier** : `src-tauri/tauri.conf.json:38,52,63`
- **Description** : Tauri n'injecte pas de nonce dans `style-src` (pour que `'unsafe-inline'` reste effectif, nécessaire aux styles inline de React/xyflow). Les styles injectés restent possibles partout où du HTML non nettoyé serait inséré. L'exfiltration via CSS est bloquée (`img-src`/`font-src` sans origine externe). `object-src 'self' blob:` et `frame-src 'self' blob:` sont plus larges que l'usage (seul l'`iframe` PDF l'exige).
- **Recommandation** : `object-src 'none'` ; à terme, migrer les styles dynamiques vers des variables CSS posées par CSSOM (`element.style.setProperty`) qui ne nécessitent pas `'unsafe-inline'` sur `style-src-attr`… puis retirer l'exception.
- **Vérification** : `object-src 'none'` sans régression de l'aperçu PDF (test Playwright existant `tests/`).

### GAN-14 — Attribut `id` libre dans le HTML nettoyé (DOM clobbering)

- **Criticité** : P4 · **Statut** : Confirmé (sonde § 8.3) · **CWE** : CWE‑79 (variante), CWE‑1321 · **Fichier** : `src/lib/sanitizeHtml.ts:73‑84`
- **Description** : `id` est conservé sur `a`, `p`, `li` s'il respecte `^[\w-]+$` ; un document Word piégé peut donc produire `id="root"` ou un identifiant de l'interface (`profile-website`…), et perturber `getElementById`/`label for`. Aucun impact de sécurité démontré.
- **Recommandation** : préfixer les identifiants (`id = "doc-" + id`, et réécrire les `href="#…"` en conséquence).
- **Vérification** : `sanitizeHtml('<p id="root">x</p>')` → `<p id="doc-root">x</p>`.

### GAN-15 — `#[derive(Debug)]` sur des entrées contenant des secrets

- **Criticité** : P4 · **Statut** : Confirmé (aucune fuite actuelle trouvée) · **CWE** : CWE‑532 · **Fichiers** : `src-tauri/src/commands/auth.rs:224‑257` (`RegisterInput`, `LoginInput`, `RecoverAccountInput`, `RecoverWithEmailInput`, `RegenerateRecoveryKeyInput`, `SaveRecoveryKeyInput`), `src-tauri/src/commands/users.rs:86` (`DeleteAccountInput`)
- **Description** : un futur `tracing::debug!(?input)` journaliserait mots de passe, clés de récupération et secrets. `SecretKey` a déjà un `Debug` masqué : l'approche n'est pas appliquée aux entrées.
- **Recommandation** : implémentation manuelle de `Debug` masquant les champs, ou type `SecretString` (crate `secrecy`) pour `password`, `recovery_key`, `secrets`.
- **Vérification** : `format!("{:?}", input)` ne contient pas la valeur.

### GAN-16 — Données personnelles et données d'archive dans le journal

- **Criticité** : P4 · **Statut** : Confirmé · **CWE** : CWE‑532, CWE‑117 · **Fichiers** : `src-tauri/src/commands/packages.rs:45,67` (`user = %updated.username`), `src-tauri/src/services/ganix_service/archive.rs:66,72` (`ZIP_UNSAFE_PATH : {name}` en détail), `src-tauri/src/error.rs:159‑160` (le détail est écrit dans le journal)
- **Description** : la règle du `logger.rs` (« ne jamais journaliser … ») est respectée pour les secrets, mais le nom d'utilisateur est écrit en clair alors que les autres événements l'omettent ; les noms d'entrées d'une archive non fiable (jusqu'à 255 caractères, retours à la ligne permis) sont écrits tels quels.
- **Recommandation** : supprimer `user = …` ; échapper (`{name:?}`) ou tronquer les valeurs provenant de fichiers.
- **Vérification** : import d'une archive dont un nom contient `\n` : une seule ligne de journal produite.

### GAN-17 — Variables d'environnement de test actives en production

- **Criticité** : P4 · **Statut** : Confirmé · **CWE** : CWE‑15, CWE‑489 · **Fichier** : `src-tauri/src/lib.rs:62,158`
- **Description** : `GANIS_DATA_DIR` redirige le dossier de données (y compris `device.key`) et `GANIS_SKIP_STARTUP` saute la fenêtre de démarrage, dans tous les builds. Un processus capable de lancer GANIS avec un environnement choisi peut lui faire ouvrir un dossier préparé (faux `app.db`) ; l'impact reste limité à la session de l'utilisateur qui saisirait son mot de passe dans une instance trompée. (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`, utilisé par les tests pour ouvrir le port de débogage, est une variable générique de WebView2 : même remarque.)
- **Recommandation** : compiler ces lectures sous `#[cfg(any(debug_assertions, feature = "e2e"))]` et lancer les tests de bout en bout avec cette fonctionnalité.
- **Vérification** : build de release lancé avec `GANIS_DATA_DIR` : dossier standard utilisé.

### GAN-18 — Contrôle lexical « hors dossier de données » de la clé de secours

- **Criticité** : P4 · **Statut** : Confirmé · **CWE** : CWE‑22 (variante), CWE‑59 · **Fichier** : `src-tauri/src/commands/device.rs:145`
- **Description** : `path.starts_with(&state.data_dir)` compare des chemins non canonisés : une jonction, un lien symbolique, un nom court 8.3 ou une casse différente contourne la règle. Le chemin est choisi par l'utilisateur dans la boîte de dialogue : pas d'attaquant distinct, simple garde‑fou d'ergonomie.
- **Recommandation** : comparer `dunce::canonicalize(parent)` et `canonicalize(data_dir)` (insensible à la casse sous Windows).
- **Vérification** : test avec une jonction vers le dossier de données : refus.

### GAN-19 — Chemins UNC acceptés en argument de lancement

- **Criticité** : P4 · **Statut** : Potentiel · **CWE** : CWE‑918 (variante locale), CWE‑522 · **Fichiers** : `src-tauri/src/commands/ganix.rs:217‑226`, `ganixpkg.rs:152‑161`, `src-tauri/src/lib.rs:92‑101`
- **Description** : `path.is_file()` sur `\\hôte\partage\x.ganix` déclenche une connexion SMB (et potentiellement l'envoi d'un défi NTLM) dès le lancement, avant toute confirmation. L'association de fichiers et l'instance unique le permettent à un autre processus local ou à un raccourci piégé.
- **Recommandation** : refuser les chemins UNC/`\\?\UNC` en argument, ou différer tout accès au fichier jusqu'à la confirmation explicite dans l'interface.
- **Vérification** : `ganis.exe \\127.0.0.1\c$\x.ganix` : aucun accès réseau (Procmon).

### GAN-20 — Lecture non atomique de l'utilisateur et de la clé

- **Criticité** : P4 · **Statut** : Potentiel · **CWE** : CWE‑367 · **Fichier** : `src-tauri/src/state.rs:167‑175`, `:158‑163`
- **Description** : `viewer()`/`require_session()` lisent `current_user` puis `account_key` sous deux verrous distincts ; `open_session` les écrit dans l'ordre inverse. Une commande concurrente à un changement de compte peut obtenir l'utilisateur A avec la clé de B : le déchiffrement AEAD échoue (erreur), aucune fuite n'est possible.
- **Recommandation** : regrouper utilisateur et clé dans un seul `Mutex<Option<Session>>`.
- **Vérification** : test concurrent connexion/`viewer()` sans erreur interne.

### GAN-21 — Récupération e‑mail limitée à 10 secrets non triés

- **Criticité** : P4 · **Statut** : Confirmé · **CWE** : CWE‑400 (fonctionnel) · **Fichier** : `src/lib/emailRecovery.ts:187` ; `src-tauri/src/services/auth_service.rs:925` (`EMAIL_RECOVERY_MAX_SECRETS = 10`)
- **Description** : `select("secret").limit(10)` sans filtre `local_user_id` ni tri : au‑delà de 10 comptes liés à une adresse, la récupération d'un compte peut échouer.
- **Recommandation** : filtrer par `local_user_id` (connu localement via le nom d'utilisateur) au lieu de rapatrier tous les secrets de l'adresse — cela réduit aussi l'exposition des secrets des autres comptes.
- **Vérification** : 11 lignes pour une adresse : récupération de la 11ᵉ réussie.

---

## 7. Dépendances

### 7.1 npm (`npm audit --json`, 513 paquets, exécuté le 6/12/2026)

| Paquet | Version | Type | Avis | Sévérité npm | Applicabilité à GANIS | Correctif |
|---|---|---|---|---|---|---|
| `react-router` (via `react-router-dom`) | 7.18.4 | production | GHSA‑2rq8‑3rm6‑2w8f, GHSA‑qhgm‑jj2j‑75wj | haute | Faible (SSR / single fetch non utilisés) — GAN‑02 | 7.18.5 |
| `cross-spawn` (via `eslint`) | 7.0.6 | développement | GHSA‑ghv9‑86vm‑4v8m, GHSA‑m6qr‑m48x‑3xhh, GHSA‑w3gc‑668g‑rf8f | critique | Outils de dev/CI seulement — GAN‑03 | ≥ 7.1.1 |
| `minimatch` (via `eslint`, `typescript-eslint`) | 11.0.9 | développement | GHSA‑3924‑r96c‑gp9w | faible | Outils de dev | > 11.0.9 |

Autres observations :
- `package-lock.json` présent et utilisé en CI (`npm ci`) ✔.
- Un seul paquet avec script d'installation : `fsevents` 2.3.3 (optionnel, macOS) ✔.
- `vendor/nanoid-compat` (paquet local substitué par `overrides`) : 2 fichiers, relus, sans code réseau ni accès disque ✔.
- `mammoth`, `pdfmake`, `docx`, `hunspell-asm` (WASM, d'où `'wasm-unsafe-eval'`) traitent des fichiers non fiables : maintenir à jour en priorité.

### 7.2 Rust (`Cargo.lock`)

`cargo audit` **non exécuté** (outil absent, installation non autorisée). Versions relevées : `tauri` 2.12.1, `wry` 0.57.0, `tauri-plugin-opener` 2.7.0, `tauri-plugin-dialog` 2.8.1, `tauri-plugin-single-instance` 2.5.5, `tauri-plugin-clipboard-manager` 2.5.0, `sqlx` 0.8.6, `libsqlite3-sys` 0.30.1 (SQLCipher embarqué), `openssl-src` 300.6.1+3.6.3, `zip` 2.4.2, `quick-xml` 0.42.0 (et 0.41.0 en transitif), `argon2` 0.5, `chacha20poly1305` 0.10. Aucune version n'a été rapprochée d'une base d'avis : **aucune conclusion n'est tirée sur l'absence de CVE Rust**. Action : `cargo install cargo-audit --locked && cargo audit` (ou `cargo deny check advisories`) avant toute release.

### 7.3 Scripts de build

- `beforeBuildCommand: npm run build` → `tsc && vite build` ✔ (pas de script tiers).
- `build.rs` minimal (`rerun-if-changed`, `tauri_build::build()`) ✔.
- SQLCipher + OpenSSL compilés depuis les sources (nécessite Perl) : la provenance dépend de crates.io ; épingler via `Cargo.lock` ✔.

---

## 8. Résultats des tests de sécurité

### 8.1 Analyse des dépendances
`npm audit` : 4 avis (1 critique, 2 hauts, 1 faible), détail au § 7.1. `cargo audit` : non réalisé.

### 8.2 Recherche de secrets
- Arbre de travail : seul `.env.example` existe (valeurs vides) ; `.env` et `.env.local` sont dans `.gitignore` ✔. Aucune URL ni clé Supabase dans `dist/` ✔.
- Historique Git (toutes branches, 115 commits), motifs recherchés (comptage, valeurs non affichées) : JWT Supabase `eyJhbGciOi…` 0 ; `sb_secret_` 0 ; `service_role` 2 occurrences (texte d'avertissement de documentation) ; jetons GitHub `ghp_`/`github_pat_` 0 ; clés AWS 0 ; clés privées PEM 0 ; `SUPABASE_ANON_KEY=` avec valeur 0 ; `password = "…"` : uniquement des mots de passe de comptes de test E2E (`tests/*.spec.ts`) et des identifiants de champs ✔.
- Aucun fichier `.env`, `.pem`, `.pfx`, `.key` n'a jamais été ajouté à Git ✔.

### 8.3 Sonde du nettoyeur HTML (`src/lib/sanitizeHtml.ts`, jsdom, hors projet)

| Charge | Résultat |
|---|---|
| `<img src=x onerror=alert(1)>` | supprimée |
| `<a href="javascript:alert(1)">x</a>` | `x` |
| `<svg><script>…</script></svg>` | supprimée |
| mXSS `<math><mtext><table><mglyph><style><img onerror>` | supprimée |
| `<noscript><p title="</noscript><img onerror>">` | supprimée |
| `<p style="position:fixed;inset:0">` | `<p>x</p>` (style retiré) |
| `<meta http-equiv="refresh" …>` | supprimée |
| `<img src="data:image/svg+xml;base64,…">` | supprimée |
| `<form><button formaction="javascript:…">` | supprimée |
| `<iframe srcdoc="<script>…">` | supprimée |
| `<a href="#x" id="root">` | conservée → GAN‑14 |

Le rendu des manuscrits (`ManuscriptView.tsx:215`, `StoryReadView.tsx:257`) passe bien par `sanitizeHtml` (`useManuscript.ts:79,147`) ou par `textToHtml`/`markdownToHtml`, qui échappent `& < > "` avant tout balisage ✔. Limite : jsdom n'est pas Chromium ; une vérification dans WebView2 reste recommandée.

### 8.4 Tests automatisés existants exécutés

- **Vitest** (`sanitizeHtml.test.ts`, `nativeGuards.test.ts`, `novel.test.ts`) : **19/19 réussis**.
- **cargo test --lib** (filtres : `security::`, `ganix_service`, `encryption_tests`, `auth_service`, `login_throttle`, `document_service`, `exports`, `package_service`, `project_storage`) : **98/98 réussis** (0 échec, 183 tests hors filtre), dont `tampered_or_unsafe_archives_are_refused`, `damaged_archives_never_crash_the_reader`, `xml_cannot_change_the_schema_or_break_links`, `another_account_cannot_open_the_project`, `private_projects_stay_hidden_from_guests_and_public_ones_are_shared`, `recovery_attempts_are_limited`, `public_project_made_private_gets_a_new_key` et les 8 tests de `login_throttle`. Compilation de l'arbre de travail courant, sans modification de source.

Le dépôt contient 276 tests Rust et 78 scénarios Playwright, dont une suite dédiée au chiffrement (`services/encryption_tests.rs` : données chiffrées sur disque, isolation entre comptes, récupération, rechiffrement public → privé, corbeille, import `.ganix`…) et à l'import (`ganix_service/tests.rs`). Ces tests ont servi de preuve complémentaire ; ils ne remplacent pas un fuzzing des parseurs.

### 8.5 Tests non réalisés
Fuzzing des imports (`.ganix`, `.ganixpkg`, `.docx` via mammoth, FDX via `screenplayImport.ts`), test dynamique de la WebView compilée (CSP effective, navigation), tests Supabase (RLS, limitation des OTP), analyse de binaire (signature, protections ASLR/CFG), Playwright complet.

---

## 9. Points forts

1. **Cryptographie bien construite** : XChaCha20‑Poly1305 avec nonce aléatoire de 192 bits et AAD liant chaque valeur à sa table/colonne/ligne (`security/mod.rs:40‑55`) ; Argon2id 64 Mio/t=3 avec paramètres stockés par verrou (évolutifs) ; clés dans `Zeroizing`, `Debug` masqué ; clé brute SQLCipher (pas de dérivation faible) ; requêtes SQL jamais journalisées (`logger.rs:38‑40`).
2. **Enveloppe de clés** : changer de mot de passe ne rechiffre rien ; un projet public rendu privé est **rechiffré avec une clé neuve** (`project_storage::change_visibility`) ; écritures atomiques (fichiers temporaires + renommage, reprise après interruption testée).
3. **Isolation des projets** : point d'entrée unique `pool_for_request` → `find_stored_for_viewer` avant toute lecture du cache ; une base par projet ; identifiants UUID imposés pour les dossiers (`project_dir`) ; « introuvable » identique pour un projet absent ou d'autrui (pas d'énumération).
4. **Authentification** : 12 caractères minimum + liste de mots de passe faibles ; même message et même coût pour un compte inconnu (`burn_equivalent_work`) ; limitation exponentielle des essais (connexion et récupération séparées) ; mot de passe redemandé pour les opérations sensibles, essais comptés.
5. **Import `.ganix` exemplaire** : limites de taille/entrées/ratio, refus des chemins absolus, `..`, `\`, `:`, liens symboliques, doublons, noms hors liste blanche ; contrôle SHA‑256 en flux avec taille plafonnée ; XML à profondeur et nombre de nœuds bornés ; base **reconstruite** depuis le XML avec colonnes connues et identifiants quotés ; zone d'attente liée au propriétaire ; sauvegarde chiffrée avant remplacement.
6. **Ouverture externe maîtrisée** : liste blanche d'extensions, `Zone.Identifier` zone 3, confirmation pour les documents reçus, `reveal_exported_file` limité aux fichiers écrits pendant la séance.
7. **Frontières IPC propres** : les boîtes « Enregistrer sous » sont ouvertes par Rust ; l'interface ne choisit ni chemin ni contenu des fichiers sensibles (`save_recovery_key_file`, `save_device_key_backup`) ; erreurs techniques gardées dans le journal (`error.rs:156‑175`).
8. **WebView** : CSP stricte sur les scripts (`script-src 'self' 'wasm-unsafe-eval'`, `base-uri 'none'`, `form-action 'none'`, `connect-src` limité) ; pas de `withGlobalTauri` ; pas de capability `remote` ; outils de développement absents en release ; `dragDropEnabled: false`.
9. **Supabase minimaliste** : RLS sur `auth.uid()`, révocation de `anon`, session en mémoire sans persistance ni détection d'URL, clé `anon` seulement.
10. **Hors ligne par défaut** : vérification des mises à jour désactivée par défaut, sans cookie, page ouverte dans le navigateur.

---

## 10. Faiblesses architecturales

1. **Plusieurs comptes GANIS sur un même compte Windows** : la confidentialité des projets privés est assurée par la cryptographie, mais l'intégrité et la disponibilité ne peuvent pas l'être : tout compte GANIS (ou l'utilisateur Windows) peut supprimer ou altérer les fichiers d'un autre. Les contrôles d'accès applicatifs sur les projets publics (GAN‑08) ont donc une portée limitée. À expliciter dans la documentation utilisateur.
2. **Profil WebView2 partagé entre comptes** (GAN‑07) : tout état côté navigateur échappe au chiffrement par compte.
3. **Session détenue uniquement en mémoire, sans durée de vie** (GAN‑06) ; le jeton de session en base est créé mais inutilisé.
4. **Copies en clair inhérentes aux flux d'échange** (édition externe, staging, export `.ganix` non chiffré — ce dernier signalé à l'utilisateur) (GAN‑10).
5. **Chaîne de distribution non définie** (GAN‑01, GAN‑03) : pas de signature, pas de release reproductible ni d'attestation.
6. **Portabilité** : protection de la clé d'appareil propre à Windows (GAN‑11).

---

## 11. Couverture des contrôles

| Domaine (référentiel) | Contrôle | État | Preuve |
|---|---|---|---|
| ASVS V2 Authentification | Politique de mot de passe, anti‑énumération, limitation | ✔ Vérifié (code + tests) | `auth_service.rs:166‑233,644‑700`, `login_throttle.rs` |
| ASVS V2.5 Récupération | Clé de récupération, e‑mail | ◐ Partiel | GAN‑09, GAN‑21 |
| ASVS V3 Session | Expiration, inactivité | ✘ Absent par défaut | GAN‑06 |
| ASVS V4 / API1‑5 Contrôle d'accès | Isolation projets privés | ✔ Vérifié | `project_storage.rs:207‑290`, `encryption_tests.rs:179` |
| | Projets publics | ◐ Par conception | GAN‑08 |
| ASVS V5 Validation / encodage | IPC, imports, HTML | ✔ Vérifié | § 8.3, `archive.rs` |
| ASVS V6 Cryptographie | Algorithmes, aléa, gestion de clés | ✔ Vérifié | `crypto.rs`, tests |
| ASVS V7 Journalisation | Pas de secret, rotation | ◐ | GAN‑15, GAN‑16 |
| ASVS V8 Protection des données | Chiffrement au repos | ✔ (bases) / ◐ (temporaires, localStorage) | GAN‑07, GAN‑10 |
| ASVS V10 Code malveillant / intégrité | Signature, mise à jour | ✘ | GAN‑01 |
| ASVS V12 Fichiers | Taille, type, chemins, archives | ✔ Vérifié | `archive.rs:42‑152`, `document_service.rs:107‑137` |
| ASVS V14 Configuration | CSP, permissions, dépendances | ◐ | GAN‑02, 04, 13 |
| Tauri — capabilities | Moindre privilège | ◐ | GAN‑04 |
| Tauri — CSP | `script-src` strict | ✔ (configuration) ; non testé en exécution | `tauri.conf.json:35‑49` |
| Tauri — navigation / isolation pattern | Garde de navigation, Isolation | ✘ | GAN‑12 |
| NIST SSDF PO/PS/PW/RV | Revue, tests, audit, signature, réponse | ◐ (tests riches ; pas d'audit ni signature ni politique de divulgation) | § 7, GAN‑03 |
| Supabase RLS | Politiques par `auth.uid()` | ✔ (fichier SQL) ; non vérifié sur l'instance | `recovery_escrow.sql` |

---

## 12. Plan de remédiation priorisé

| Échéance | Actions | Constats |
|---|---|---|
| **Avant toute diffusion publique** (P2) | Signer binaires et installateurs, publier les empreintes ; mettre `react-router-dom` ≥ 7.18.5 ; ajouter `permissions: contents: read`, épingler les actions par SHA, `npm audit --audit-level=high` et `cargo audit` en CI, Dependabot | GAN‑01, 02, 03 |
| **Version suivante** (P3, efforts faibles) | Restreindre `opener` à l'URL des releases et la lecture du presse‑papiers ; retirer `doc/xls/ppt/rtf` de la liste d'ouverture externe ; verrouillage d'inactivité 15 min par défaut + expiration côté Rust ; `on_navigation` ; `object-src 'none'` | GAN‑04, 05, 06, 12, 13 |
| **Moyen terme** (P3, efforts moyens) | Déplacer dictionnaire et états par projet dans la base du compte ; `created_by` et règles de purge pour les projets publics ; secret e‑mail chiffré avant dépôt + filtrage par `local_user_id` ; staging chiffré ; trousseau système hors Windows | GAN‑07, 08, 09, 10, 11, 21 |
| **Hygiène continue** (P4) | `Debug` masqué / `secrecy` ; retirer le nom d'utilisateur des journaux et échapper les noms d'archive ; variables d'environnement de test sous `cfg` ; canonisation de chemin ; refus des chemins UNC ; session dans un seul `Mutex` ; préfixer les `id` nettoyés | GAN‑14 à 20 |
| **Assurance** | Fuzzing (`cargo fuzz`) de `read_index`/`parse_*` et de `read_package` ; test Playwright vérifiant la CSP effective et le refus de navigation ; `SECURITY.md` (politique de divulgation) | — |

---

## 13. Checklist avant mise en production

- [ ] Binaire `ganis.exe` et installateurs signés (Authenticode horodaté), empreintes SHA‑256 publiées.
- [ ] `cargo audit` et `npm audit --omit=dev` sans avis haut/critique non justifié.
- [ ] Workflow CI : `permissions` minimales, actions épinglées par SHA, build de release depuis la CI.
- [ ] `capabilities/default.json` : `opener` limité à l'URL des releases, presse‑papiers limité à la fenêtre `main`.
- [ ] Build de release sans `GANIS_DATA_DIR`/`GANIS_SKIP_STARTUP` actifs ; outils de développement désactivés (vérifier F12 et `--remote-debugging-port`).
- [ ] Verrouillage d'inactivité actif par défaut ; expiration de session côté Rust.
- [ ] `OPENABLE_EXTENSIONS` sans formats binaires Office ni RTF.
- [ ] `on_navigation` restreint à l'origine de l'application.
- [ ] Si Supabase est activé : `.env` absent du dépôt, clé `anon` seule dans le bundle, RLS vérifiée sur l'instance (`select * from pg_policies where tablename='recovery_escrow'`), OTP limité, SMTP dédié, confirmation d'adresse activée.
- [ ] Documentation utilisateur : `.ganix` non chiffré, projets publics partagés et effaçables, clé de secours à ranger hors du poste, limites du multi‑comptes sur un même compte Windows.
- [ ] Builds macOS/Linux : clé d'appareil dans le trousseau système, ou non publiés.
- [ ] `SECURITY.md` avec contact de divulgation.

---

## 14. Score de maturité : **72 / 100**

**Méthode** : 11 domaines pondérés selon leur poids dans le risque d'une application de bureau hors ligne manipulant des données personnelles ; chaque domaine est noté sur son poids selon la grille : 100 % = contrôle complet, vérifié et testé ; 75 % = solide avec écarts mineurs ; 50 % = partiel ; 25 % = embryonnaire ; 0 % = absent. Les contrôles non testés ne reçoivent pas la note pleine.

| Domaine | Poids | Note | Justification |
|---|---|---|---|
| Authentification et sessions | 10 | 7 | Très bon socle ; pas d'expiration, verrouillage désactivé par défaut |
| Autorisation et isolation | 10 | 8 | Isolation privée exemplaire ; projets publics sans propriétaire |
| Cryptographie et protection des données | 15 | 12 | Conception solide ; temporaires et `localStorage` en clair, clé d'appareil en clair hors Windows |
| Validation des entrées et fichiers | 15 | 14 | Import `.ganix` exemplaire ; formats Office anciens |
| WebView, IPC, CSP | 10 | 7 | CSP scripts stricte ; permissions larges, pas de garde de navigation, CSP non testée en exécution |
| Secrets et configuration | 5 | 5 | Aucun secret dans le dépôt ni l'historique ; clé `anon` seule |
| Dépendances et chaîne d'approvisionnement | 10 | 5 | Lockfiles ; avis non traités, `cargo audit` absent |
| Journalisation et erreurs | 5 | 4 | Pas de secret journalisé ; nom d'utilisateur, `Debug` sur secrets |
| CI/CD et SSDF | 10 | 4 | Tests en CI ; aucun contrôle de sécurité, actions non épinglées |
| Distribution, mise à jour, signature | 5 | 2 | Mise à jour manuelle sûre ; aucune signature |
| Tests de sécurité | 5 | 4 | Suites dédiées chiffrement/import/accès ; pas de fuzzing |
| **Total** | **100** | **72** | |

---

## 15. Limites et éléments non vérifiables

- **Analyse statique uniquement** pour la WebView : la CSP effective, l'absence de navigation externe et le comportement du lecteur PDF n'ont pas été observés dans l'application compilée.
- **`cargo audit` non exécuté** : l'état des avis RustSec pour les 400+ crates transitives est inconnu.
- **Supabase** : seules les politiques du fichier `recovery_escrow.sql` ont été lues ; la configuration réelle de l'instance (politiques appliquées, limitation des OTP, durée de validité, SMTP, confirmation d'adresse) n'a pas été consultée.
- **Signature, ASLR/CFG, manifeste Windows, installateurs NSIS/MSI** : aucun binaire de release n'a été analysé.
- **DPAPI** : la robustesse dépend du mot de passe de session Windows et de l'absence de logiciel malveillant ; hors de portée de l'application.
- **Code non commité** : l'arbre de travail a été audité tel quel au 6/12/2026 ; des modifications ultérieures peuvent changer les constats.
- **Fichiers volumineux** non relus ligne à ligne (services métier `world_service.rs`, `structure_service.rs`, etc.) : vérifiés par motifs (SQL dynamique, accès fichiers, contrôles d'accès) ; aucune anomalie trouvée, sans garantie d'exhaustivité.
- **jsdom ≠ Chromium** pour la sonde du nettoyeur (§ 8.3).

---

## 16. Suivi des corrections (6 décembre 2026)

Corrections appliquées dans l'arbre de travail après l'audit (non commitées) :

| Constat | Correction | Fichiers | Vérification |
|---|---|---|---|
| GAN-02 | `react-router-dom` passé en ^7.18.7 (`react-router` 7.18.7) ; `npm audit fix` sans `--force` : `cross-spawn` 7.1.2, `minimatch` 11.0.10 | `package.json`, `package-lock.json` | `npm audit` : **0 vulnérabilité** |
| GAN-03 (partiel) | `permissions: contents: read` au niveau du workflow ; nouveau job `audit` (`npm audit --audit-level=high`, `cargo audit`) | `.github/workflows/playwright.yml` | À observer au prochain push. **Reste** : épingler les actions par SHA, Dependabot |
| GAN-04 (partiel) | `opener:default` remplacé par `opener:allow-open-url` limité à `https://github.com/SauSauN/GANIS/releases*` (plus de `reveal-item-in-dir` côté WebView) | `src-tauri/capabilities/default.json` | **Reste** : lecture du presse‑papiers (utilisée par « Coller » dans les deux fenêtres) |
| GAN-05 | `.doc`, `.xls`, `.ppt`, `.rtf` : confirmation obligatoire à chaque ouverture externe (`documents.confirmActiveContent`), en plus de la marque « venu d'Internet » ; usage conservé | `document_service.rs` (`may_hold_active_content`), `commands/documents.rs`, `src/lib/documents.ts`, `i18n/*/documents.json`, `i18n/*/errors.json` | Test Rust `macro_capable_formats_need_confirmation` |
| GAN-06 (partiel) | Verrouillage d'inactivité **15 min par défaut** (« Jamais » reste possible) ; correction d'un défaut : une valeur absente était lue comme 0 | `src/lib/preferences.ts` | **Reste** : expiration côté Rust |
| GAN-12 (partiel) | Garde de navigation Rust (`navigation-guard`) : seules `tauri://`, `http(s)://tauri.localhost`, `blob:`, `about:` (et `localhost` en debug) sont affichées | `src-tauri/src/lib.rs` | Test Rust `only_the_application_can_be_shown`. **Reste** : `sandbox` de l'`iframe` PDF (à tester dans WebView2) |
| GAN-13 (partiel) | `object-src 'none'` (prod et dev) | `src-tauri/tauri.conf.json` | Aucun `<object>`/`<embed>` dans `src/` |
| GAN-14 | Identifiants et ancres du HTML nettoyé préfixés `doc-` | `src/lib/sanitizeHtml.ts` (+ test) | Vitest |
| GAN-15 | `Debug` retiré des entrées et réponses portant mot de passe, clé de récupération ou secret | `commands/auth.rs`, `commands/users.rs` | Compilation |
| GAN-16 | Nom d'utilisateur retiré du journal ; noms d'entrées d'archive échappés (`{name:?}`) | `commands/packages.rs`, `ganix_service/archive.rs` | Compilation, tests `ganix_service` |
| GAN-18 | Contrôle « hors dossier de données » sur chemins résolus, insensible à la casse sous Windows | `commands/device.rs` | Test `backup_inside_the_data_folder_is_detected` |

**Non corrigés (décision ou travail plus large nécessaire)** : GAN-01 (certificat de signature à obtenir), GAN-07, GAN-08, GAN-09, GAN-10, GAN-11, GAN-17 (variable `GANIS_DATA_DIR` documentée dans le README), GAN-19 (refuser l'UNC empêcherait d'ouvrir un `.ganix` depuis un partage réseau), GAN-20, GAN-21.

**Tests après corrections** : `tsc --noEmit` sans erreur ; ESLint sans remarque sur les fichiers modifiés ; Vitest **470/470** ; `cargo test --lib` : **279 réussis, 0 échec** (5 ignorés : génération des projets de démonstration), sans avertissement de compilation.

---

## 17. Conclusion

GANIS présente un niveau de sécurité **nettement supérieur à la moyenne** des applications de bureau de sa catégorie : la conception cryptographique, l'isolation des projets et la défense contre les fichiers importés malveillants sont réfléchies, documentées dans le code et couvertes par des tests. **Aucune vulnérabilité critique ou haute n'a été confirmée.**

Le travail restant est principalement **opérationnel** : signer ce qui est distribué, instrumenter la chaîne CI (audit npm/cargo, épinglage, permissions), mettre à jour `react-router`, puis resserrer quelques réglages par défaut (verrouillage, permissions WebView, formats ouvrables) et réduire les traces en clair hors des bases chiffrées. Ces actions sont, pour la plupart, à faible effort et feraient passer le score de maturité au‑delà de 85/100.
