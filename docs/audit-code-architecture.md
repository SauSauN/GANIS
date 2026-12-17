# Audit de la qualité du code et de l'architecture — GANIS

*Date : 17 décembre 2026 · Branche `nauS` (arbre de travail, modifications non commitées comprises) · Audit en lecture seule : aucun fichier du projet n'a été modifié.*

---

## PARTIE 1 — Synthèse technique

### Chiffres clés

| Mesure | Valeur |
|---|---|
| Fichiers suivis par git | 996 |
| Fichiers de code analysés | 566 TS/TSX (`src`, `tests`, `scripts`) · 115 Rust · 5 CSS · 65 SQL |
| Lignes de code | TS 44 456 · TSX 70 294 · Rust 43 518 · CSS 2 114 · SQL 2 935 → **≈ 163 000** |
| Fonctions examinées | 11 528 TS/TSX (callbacks compris) · 1 833 Rust (dont 1 290 hors tests) |
| Composants React examinés | ≈ 569 |
| Commandes IPC Tauri | 277 (36 fichiers `commands/`) |
| Code dupliqué | ≈ 6 280 lignes dans des blocs identiques d'au moins 10 lignes (≈ 4 % du code applicatif), 45 groupes principaux |
| Fonctions complexes (TS) | 252 avec complexité cyclomatique > 15 (99 > 30) · 212 avec complexité cognitive > 25 |
| Fonctions longues | TS : 290 > 80 lignes, 128 > 150, 38 > 300 · Rust (hors tests) : 27 > 80 lignes |
| Fichiers volumineux | 78 > 500 lignes · 18 > 1 000 lignes |
| `any` explicites | **0** |
| `as unknown as` | 49 (dont la majorité pour relâcher le typage de `t` d'i18next) |
| `eslint-disable` | 50, tous pour `react-hooks/exhaustive-deps` |
| `unwrap()/expect()` Rust hors tests | 7 (5 `expect` sur des catalogues JSON embarqués) |

### Problèmes par priorité

| Priorité | Nombre |
|---|---|
| P0 — Critique | **0** |
| P1 — Élevée | 7 |
| P2 — Moyenne | 20 |
| P3 — Faible | 10 |

### État des vérifications

| Vérification | Résultat |
|---|---|
| `tsc --noEmit` | ✅ 0 erreur |
| `eslint .` | ✅ 0 erreur, 0 avertissement (mais 50 désactivations locales, voir A-05) |
| `vitest run` | ✅ 84 fichiers, **533 tests réussis**, 0 échec (46 s) |
| `vite build` (vers un dossier temporaire) | ✅ réussi, avertissement « chunks > 500 kB » |
| `prettier --check src tests` | ⚠️ 17 fichiers signalés (9 sources + 8 types générés ; voir C-10) |
| `npm audit --omit=dev` | ✅ 0 vulnérabilité |
| `cargo test --lib` (309 tests) | ⛔ **non exécuté** : l'éditeur de liens MSVC (`link.exe`) est absent de cette machine |
| `cargo clippy` | ⛔ **non exécuté** (même cause) |
| Tests Playwright (81 tests, 4 fichiers) | ⛔ **non exécutés** : ils pilotent l'exécutable compilé |

### Principaux risques techniques

1. **Duplication Lieux / Monde de bout en bout** (interface, magasins, services Rust) : chaque correction doit être faite deux fois.
2. **Frontière IPC typée à la main** : 13 types générés depuis Rust (ts-rs) contre ≈ 135 types TypeScript recopiés à la main ; une dérive entre Rust et l'interface ne sera vue qu'à l'exécution.
3. **Composants « dieu »** : `PlotBoard`, `StructureNodeView`, `Workspace`, `PlotTimelineView`, `StructurePlanView` dépassent 780 lignes et une complexité cyclomatique de 110.
4. **Filet de sécurité local incomplet** : Rust non testable sur ce poste, et la CI ne lance ni ESLint, ni Prettier, ni Clippy, ni rustfmt.

### Points forts constatés (à préserver)

- Sécurité de haut niveau : SQL toujours paramétré (les noms de tables dynamiques passent par une liste blanche ou `quote_ident`), bases de projet SQLCipher, CSP stricte sans `unsafe-inline` pour les scripts en production, capacités Tauri minimales (ouverture d'URL limitée aux releases GitHub), chemins de fichiers obtenus uniquement par les dialogues natifs, import `.ganix` protégé (nombre d'entrées, taille, ratio de compression, `enclosed_name`), HTML Word nettoyé par `sanitizeHtml` avant `dangerouslySetInnerHTML`.
- Couche d'accès unique : tous les appels `invoke` passent par `src/lib/api/` (une seule exception, `WindowControls.tsx:76`).
- Erreurs typées et traduisibles de bout en bout (`AppError` → `ApiError`), détail technique jamais envoyé à l'interface.
- Rust très propre : 7 `unwrap/expect` hors tests, 44 transactions, aucun `TODO` ni code commenté.
- Zéro `any`, `strict` activé, 533 tests unitaires verts, ADR tenus à jour (`docs/adr/`).

### Limites des mesures

- **Complexité** calculée par un script maison sur l'AST TypeScript (if, boucles, `case`, `catch`, ternaires, `&&`, `||`, `??`). Pour un composant, les callbacks imbriqués sont **inclus** dans son score : les chiffres des composants sont donc des majorants, utiles pour comparer, pas des valeurs SonarQube.
- **Rust** : longueur des fonctions mesurée par comptage d'accolades ; « br » = nombre approximatif de branches.
- **Duplication** : fenêtres glissantes de 10 lignes normalisées (chaînes et nombres neutralisés, imports et lignes triviales ignorés). Les copies modifiées en profondeur échappent à la mesure.
- **Fichiers « jamais importés »** : les vues chargées par `lazy(() => import())` apparaissent faussement comme inutilisées ; seules les vérifications manuelles sont retenues dans ce rapport.
- Aucune mesure de couverture (Vitest n'est pas configuré pour `--coverage`).

---

## PARTIE 2 — Cartographie du projet

### Technologies réellement utilisées (vérifiées dans le code)

| Couche | Technologies |
|---|---|
| Bureau | Tauri 2 (plugins opener, dialog, clipboard-manager, single-instance), WebView2 |
| Interface | React 19, React Router 7, Zustand 5 (≈ 30 magasins), Tailwind 4 + composants shadcn / Base UI, TipTap 3 (éditeur de notes), @xyflow/react (graphes), dnd-kit, @tanstack/react-virtual, i18next (fr/en, 46 fichiers de traduction par langue) |
| Exports / imports | pdfmake, docx, jszip, mammoth (Word → HTML), EPUB maison, Fountain (scénario) |
| Orthographe | hunspell-asm dans un Web Worker |
| Données | Rust + sqlx 0.8, SQLite (`app.db`) et SQLCipher (une base chiffrée par projet), 64 migrations embarquées |
| Sécurité | Argon2id, ChaCha20-Poly1305, SHA-256, zeroize, DPAPI (clé d'appareil Windows) |
| Format portable | `.ganix` / `.ganixpkg` : ZIP + XML (quick-xml) avec empreintes |
| Service distant | Supabase (récupération du mot de passe par e-mail, optionnelle) |
| Tests | Vitest + Testing Library + jsdom ; Playwright (pilote `ganis.exe` par le port de débogage WebView2) ; tests Rust `#[test]`/`#[tokio::test]` |
| Outillage | ESLint 10 (typescript-eslint, react-hooks), Prettier, ts-rs (types générés), GitHub Actions |

### Architecture

```text
src/ (React)                                         src-tauri/src/ (Rust)
├─ pages/        12 écrans (Workspace, Dashboard…)   ├─ lib.rs        démarrage + enregistrement des 277 commandes
├─ components/   ≈ 300 fichiers, 30 dossiers métier  ├─ commands/     36 fichiers, couche d'entrée IPC
│   └─ workspace/modules.ts  registre des modules    ├─ services/     44 fichiers, logique métier par domaine
├─ stores/       ≈ 30 magasins Zustand               ├─ security/     crypto, clé d'appareil, clé de récupération
├─ lib/          157 fichiers : logique pure,         ├─ db/           pools, migrations
│   ├─ api/      SEUL point d'appel à Rust (invoke)  ├─ models/       User, Project, Package (→ ts-rs)
│   └─ coherence/ moteur de règles                   ├─ state.rs      AppState (pools, session, clé)
├─ types/        index.ts (manuel) + generated/      └─ error.rs      AppError (code, clé i18n, détail)
└─ i18n/
```

### Dépendances entre couches (imports à l'exécution, interface)

| Sens | Nombre | Commentaire |
|---|---|---|
| components → components | 1 264 | |
| components → lib | 874 | sain : la logique pure est dans `lib/` |
| components → stores | 266 | |
| stores → lib | 75 | |
| **lib → stores** | **23** | inversion : `lib/documents.ts`, `ganixExport.ts`, `notify.ts`, `panelActions.ts`, `search.ts`, `trash.ts` |
| pages → components/lib/stores | 161 | |

**Fichiers les plus utilisés** : `lib/utils.ts` (175), `ui/button.tsx` (143), `lib/api/index.ts` (109), `lib/errors.ts` (101).
**Fichiers qui importent le plus** : `StructureNodeView.tsx` (60 modules), `Workspace.tsx` (50), `UniverseLinksCard.tsx` (32).

### Dépendances circulaires

- **Cycle de 8 magasins** passant par `lib/trash.ts` : `locationStore` → `characterStore`, `placeLinkStore`, `worldLinkStore` ; `worldStore` → `characterStore`, `worldLinkStore` ; tous → `lib/trash.ts` (`announceDeletion`) → magasins (`refreshAfterRestore`). Il fonctionne grâce à l'évaluation paresseuse des hooks, mais un accès au niveau module romprait l'initialisation.
- `NovelSheetCards.tsx` ↔ `WritingToday.tsx` (cycle de 2).
- Rust : aucun cycle problématique (`commands` → `services` → `db`/`security`).

---

## PARTIE 3 — Analyse des fichiers

> Fichiers retenus pour leur taille **et** leur complexité ou leur nombre de responsabilités. Les fichiers longs mais cohésifs (données de thèmes, catalogues, tests, jeux de démonstration) sont signalés comme acceptables.

| Fichier | Rôle actuel | Lignes | Problèmes | Recommandation |
|---|---|---|---|---|
| `src/components/plot/PlotBoard.tsx` | Tableau des intrigues : affichage, sélection, clavier, glisser-déposer, dialogues, édition | 1 269 | Composant unique de 1 173 lignes, CC ≈ 285, cognitive ≈ 499, 12 `useState`, 15 `useMemo/useCallback`, gestionnaire clavier CC 36 | Extraire `usePlotBoardKeyboard`, `usePlotSelection`, le rendu d'une carte événement (callback de 145 lignes l. 998) en `PlotEventCard` |
| `src/components/workspace/views/StructureNodeView.tsx` | Fiche d'un nœud du découpage (toutes formes de projet) | 1 177 | 1 071 lignes, CC ≈ 213, importe 60 modules, chunk de 101 kB | Découper par type de projet (roman / manga / série) et par section ; un registre de sections comme `modules.ts` |
| `src/pages/Workspace.tsx` | Écran de travail : disposition, onglets **et** écran unique, raccourcis, fermeture, suivi d'écriture | 1 122 | 997 lignes, **17 magasins**, **16 `useEffect`**, deux modes d'affichage coexistants | Extraire `useWorkspaceLayout`, `useWorkspaceShortcuts`, `useCloseQueue`, `useProjectLifecycle` ; isoler le mode onglets |
| `src/components/plot/PlotTimelineView.tsx` | Frise chronologique des intrigues | 1 027 | 903 lignes, CC ≈ 192 ; deux callbacks de rendu de 93 et 54 lignes | Extraire calcul de placement (pur, testable) et `TimelineLane` |
| `src/components/workspace/views/StructurePlanView.tsx` | Plan du découpage | 912 | `renderRow` de 251 lignes (CC 39) défini dans le composant | `renderRow` → composant `PlanRow` mémoïsé |
| `src/components/workspace/views/RelationsView.tsx` | Vue des relations | 975 | Composant de 432 lignes, CC ≈ 92 | Séparer filtres, liste et graphe |
| `src/pages/Dashboard.tsx` | Tableau de bord | 709 | 653 lignes, 12 `useState` | Extraire grille de projets, filtres, dialogues |
| `src/components/gallery/ProjectGalleryBoard.tsx` | Galerie d'images | 735 | 15 `useState`, CC ≈ 136, aucun `useMemo` | Regrouper l'état dans un `useReducer` ou un hook |
| `src/components/documents/DocumentsCard.tsx` | Documents d'un nœud | 684 | 610 lignes, imbrication 6 | Extraire liste, import, versions |
| `src/components/layout/MenuBar.tsx` | Barre de menus | — | 471 lignes, CC ≈ 89 : menus déclarés en JSX conditionnel | Décrire les menus en données (tableau d'entrées) |
| `src/lib/preferences.ts` | Préférences locales | 859 | 74 exports, 15 hooks ; mais `localStorage` est aussi lu directement dans 16 autres fichiers | Faire de ce module le seul accès au stockage local |
| `src/types/index.ts` | Types de l'interface | 1 302 | ≈ 135 types recopiés des structures Rust | Voir A-02 |
| `src/lib/colorTheme.ts` | Thèmes intégrés | 747 | Signalé par l'outil de duplication, mais ce sont des **données** (palettes) | Acceptable ; éventuellement déplacer en JSON |
| `src-tauri/src/services/world_service.rs` | Fiches du monde | 1 831 | Duplique `location_service.rs` (voir D-01) ; 5 `expect` | Mutualiser la logique commune |
| `src-tauri/src/services/structure_service.rs` | Découpage | 1 747 | `set_levels` 130 l., `create_node` 109 l. | Extraire validations et calcul des positions |
| `src-tauri/src/services/manga_service.rs` | Manga | 903 | `save_page_script` 209 l., ≈ 42 branches | Découper : validation, différentiel des cases, écriture |
| `scripts/seed-demo-projects.ts` | Ancien script de démonstration | 1 955 | `seedNovel` 837 l., `seedManga` 742 l. ; les démos passent désormais par `cargo test seed_demo_*` | Vérifier s'il est encore utilisé ; sinon le supprimer (YAGNI) |
| `src-tauri/src/services/demo_service/*` | Projets de démonstration | 1 599 + 1 004 | Longs mais cohésifs (données) | Acceptable |

---

## PARTIE 4 — Analyse détaillée des fonctions

### Fonctions pures (`lib/`) — les plus rentables à refactoriser, car testables

| Fonction | Emplacement | Lignes | CC / cognitive | Problème | Refactoring proposé | Priorité |
|---|---|---|---|---|---|---|
| `buildScriptExport` | `src/lib/manga.ts:572` | 167 | 64 / 133 | Parcourt volumes, chapitres, pages, cases et produit le document dans la même boucle, avec les variantes lettrage / sans lettrage | Une fonction par niveau (`exportVolume`, `exportPage`, `exportPanel`) et un objet d'options au lieu des drapeaux | P2 |
| `normalizePlot` | `src/lib/plot.ts:132` | 131 | 59 / 79 | Nettoie chaque champ d'un graphe d'intrigue en ligne, une condition par champ | Un normaliseur par entité (`normalizeEvent`, `normalizeLane`…) composé | P2 |
| `documentToPdf` | `src/lib/novelExport.ts:323` | 115 | 51 / 105 | Mise en page, styles et conversion des blocs mêlés ; imbrication 5 | Table `blockType → convertisseur`, partagée avec `documentToDocx` | P2 |
| `documentToDocx` | `src/lib/novelExport.ts:154` | 126 | 39 / 107 | Même structure que `documentToPdf` (callback `blocks.forEach` CC 25) | Idem : même table de convertisseurs, deux « rendus » | P2 |
| `buildContext` | `src/lib/coherence/context.ts:54` | 98 | 44 / 73 | Construit tous les index du moteur de cohérence d'un bloc | Un constructeur d'index par domaine | P2 |
| `summarize` | `src/lib/workCalendar.ts:175` | 108 | 43 / 54 | Agrégations multiples dans une boucle | Fonctions d'agrégation séparées | P3 |
| `buildFamilyTree` / `withGhosts` | `src/lib/familyTree.ts:41`, `:215` | 121 / 99 | 42 / 103, 39 / 62 | Imbrication 6 ; algorithme de graphe non documenté | Commenter l'algorithme (générations, « fantômes ») ; extraire le parcours | P2 |
| `buildTimeResolver` | `src/lib/coherence/time.ts:77` | 72 | 41 / 69 | Courte mais très dense | Documenter les règles de résolution du temps | P3 |
| `parseFountain` | `src/lib/screenplayImport.ts:108` | 103 | 40 / 62 | Analyseur à états implicite | Machine à états explicite (`state` + table de transitions) | P3 |
| `refreshAfterRestore` | `src/lib/trash.ts:136` | 76 | 40 / 42 | `switch` géant qui connaît tous les magasins → cause du cycle d'imports | Inverser : chaque magasin s'abonne à un événement « restauré » | P2 |
| `computeIssues` | `src/lib/plot.ts:490` | 85 | 39 / 60 | Toutes les règles d'intrigue dans une fonction | Une fonction par règle, liste de règles | P3 |

### Composants et magasins

| Élément | Emplacement | Lignes | CC / cognitive | Problème | Refactoring proposé | Priorité |
|---|---|---|---|---|---|---|
| `PlotBoard` | `src/components/plot/PlotBoard.tsx:97` | 1 173 | 285 / 499 | Voir Partie 3 | Hooks + sous-composants | P1 |
| `onKeyDown` de `PlotBoard` | `PlotBoard.tsx:552` | 67 | 36 / 56 | Raccourcis codés en `if` successifs | Table `touche → action` (comme `lib/panelKeyboard.ts`) | P2 |
| `StructureNodeView` | `.../views/StructureNodeView.tsx:107` | 1 071 | 213 / 315 | Voir Partie 3 | Registre de sections | P1 |
| `Workspace` | `src/pages/Workspace.tsx:126` | 997 | 150 / 218 | 17 magasins, 16 effets | Hooks dédiés | P1 |
| `PlotTimelineView` | `src/components/plot/PlotTimelineView.tsx:125` | 903 | 192 / 327 | Voir Partie 3 | Calcul pur + `TimelineLane` | P1 |
| `renderRow` | `.../views/StructurePlanView.tsx:469` | 251 | 39 / 47 | Fonction de rendu recréée à chaque rendu, non mémoïsable | Composant `PlanRow` + `memo` | P2 |
| `SceneScriptCard` | `src/components/series/SceneScriptCard.tsx:80` | 422 | 94 / 188 | Imbrication 5, clavier CC 23 (l. 166) | Extraire l'éditeur de lignes de scénario | P2 |
| `SideBarNotes` | `src/components/notes/SideBarNotes.tsx:134` | 385 | 67 / 163 | Imbrication 6 ; rendu d'élément de 145 lignes (l. 356) | `NoteTreeItem` | P2 |
| magasin des notes | `src/stores/noteStore.ts:73` | 223 | 44 / 82 | Une seule fabrique pour dossiers, notes et pense-bêtes | Découper en tranches (`slices`) Zustand | P2 |
| magasin des projets | `src/stores/projectStore.ts:118` | 315 | 16 / 32 | Long, et blocs répétés (l. 267, 386, 411) | Extraire les mises à jour optimistes communes | P2 |

### Rust (hors tests)

| Fonction | Emplacement | Lignes | Branches ≈ | Problème | Refactoring proposé | Priorité |
|---|---|---|---|---|---|---|
| `save_page_script` | `services/manga_service.rs:311` | 209 | 42 | Validation, différentiel des cases et écriture SQL dans une fonction | `validate_script`, `diff_panels`, `write_panels` | P2 |
| `search` | `services/search_service.rs:186` | 145 | 28 | Une requête par type d'élément, assemblées à la main | Une fonction par source, résultat fusionné | P2 |
| `set_levels` | `services/structure_service.rs:817` | 130 | 29 | Validation + migration des niveaux existants | Séparer validation et réaffectation | P2 |
| `create_node` | `services/structure_service.rs:954` | 109 | 21 | Calcul de position, numérotation, insertion | Extraire le calcul de position (pur, testable) | P3 |
| `encrypt_legacy_project` | `services/project_storage.rs:603` | 110 | 22 | Chemin critique (migration de données), long | Documenter chaque étape et ses points de reprise | P2 |
| `sync_locked` | `services/system_note_service.rs:558` | 106 | 27 | Synchronisation de notes système | Découper par type de note | P3 |
| `save_scene_script` | `services/series_service.rs:170` | 99 | 25 | Même schéma que `save_page_script` | Mutualiser le différentiel ligne à ligne | P3 |
| `restore` | `services/trash_service.rs:422` | 90 | 27 | Un bras par type d'élément | Trait `Restorable` ou table de fonctions | P3 |
| `clean_input` (×6) | `location_service.rs:427`, `relation_service.rs:144`… | 79–82 | ≈ 19 | Même schéma de nettoyage champ par champ dans 6 services | Petits validateurs réutilisables (`trim_max`, `opt_text`…) | P2 |

---

## PARTIE 5 — Rapport des duplications

| ID | Groupe | Fichiers | Similarité | Mutualisation possible | Risque d'une fusion |
|---|---|---|---|---|---|
| D-01 | **Lieux ↔ Monde (pile complète)** | `LocationFields`/`WorldFields`, `LocationSheet`/`WorldSheet`, `LocationSettingsSection`/`WorldSettingsSection`, `LocationVisuals`/`WorldVisuals`, `LocationCreateView`/`WorldCreateView`, `LocationEditView`/`WorldEditView`, `LocationListView`/`WorldListView`, `LocationTypePicker`/`WorldTypePicker`, `placeLinkStore`/`worldLinkStore`, `location_service.rs`/`world_service.rs` | Très forte : ≈ 400 lignes en blocs identiques côté interface, ≈ 60 côté Rust | Composants génériques paramétrés par un « descripteur de fiche » (champs, libellés, API) ; en Rust, fonctions communes pour types personnalisés, visuels et galerie | Les deux domaines divergent déjà (catalogues du monde) : mutualiser le **socle** (champs, visuels, réglages), pas les spécificités |
| D-02 | Vues d'édition des fiches | `CharacterEditView`, `LocationEditView`, `WorldEditView` | Forte (≈ 50 lignes identiques) | Hook `useSheetEditor` (chargement, sauvegarde, file des modifications, sortie) | Faible |
| D-03 | Sélecteur d'image | `PortraitPicker`, `LocationVisuals`, `WorldVisuals`, `GalleryField`/`LocationGallery` | Forte (glisser-déposer, `onDrop`) | Composant `ImageDropZone` | Faible |
| D-04 | Lecture continue / continuité | `ManuscriptView` ↔ `StoryReadView` ; `manga/ContinuityView` ↔ `structure/StoryContinuityView` | Moyenne à forte | Composant de lecture partagé avec un « fournisseur d'entrées » par type de projet | Moyen : mises en page propres à chaque format |
| D-05 | Pages d'authentification | `Recover` ↔ `RecoverEmail`, `Login` ↔ `Register` | Moyenne | Mise en page `AuthLayout` + champ mot de passe partagé | Faible |
| D-06 | Historique / corbeille | `HistoryView` ↔ `TrashView` | Moyenne | Liste datée générique | Faible |
| D-07 | Menus | `ContextMenu` ↔ partie de `WorkspaceTabs` | Moyenne | Réutiliser `ContextMenu` | Faible |
| D-08 | Fonctions utilitaires des magasins | `messageOf` (8 magasins), `upsert` (8), `reset`, `reload`, `sortByName` | Quasi identiques | `lib/storeHelpers.ts` (`messageOf`, `upsertSorted`) | Faible |
| D-09 | Relâchement du typage i18n | 49 `t as unknown as (key: string…) => string` | Identiques | Un hook `useLooseT(namespace)` unique | Faible |
| D-10 | Utilitaires de libellés | `characterName` (7 fichiers), `locationName` (7), `nameOf` (13), `minutes` (6) | Forte | `lib/labels.ts` | Faible ; vérifier que les formats attendus sont bien les mêmes |
| D-11 | Rust : accès à la base du projet | `async fn project_pool` recopiée dans **19** fichiers `commands/` | Identique (une ligne de délégation) | La supprimer et appeler `project_storage::pool_for_request` | Aucun |
| D-12 | Rust : erreurs locales | `fn not_found()` dans 15 services, `invalid` dans 11 | Identiques au message près | Constructeurs sur `AppError` (`AppError::not_found_key("…")`) | Faible |
| D-13 | Rust : dialogue « Enregistrer sous » | 12 occurrences du canal `oneshot` + `save_file`/`pick_file` dans 6 fichiers `commands/` | Forte | `commands::dialogs::save_as(app, title, name, filters)` | Faible |
| D-14 | Rust : différentiel de lignes de scénario | `manga_service::save_page_script` ↔ `series_service::save_scene_script` | Moyenne | Fonction de différentiel générique | Moyen : schémas différents |
| D-15 | Styles répétés | Cadre vide `rounded-xl border border-dashed px-6 py-1[24] …` (16 fichiers) ; icône de recherche dans un champ (10 fichiers) ; étiquette `text-xs font-semibold tracking-wide …` (10) ; pastille `rounded-full border px-2 py-0.5 text-xs` (11) | Identiques | Composants `EmptyFrame` (conforme à la règle « cadre vide = icône + texte »), `SearchInput`, `SectionLabel`, `Chip` | Faible |
| D-16 | Couleurs en dur | 137 couleurs hexadécimales hors fichiers de thème : `lib/notes.ts` (34), `lib/structure.ts` (17), `AppearanceSection.tsx` (17), `lib/relations.ts` (12) | — | Ce sont surtout des palettes proposées à l'utilisateur (légitimes). À centraliser dans un module `palettes.ts` ; les vues (`SeriesReadView`, `FilmBoardView`) devraient utiliser les variables du thème | Faible |
| D-17 | Valeurs arbitraires Tailwind | 121 (`max-w-[137.5rem]` ×12, `[112.5rem]` ×10, `[0.95rem]` ×9) | — | Jetons dans `@theme` (`--width-page-wide`, etc.) | Faible |

---

## PARTIE 6 — Rapport d'architecture

### A-01 · Le registre de modules est bon, mais les gros écrans le contournent (P1)
`components/workspace/modules.ts` décrit les modules, mais `Workspace.tsx` (17 magasins) et `StructureNodeView.tsx` (60 imports) concentrent la connaissance de tous les domaines. Toute nouvelle fonctionnalité oblige à modifier ces deux fichiers (violation d'Open/Closed). **Recommandation** : étendre le registre pour que chaque module déclare ses sections, raccourcis et actions de cycle de vie.

### A-02 · Frontière IPC typée à la main (P1)
ADR 0005 a introduit ts-rs, mais seuls 13 types (`Project`, `UserPublic`, `ThemeData`…) sont générés ; ≈ 135 types de `src/types/index.ts` recopient des structures Rust (`Character`, `Location`, `StructureNode`…). La CI vérifie que les types générés sont à jour ; elle ne peut rien vérifier pour les autres. **Recommandation** : générer progressivement les types des modèles les plus échangés (personnages, lieux, structure), en commençant par ceux qui changent le plus.

### A-03 · Inversion `lib → stores` et cycle des magasins (P2)
Six modules de `lib/` importent des magasins ; `lib/trash.ts` connaît tous les magasins pour les rafraîchir. **Recommandation** : un petit bus d'événements (`trashEvents.emit("restored", kind)`) auquel chaque magasin s'abonne, ce qui supprime le cycle et rend `lib/` réellement pur.

### A-04 · Deux modes d'affichage coexistent (P2)
Le commit 603d06f a introduit l'« écran unique », mais le mode onglets (`WorkspaceTabs.tsx`, 744 lignes) reste branché dans `Workspace.tsx` (`singleScreen ? … : …`, l. 989). Chaque évolution de l'espace de travail doit être pensée deux fois. **Recommandation** : décider si le mode onglets reste une option ; sinon, le retirer.

### A-05 · Dépendances de hooks désactivées (P1)
50 `eslint-disable … react-hooks/exhaustive-deps`. Chacune est une fermeture potentiellement périmée (valeur lue d'un rendu précédent). **Recommandation** : revoir chaque cas ; la plupart se résolvent par `useEffectEvent` (React 19) ou par un `ref` explicite, avec un commentaire justifiant les exceptions restantes.

### A-06 · Couche `commands` pas toujours mince (P3)
Les commandes enregistrent l'historique (`history::snapshot_before`, `history::record`) autour de l'appel au service, hors transaction : si la mise à jour échoue après `snapshot_before`, une capture orpheline reste. **Recommandation** : déplacer l'historique dans le service, dans la même transaction.

### A-07 · Persistance locale dispersée (P2)
`lib/preferences.ts` existe, mais `localStorage` est lu dans 16 autres fichiers, souvent suivi d'un `JSON.parse` (33 sites). **Recommandation** : un accès unique typé (`readJson(key, validator, fallback)`).

### A-08 · Sur-ingénierie et YAGNI
Peu de sur-ingénierie constatée : les abstractions existantes (`api/`, `AppError`, registre de modules, modèle d'onglets pur `tabLayout.ts`) sont justifiées. Candidats YAGNI : `scripts/seed-demo-projects.ts` (remplacé par les `seed_demo_*` Rust ?), `components/ui/select.tsx` et `ui/textarea.tsx` (aucun import trouvé), le mode onglets (A-04).

### Principes SOLID et de conception — violations concrètes seulement

| Principe | Constat |
|---|---|
| SRP | Composants « dieu » (Partie 3) ; `noteStore` gère trois entités |
| OCP | Ajout d'un type d'élément = modifier `trash.ts`, `trash_service::restore`, `search_service::search`, `StructureNodeView` |
| DRY | D-01 à D-15 |
| Low coupling | `Workspace` dépend de 17 magasins |
| Explicit over implicit | 49 `as unknown as`, 27 `catch` vides |
| LSP / ISP / DIP | Pas de violation gênante constatée (pas d'héritage ; services Rust appelés directement, ce qui est adapté à la taille du projet) |

---

## PARTIE 7 — Rapport de documentation

### Documentation du projet

| Document | État |
|---|---|
| `README.md` (490 lignes) | Complet (installation, scripts, architecture, format `.ganix`, tests, contributions) mais **périmé** : il présente encore les jeux vidéo et jeux de rôle (l. 15), retirés au commit a9c1c60, et décrit en détail la barre d'onglets (l. 109-113) alors que l'écran unique est devenu la norme (603d06f). Les scripts `lint`, `format`, `format:check` et `types` ne figurent pas dans le tableau des scripts |
| `docs/adr/` (6 ADR) | Bon niveau ; aucune ADR sur l'écran unique ni sur le retrait des types jeu |
| `FONCTIONNALITES.md`, `AUDIT_SECURITE.md` | Volumineux (57 et 68 ko) à la racine ; à ranger dans `docs/` |
| `.env.example` | Clair, avertit contre la clé `service_role` |
| Variables d'environnement de test (`GANIS_DEVTOOLS_PORT`, `GANIS_SKIP_STARTUP`) | Documentées dans le code (`lib.rs`), à reprendre dans la section Tests du README |

### Commentaires dans le code

- Densité : ≈ 10 % (interface) et 11 % (Rust), en français, globalement utiles : ils expliquent le **pourquoi** (ex. `vite.config.ts`, `Cargo.toml`, `error.rs`, `client.ts`).
- Aucun code commenté, un seul `TODO` sur tout le projet.
- **À alléger** : les JSDoc qui paraphrasent l'état dans `Workspace.tsx` (« Module sélectionné dans la barre de gauche », « État d'ouverture du panneau du milieu »). Un bon nom suffit.
- **À ajouter** : `lib/familyTree.ts` (générations, nœuds « fantômes »), `lib/coherence/time.ts` (règles de résolution), `services/project_storage.rs::encrypt_legacy_project` (étapes et reprise après interruption), `PlotBoard` (modèle de sélection et clavier).
- **À vérifier** : les commentaires et libellés qui mentionnent encore les onglets ou les types jeu après les deux derniers commits.

---

## PARTIE 8 — Rapport de sécurité et performances

### Sécurité — aucun problème critique

| Domaine | Constat | Preuve |
|---|---|---|
| Injection SQL | ✅ Valeurs toujours liées (`.bind`) ; les noms de tables dynamiques viennent d'une liste blanche (`glossary_service.rs:140`) ou de `quote_ident` (`ganix_service/mod.rs:363`). Les 106 `format!` SQL n'interpolent que des constantes | Revue des 106 sites |
| XSS | ✅ 5 `dangerouslySetInnerHTML`, tous alimentés par `sanitizeHtml` (liste blanche de balises) ou `textToHtml` (échappement). La CSP de production interdit les scripts en ligne | `DocumentViewer.tsx:322`, `useManuscript.ts:79`, `novel.ts:85` |
| Système de fichiers | ✅ Aucune commande IPC n'accepte de chemin libre : tous viennent des dialogues natifs | `commands/documents.rs`, `novel.rs` |
| Archives importées | ✅ Limites d'entrées, de taille totale et de ratio, `enclosed_name`, vérification des empreintes | `ganix_service/archive.rs:27-167` |
| Capacités Tauri | ✅ Minimales ; `opener` limité aux releases GitHub | `capabilities/default.json` |
| Secrets | ✅ Aucun secret suivi par git ; `.env.example` sans valeur réelle ; la clé Supabase utilisée est la clé publique, protégée par RLS | `.env.example`, `supabase/` |
| Dépendances | ✅ `npm audit` : 0 ; la CI lance `cargo audit` (2 avis ignorés et justifiés dans l'ADR 0001) | |
| Point d'attention (P3) | `dangerousDisableAssetCspModification: ["style-src"]` et `'unsafe-inline'` pour les styles : nécessaires aux styles dynamiques, à garder sous surveillance | `tauri.conf.json` |
| Point d'attention (P3) | 33 `JSON.parse` sur des données locales ou de glisser-déposer sans validation de schéma (risque de plantage, pas de sécurité) | `SideBarNotes.tsx:247`, `Diagram.tsx:499` |

### Gestion des erreurs

- 27 `catch` vides ou `.catch(() => {})` dans l'interface : certains sont voulus (fenêtres, presse-papiers), mais aucun n'est commenté. À documenter ou à remonter à `recordError`.
- Rust : environ 98 `let _ = …`, dont l'historique (`history::record` renvoie `()` et avale ses erreurs) : choix délibéré, à écrire en tête de `history_service.rs`.
- Les magasins vérifient `get().projectId !== projectId` avant d'écrire : bonne protection contre les réponses tardives après un changement de projet.

### Performances

| ID | Constat | Impact | Recommandation |
|---|---|---|---|
| PF-01 | Bundle principal **≈ 3 Mo** (`index-*.js`), 7,4 Mo de JS au total ; pdfmake (1,3 Mo) et ses polices (0,8 Mo) sont bien séparés | Démarrage de la fenêtre principale | `manualChunks` / chargement paresseux de TipTap, @xyflow, date-fns locales ; mesurer avec `rollup-plugin-visualizer` |
| PF-02 | 75 appels `std::fs` bloquants dans des commandes `async` ; 3 `spawn_blocking` seulement | Lecture de documents volumineux ou export `.ganix` qui bloque un fil du runtime | `tokio::task::spawn_blocking` pour les E/S de plus de quelques Mo |
| PF-03 | Fonctions de rendu non mémoïsables (`renderRow` de 251 l.), 5 `memo` seulement pour ≈ 569 composants | Re-rendus des longues listes (plan, frise) | `memo` sur les lignes et cartes de liste ; la virtualisation existe déjà (`useListVirtualizer`) |
| PF-04 | `ProjectGalleryBoard` : 15 `useState`, aucun `useMemo` | Tris et filtres recalculés à chaque rendu | `useMemo` sur les listes dérivées |
| PF-05 | 52 `key={index}` | Surtout des listes statiques (pastilles de couleur, cases de grille) : risque faible ; à corriger pour les listes éditables (`DocumentsCard.tsx:476`) | |

---

## PARTIE 9 — Tableau global des corrections

| ID | Prio | Fichier | Fonction / Élément | Problème | Correction recommandée |
|---|---|---|---|---|---|
| C-01 | P1 | `components/locations/*`, `components/world/*`, `stores/placeLinkStore.ts`, `stores/worldLinkStore.ts`, `services/location_service.rs`, `services/world_service.rs` | Fiches Lieux / Monde | Duplication de la pile complète (D-01) | Socle commun paramétré par un descripteur de fiche |
| C-02 | P1 | `src/types/index.ts` | ≈ 135 types | Types IPC recopiés à la main (A-02) | Générer avec ts-rs, par lots |
| C-03 | P1 | `components/plot/PlotBoard.tsx` | `PlotBoard` | 1 173 lignes, CC ≈ 285 | Hooks clavier / sélection, `PlotEventCard` |
| C-04 | P1 | `components/workspace/views/StructureNodeView.tsx` | `StructureNodeView` | 1 071 lignes, 60 imports | Registre de sections par type de projet |
| C-05 | P1 | `pages/Workspace.tsx` | `Workspace` | 17 magasins, 16 effets | `useWorkspaceLayout`, `useWorkspaceShortcuts`, `useCloseQueue` |
| C-06 | P1 | 50 fichiers | `useEffect` / `useCallback` | `exhaustive-deps` désactivée (A-05) | Revue au cas par cas, `useEffectEvent` |
| C-07 | P1 | `.github/workflows/playwright.yml`, poste local | CI / outillage | Ni ESLint, ni Prettier, ni Clippy, ni rustfmt en CI ; tests Rust impossibles sans MSVC sur ce poste | Ajouter `npm run lint`, `format:check`, `cargo clippy -D warnings`, `cargo fmt --check` ; documenter l'installation des Build Tools |
| C-08 | P2 | `components/plot/PlotTimelineView.tsx` | `PlotTimelineView` | 903 lignes, CC ≈ 192 | Calcul de placement pur + `TimelineLane` |
| C-09 | P2 | `components/workspace/views/StructurePlanView.tsx:469` | `renderRow` | 251 lignes dans le composant | Composant `PlanRow` mémoïsé |
| C-10 | P3 | 9 fichiers sources (`manga.ts`, `novelExport.ts`, `epubExport.ts`…) + 8 types générés | Formatage | `prettier --check` échoue ; les types générés n'ont pas de différence quand on les vérifie seuls (à éclaircir) | `npm run format` puis ajout en CI |
| C-11 | P2 | `lib/manga.ts:572` | `buildScriptExport` | CC 64, cognitive 133 | Une fonction par niveau |
| C-12 | P2 | `lib/plot.ts:132` | `normalizePlot` | CC 59 | Normaliseurs par entité |
| C-13 | P2 | `lib/novelExport.ts:154`, `:323` | `documentToDocx`, `documentToPdf` | Structure parallèle, CC 39 et 51 | Table de convertisseurs commune |
| C-14 | P2 | `lib/trash.ts:136` + 8 magasins | `refreshAfterRestore` | Cycle d'imports, inversion `lib → stores` | Événements « restauré » auxquels les magasins s'abonnent |
| C-15 | P2 | `pages/Workspace.tsx`, `components/workspace/WorkspaceTabs.tsx` | Mode onglets | Deux modes d'affichage à maintenir | Décider ; retirer le mode onglets s'il n'est plus voulu |
| C-16 | P2 | `services/manga_service.rs:311` | `save_page_script` | 209 lignes | Validation / différentiel / écriture |
| C-17 | P2 | `services/search_service.rs:186` | `search` | 145 lignes, une requête par type | Une fonction par source |
| C-18 | P2 | `services/structure_service.rs:817` | `set_levels` | 130 lignes | Séparer validation et réaffectation |
| C-19 | P2 | 6 services Rust | `clean_input` | Nettoyage champ par champ dupliqué | Validateurs réutilisables |
| C-20 | P2 | 19 fichiers `commands/` | `project_pool` | Délégation recopiée | Appeler `project_storage::pool_for_request` |
| C-21 | P2 | 6 fichiers `commands/` | Dialogues « Enregistrer sous » / « Ouvrir » | 12 copies du même schéma | `commands::dialogs::save_as` / `pick` |
| C-22 | P2 | `commands/*.rs` | `history::snapshot_before` / `record` | Historique hors transaction (A-06) | Déplacer dans le service, même transaction |
| C-23 | P2 | 16 fichiers + `lib/preferences.ts` | `localStorage`, `JSON.parse` | Persistance dispersée, sans validation | Accès unique `readJson(key, validator, fallback)` |
| C-24 | P2 | `vite.config.ts` | Découpage du bundle | Chunk principal ≈ 3 Mo | `manualChunks`, imports paresseux |
| C-25 | P2 | commandes `documents`, `ganix`, `novel` | `std::fs` dans `async` | E/S bloquantes | `spawn_blocking` pour les gros fichiers |
| C-26 | P2 | `stores/noteStore.ts:73` | Fabrique du magasin | 223 lignes, trois entités | Tranches Zustand |
| C-27 | P2 | `src/stores/` (≈ 30 magasins), `src/components/` | Tests | 2 magasins et 11 composants testés seulement | Tester en priorité les magasins avec mises à jour optimistes (projets, notes, personnages) |
| C-28 | P2 | `README.md` | Présentation, onglets, scripts | Documentation périmée après a9c1c60 et 603d06f | Mettre à jour ; ADR pour l'écran unique |
| C-29 | P3 | 49 fichiers | `t as unknown as …` | Contournement du typage i18n | Hook `useLooseT` |
| C-30 | P3 | 8 magasins | `messageOf`, `upsert`, `sortByName` | Petites duplications | `lib/storeHelpers.ts` |
| C-31 | P3 | 15 / 11 services Rust | `not_found`, `invalid` | Constructeurs d'erreur recopiés | Constructeurs sur `AppError` |
| C-32 | P3 | ≈ 16 composants | Cadre vide, champ de recherche, pastilles | Classes Tailwind répétées (D-15) | `EmptyFrame`, `SearchInput`, `Chip`, `SectionLabel` |
| C-33 | P3 | `lib/notes.ts`, `lib/structure.ts`, vues série / film | Couleurs hexadécimales | 137 valeurs hors thème | Module `palettes.ts` ; variables du thème dans les vues |
| C-34 | P3 | ≈ 40 composants | Valeurs Tailwind arbitraires | 121 valeurs (`[137.5rem]`…) | Jetons dans `@theme` |
| C-35 | P3 | 27 sites | `catch` vides | Erreurs silencieuses non justifiées | Commentaire ou `recordError` |
| C-36 | P3 | `scripts/seed-demo-projects.ts`, `components/ui/select.tsx`, `ui/textarea.tsx` | Code possiblement mort | Non importé / remplacé | Confirmer puis supprimer |
| C-37 | P3 | `lib/familyTree.ts`, `lib/coherence/time.ts`, `services/project_storage.rs:603` | Algorithmes | Logique non évidente sans explication | Commentaires d'algorithme ciblés |

---

### Ordre de traitement suggéré

1. **Filet de sécurité d'abord** : C-07 (CI + Build Tools), C-10 (formatage), pour que chaque refactoring suivant soit vérifié.
2. **Frontière de données** : C-02 (types générés), qui protège tous les refactorings suivants.
3. **Duplication la plus coûteuse** : C-01 (Lieux / Monde), puis C-20, C-21, C-30, C-31 (gains rapides).
4. **Composants « dieu »** : C-05, puis C-03, C-04, C-08, en extrayant d'abord la logique pure testable.
5. **Le reste** au fil des évolutions des modules concernés.
