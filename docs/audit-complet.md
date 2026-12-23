# Audit complet de GANIS et suivi des corrections

> Audit du 23 décembre 2026, fait sur le commit `b2849ce`. Mis à jour à la fin de chaque chantier.
> Audits plus ciblés : `audit-roman.md`, `audit-ux-ui.md`, `audit-fonctionnel.md`, `audit-code-architecture.md`.

**Niveau de preuve :** **[V]** vérifié par un essai réel · **[C]** lu dans le code, non reproduit · **[H]** hypothèse.

## Suivi des corrections

| Chantier | État | Date |
|---|---|---|
| **P1-1** Tests et CI | ✅ Corrigé, en attente de validation | 23 décembre 2026 |
| **P0-3** Saisies perdues (trame, arcs, post-it) | À faire | |
| **P0-1** Restauration d'une base abîmée | À faire | |
| **P0-2** Protection d'`app.db` | À faire | |
| **P1-2** Statut exact dans la barre d'état | À faire | |
| **P1-3** Exports du roman | À faire | |
| **P1-4** Copies hors du disque | À faire | |
| **P1-5** Signature et mise à jour | À faire | |
| **P2** et **P3** | À faire | |

### P1-1 : tests et CI

| Problème | Cause | Correction | Preuve |
|---|---|---|---|
| Suite principale arrêtée au test 10 sur 78 | Playwright fait défiler dans le même geste que son clic, et les menus se ferment au défilement (commit `191ac93`) | Aide `clickInView` : amener à l'écran, attendre, puis cliquer | Tests 10 et 33 réussis ; suite 78 sur 78, deux fois |
| Tests visuels bloqués à la première étape | Le guide de démarrage s'ouvrait après la vérification ; l'image de référence montrait même ce guide | Attendre le guide et le fermer ; dix images refaites | 10 sur 10, deux fois sans régénérer les images |
| Test 54 (fiche d'épisode) instable | Défaut de l'application : bug 12 ci-dessous | Le test attend chaque enregistrement et vérifie les trois champs. **Le bug 12 reste à corriger** | Suite 78 sur 78, deux fois |
| Clippy : 24 erreurs | Code antérieur aux règles de Rust 1.99, et une fonction utilisée seulement par des tests | Réécritures à comportement identique ; fonction réservée aux tests | Clippy sans erreur, 322 tests Rust réussis |
| Prettier : 5 fichiers | Fichiers non mis en forme | Présentation seulement | `format:check` réussi |
| `npm audit` : 1 alerte haute | `parse5` 8.0.1, outil de développement | `parse5` 8.1.1 | 0 alerte |

La suggestion de clippy pour `is_app_url` n'a **pas** été suivie : elle aurait autorisé `localhost` dans la version publiée. La condition est gardée, et un test la protège (`the_local_server_is_only_accepted_in_development`).

**Restes connus**

- La CI n'a pas été exécutée sur GitHub : ses étapes l'ont été sur un ordinateur Windows. Les tâches `audit` et `ui` y tournent sous Linux.
- La CI prend toujours la dernière version de Rust : une future version de clippy peut la faire échouer sans changement du code.
- Les images de référence dépendent de l'ordinateur. Les tests visuels sont ignorés sur GitHub, et tolèrent 1 % de pixels différents.

---

## A. Diagnostic général

GANIS est un logiciel avancé et sérieux, proche d'une version publiable. Ses parcours normaux fonctionnent. Ses faiblesses apparaissent quand quelque chose se passe mal : base abîmée, écriture refusée, fermeture rapide.

**Note : 75/100** (73 avant P1-1)

| Critère | Note |
|---|---|
| Fonctionnalités | 20/25 |
| Fiabilité des données | 12/20 |
| Sécurité | 12/15 |
| UX et accessibilité | 12/15 |
| Code et maintenabilité | 8/10 |
| Performances | 4/5 |
| Tests, CI et diffusion | 7/10 (5 avant P1-1) |

La pondération est un repère, pas une mesure.

**Risques majeurs**

1. Une copie de sécurité saine ne peut pas être restaurée quand la base est abîmée.
2. La base centrale `app.db` n'est copiée nulle part. Sans elle, tous les projets privés sont illisibles.
3. La trame, les arcs et les post-it peuvent perdre du texte.
4. ~~La suite de tests s'arrête au 10ᵉ test sur 78.~~ Corrigé (P1-1).

### Contrôles

| Contrôle | À l'audit | Après P1-1 |
|---|---|---|
| Typage, ESLint, build Rust, `cargo fmt` | ✅ | ✅ |
| Vitest | ✅ 547 | ✅ 547 |
| Tests Rust | ✅ 321, 6 ignorés | ✅ 322, 6 ignorés |
| Types générés | ✅ | ✅ |
| Playwright : premier lancement et paquets | ✅ 2 sur 2 | ✅ 2 sur 2 |
| Playwright : suite principale | ❌ 9 réussis, 1 échec, 68 non lancés | ✅ 78 sur 78, deux fois |
| Playwright : tests visuels | ❌ bloqués à la 1ʳᵉ étape | ✅ 10 sur 10, deux fois |
| Prettier | ❌ 5 fichiers | ✅ |
| Clippy (Rust 1.99) | ❌ 24 erreurs | ✅ |
| `npm audit` | ❌ 1 alerte haute | ✅ |
| `cargo audit` | ✅ 2 avis ignorés et justifiés | ✅ inchangé |

**Non testé :** macOS et Linux, version publiée, CI sur GitHub, vraie coupure de courant, vrai disque plein (refus d'écriture simulés), corruption au milieu d'`app.db`, récupération par e-mail, lecteur d'écran, ouverture des exports dans Word ou une liseuse.

---

## B. Tableau d'audit fonctionnel

« † » : code lu ou écran ouvert seulement, fonction non exercée.

| Fonctionnalité | État | Problème constaté | Amélioration nécessaire | Priorité |
|---|---|---|---|---|
| Premier lancement | Fonctionnelle mais perfectible | Si `app.db` a disparu, GANIS se présente comme neuf | Détecter les projets orphelins | P0 |
| Création de compte | Conforme | — | — | — |
| Connexion | Conforme | — | — | — |
| Verrouillage après inactivité † | Conforme | Commentaire de code périmé | Le corriger | P3 |
| Récupération par clé † | Conforme | Ne protège pas de la perte d'`app.db` | Voir P0-2 | P0 |
| Récupération par e-mail † | Fonctionnelle mais perfectible | Secret en clair chez Supabase | Le chiffrer | P3 |
| Espace public | Fonctionnelle mais perfectible | Un invité peut supprimer un projet public | Confirmation ou protection | P2 |
| Tableau de bord | Fonctionnelle mais perfectible | Un projet illisible disparaît sans message [C] | L'afficher « illisible » | P2 |
| Recherche de projets | Fonctionnelle mais perfectible | Tient compte des accents [C] | Même règle que la recherche globale | P2 |
| Création de projet | Conforme | — | — | — |
| Duplication | Défectueuse sur un projet neuf | Le premier essai échoue | Voir bug 7 | P2 |
| Archivage et favoris | Conforme | — | — | — |
| Corbeille des projets | Conforme | — | — | — |
| Export `.ganix` † | Fonctionnelle mais perfectible | Fichier non chiffré | Option avec mot de passe | P1 |
| Import `.ganix` | Conforme | — | — | — |
| Paquets `.ganixpkg` | Conforme | — | — | — |
| Synopsis | Fonctionnelle mais perfectible | Éditeur sans nom accessible | Ajouter un nom | P2 |
| Glossaire | Conforme | — | — | — |
| Galerie | Fonctionnelle mais perfectible | 6,4 s sur le projet géant | Mesurer en version publiée | P3 |
| Historique | Conforme | — | — | — |
| Versions † | Conforme | ~~Fonction inutilisée signalée par clippy~~ | Fait (P1-1) | — |
| Corbeille du projet | Conforme | — | — | — |
| Notes | Fonctionnelle mais perfectible | Message « définitivement » faux | Corriger le texte | P2 |
| Notes système | Fonctionnelle mais perfectible | 31,9 s à la 1ʳᵉ ouverture du projet géant | Regrouper les écritures | P2 |
| Mur de post-it | **Défectueuse** | Texte effacé si l'écriture échoue | Garder la saisie et réessayer | P0 |
| Planches d'inspiration | Fonctionnelle mais perfectible | Suppression définitive, sans corbeille [C] | Passer par la corbeille | P2 |
| Plan du récit | Conforme | — | — | — |
| Fiche de scène | Conforme | — | — | — |
| Lecture complète | Conforme | — | — | — |
| Plateau des trames | **Défectueuse** | Perte de gestes | Voir P0-3 | P0 |
| Frise chronologique † | Fonctionnelle mais perfectible | Même enregistrement que le plateau | Voir P0-3 | P0 |
| Lecture de la trame | Conforme | — | — | — |
| Cohérence | Conforme | — | — | — |
| Fiches de personnages | Fonctionnelle mais perfectible | Message « définitivement » faux | Corriger le texte | P2 |
| Relations | Fonctionnelle mais perfectible | Bouton dans le cadre vide ; recherche sensible aux accents [C] | Le retirer ; ignorer les accents | P2 |
| Arcs de personnage | **Défectueuse** | Perte de texte et faux « Enregistré » | Voir P0-3 | P0 |
| Lieux | Fonctionnelle mais perfectible | Message « définitivement » faux | Corriger le texte | P2 |
| Objets | Conforme | — | — | — |
| Faune et flore | Conforme | — | — | — |
| Factions | Conforme | — | — | — |
| Peuples | Conforme | — | — | — |
| Magie | Conforme | — | — | — |
| Recherche globale | Fonctionnelle mais perfectible | Environ 2 s sur le projet géant | Index, si besoin confirmé | P3 |
| Palette de commandes | Conforme | — | — | — |
| Manuscrit | Incomplète | Lecture seule : on écrit scène par scène | Écriture en continu | P3 |
| Suivi de rédaction | Fonctionnelle mais perfectible | Boutons de repli sans nom ; bug 12 possible [C] | Les nommer ; voir bug 12 | P2 |
| Rechercher et remplacer † | Conforme | — | — | — |
| Import de manuscrit † | Conforme | — | — | — |
| Dossier éditorial | Conforme | — | — | — |
| Export PDF, Word, texte | **Défectueuse** | Espaces insécables et mises en forme perdues | Corriger la conversion | P1 |
| Export EPUB | **Défectueuse** | Chapitres absents du sommaire | Sommaire à deux niveaux | P1 |
| Continuité | Conforme | — | — | — |
| Manga : scénario de page | Fonctionnelle mais perfectible | Un double envoi peut créer des doublons en corbeille [C] | Bloquer l'envoi en cours | P2 |
| Manga : chemin de fer | Conforme | — | — | — |
| Manga : fabrication † | Conforme | — | — | — |
| Série : scénario | Conforme | — | — | — |
| Série : fiche d'épisode | **Défectueuse** (ajouté le 23 décembre) | Deux changements enchaînés aussitôt s'écrasent | Voir bug 12 | P2 |
| Série : suivi | Fonctionnelle mais perfectible | Même mécanisme que la fiche d'épisode [C] | Voir bug 12 | P2 |
| Film : scénario et dossier | Conforme | — | — | — |
| Dépouillement | Conforme | — | — | — |
| Tableau de liège | Conforme | — | — | — |
| Import Fountain | Conforme | — | — | — |
| Import FDX † | Conforme | — | — | — |
| Webtoon † | Fonctionnelle mais perfectible | Pas de vignette ni de calendrier de publication | Selon le besoin | P3 |
| Projet personnalisé † | Conforme | — | — | — |
| Documents joints † | Conforme | — | — | — |
| Enregistrement automatique | À revoir architecturalement | Plusieurs mécanismes, pas la même sûreté | Un seul mécanisme | P0 |
| Barre d'état | **Défectueuse** | Ignore certains échecs | Compléter la liste des commandes | P1 |
| Copies de sécurité | Incomplète | Sur le même disque, sans `app.db` | Voir P0-2 et P1-4 | P0 |
| Restauration | **Défectueuse** | Impossible si la base est abîmée | Voir P0-1 | P0 |
| Changement de visibilité | Fonctionnelle mais perfectible | Rend les anciennes copies inutilisables | Prévenir et refaire une copie | P2 |
| Thèmes et paquets | Fonctionnelle mais perfectible | Types annoncés « Bientôt » | Les masquer | P3 |
| Aide et tutoriels | Conforme | — | — | — |
| Vérification de mise à jour † | Incomplète | Ouvre une page web, n'installe rien | Installateur signé | P1 |

---

## C. Fonctionnalités manquantes

| Nom | Problème résolu | Importance | Module | Dépendances | Complexité |
|---|---|---|---|---|---|
| Copie d'`app.db` et kit de récupération | Perte de tous les projets privés | Indispensable | Sécurité | Clé d'appareil | Moyenne |
| Restauration depuis le tableau de bord | Projet abîmé sans issue | Indispensable | Tableau de bord | P0-1 | Faible |
| Copies vers un autre disque | Panne ou vol de l'ordinateur | Indispensable | Copies | P0-2 | Moyenne |
| `.ganix` protégé par mot de passe | Export privé lisible par tous | Fortement recommandée | Import/export | — | Moyenne |
| Installateur signé et mise à jour intégrée | Alertes Windows, versions périmées | Fortement recommandée | Diffusion | Certificat à acheter | Moyenne |
| Typographie française | Corrections manuelles avant envoi | Fortement recommandée | Manuscrit | P1-3 | Moyenne |
| Échange Word commenté avec un relecteur | Retours recopiés à la main | Fortement recommandée | Manuscrit | P1-3 | Élevée |
| Série de romans, univers partagé | Fiches recopiées entre tomes | Fortement recommandée | Projets | `.ganixpkg` | Élevée |
| Manuscrit modifiable en continu | Écriture fragmentée | Confort | Manuscrit | P0-3 | Élevée |
| Mode concentration, deux onglets côte à côte | Allers-retours | Confort | Espace de travail | — | Moyenne |
| Export partiel, couper ou fusionner des scènes | Manipulations longues | Confort | Manuscrit | — | Moyenne |
| Storyboard, analyse de style | Besoins spécialisés | Avancée | Manga, roman | — | Élevée |
| Collaboration en direct, cloud maison | Aucun besoin constaté | **Disproportionnée** | — | — | — |

---

## D. Bugs et anomalies

**1. Restauration impossible quand la base est abîmée [V], P0**
- **Étapes :** faire une copie, abîmer ou supprimer `project.db`, restaurer la copie.
- **Actuel :** refus, « Erreur d'accès aux données ». **Attendu :** le projet revient. Remise à la main, la copie fonctionne.
- **Cause :** GANIS copie d'abord l'état actuel, donc la base illisible (`src-tauri/src/services/backup_service.rs:446`).
- **Correction :** si cette copie échoue, mettre le fichier abîmé de côté et continuer.

**2. Perte d'`app.db` : tous les projets privés illisibles, sans alerte [V], P0**
- **Étapes :** retirer `app.db`, lancer GANIS.
- **Actuel :** écran de premier lancement. **Attendu :** une alerte et une restauration.
- **Cause :** le fichier contient toutes les clés et n'est jamais copié. L'absence de compte suffit à déclencher l'accueil (`src-tauri/src/db/app_db.rs:202`).
- **Lié :** un en-tête abîmé affiche à tort « clé de cet ordinateur » incorrecte.
- **Correction :** copies tournantes d'`app.db`, et détection des dossiers de projets orphelins.

**3. Trame : gestes perdus [V], P0**
- **Étapes :** ajouter un événement, fermer aussitôt GANIS, relancer.
- **Actuel :** l'événement a disparu, sans erreur ni question. Après une écriture refusée : aucun nouvel essai, 2 événements sur 3 perdus à la fermeture.
- **Cause :** `src/stores/plotStore.ts:123` ne déclare pas ses modifications en attente.
- **Correction :** reprendre le modèle de `src/stores/boardStore.ts`.

**4. Arcs : texte perdu et faux « Enregistré » [V], P0**
- **Étapes :** écrire dans un arc pendant que l'écriture est refusée, puis fermer.
- **Actuel :** la barre indique « Enregistré », et le texte est perdu à la fermeture, sans question.
- **Cause :** `src/stores/arcStore.ts:44` abandonne après l'échec, et `src/lib/saveStatus.ts:21` ignore les commandes `save_`, `replace_` et `import_`.
- **Correction :** même modèle que les planches, et liste de commandes complétée.

**5. Post-it : le texte disparaît de l'écran [V], P0**
- **Étapes :** taper un texte pendant que l'écriture est refusée.
- **Actuel :** le post-it redevient vide. **Attendu :** le texte reste et GANIS réessaie.
- **Cause :** la saisie est oubliée avant la fin de l'écriture (`src/components/workspace/views/StickyWallView.tsx:74`).
- **Correction :** ne l'oublier qu'après le succès.

**6. Exports du roman dégradés [V], P1**
- **Étapes :** exporter un texte avec espaces insécables, puis un roman à parties et chapitres en EPUB.
- **Actuel :** espaces insécables, centrage, listes, citations, texte barré et exposants perdus. Le sommaire EPUB ne contient que les parties.
- **Cause :** `src/lib/novelExport.ts:91` et `src/lib/epubExport.ts:44`.
- **Lié [C] :** l'auteur exporté est le nom du compte, et la langue du livre est celle de l'interface (`src/components/novel/ManuscriptView.tsx:90`).
- **Correction :** conserver ces éléments, faire un sommaire à deux niveaux et utiliser le nom de plume.

**7. Première copie d'un projet neuf refusée [V], P2**
- **Étapes :** dupliquer ou copier un projet jamais ouvert à l'écran.
- **Actuel :** échec, puis succès au second essai. Ouvrir le projet suffit à l'éviter.
- **Cause :** « database schema has changed » pendant l'export (`src-tauri/src/db/project_db.rs:133`).
- **Correction :** relire le schéma avant l'export, ou réessayer une fois.

**8. Messages de suppression faux [V], P2**
- **Actuel :** « définitivement supprimées » pour un personnage, alors qu'il va dans la corbeille et se restaure. Même texte pour les lieux, les notes et les post-it.
- **Correction :** aligner les textes sur celui des modules du monde, qui est juste.

**9. Copies inutilisables après « Rendre privé » [V], P2**
- **Actuel :** la copie d'avant reste listée, mais sa restauration est refusée. La confirmation n'en dit rien.
- **Cause :** nouvelle clé, sans nouvelle copie (`src-tauri/src/services/project_storage.rs:435`).
- **Correction :** prévenir, puis faire une copie aussitôt.

**10. Notes : 31,9 s d'attente sur le roman géant [V], P2**
- **Étapes :** ouvrir Notes pour la première fois dans un projet de 5 000 scènes.
- **Cause :** une écriture disque par note système (`src-tauri/src/services/system_note_service.rs:594`).
- **Correction :** une seule transaction.

**11. Suite de tests bloquée [V], P1 : ✅ corrigé (P1-1)**
- **Cause :** les menus se ferment au défilement, et Playwright fait défiler juste avant de cliquer. L'application n'était pas en faute.
- **Correction faite :** `clickInView` dans `tests/ganis-app.ts`.

**12. Fiche d'épisode : un changement en écrase un autre [V], P2 (trouvé pendant P1-1)**
- **Étapes :** dans la fiche d'un épisode, saisir la durée visée, valider avec Entrée et changer aussitôt le statut.
- **Actuel :** la durée est perdue en base, sans message : 9 fois sur 12 quand les deux gestes s'enchaînent, 0 fois sur 24 avec 100 ou 400 ms entre les deux. Pendant la suite de tests, c'est le statut qui a été perdu une fois.
- **Attendu :** les deux changements sont gardés.
- **Cause :** chaque changement renvoie tous les champs, à partir de l'état affiché avant la réponse précédente (`src/components/series/EpisodeCard.tsx:56`).
- **Même écriture, non reproduit [C] :** `src/components/series/SeriesProgressView.tsx:102`, `src/components/novel/ProgressView.tsx:84` et `src/components/series/SeriesReadView.tsx:116`.
- **Correction :** la file d'attente déjà utilisée par `src/components/novel/NovelSheetCards.tsx:218` et par la fiche du film.

---

## E. Audit UX/UI

| Écran | Constat | Recommandation |
|---|---|---|
| Tableau de bord | Les quatre filtres ressemblent à des statistiques ; même icône pour tous les types | Sélecteur compact ; icône du type de projet |
| Projet abîmé | Erreur dans la page, sans issue proposée | Bouton « Restaurer une copie » |
| Messages d'erreur | Conseil générique, empilé à chaque échec | Un seul message, avec « Réessayer » |
| Paramètres | Un interrupteur éteint est violet, il paraît allumé | Gris neutre quand il est éteint |
| Paramètres, modules | Titre et ⓘ affichés deux fois | N'en garder qu'un |
| Relations | « Nouvelle relation » deux fois à l'écran | Retirer celui du cadre vide |
| Manuscrit vide | Deux boutons dans le cadre vide | Les placer au-dessus à droite |
| Suivi de rédaction | Dernière colonne coupée à 1 280 px | Réduire ou rendre défilable |
| Trame | Deux boutons principaux côte à côte | Un seul bouton principal |
| Petite fenêtre (520 × 400) | Aucun débordement | Rien à faire |
| Clavier | Repère de focus visible sur 24 éléments sur 24 | Rien à faire |

Sur 87 écrans parcourus (roman et série), seuls l'éditeur du synopsis et les boutons de repli du suivi n'ont pas de nom accessible.

---

## F. Audit technique

- **Architecture :** bonne séparation entre interface, commandes et services. Principale dette : l'enregistrement différé est réécrit à plusieurs endroits, ce que confirme le bug 12.
- **Code :** 52 désactivations de la règle React sur les dépendances. Fiches de personnages, lieux et monde très proches. Une refonte n'est pas justifiée.
- **Sécurité, vérifié :** contenu des projets privés chiffré, archives contrôlées, HTML nettoyé, navigation extérieure bloquée (testé pour la version publiée depuis P1-1). Aucune faille critique trouvée, ce qui ne prouve pas qu'il n'y en a pas.
- **Sécurité, risques réels :** installateur non signé, `.ganix` en clair, projet public supprimable par un invité.
- **Sécurité, risques plus théoriques :** clé d'appareil en clair hors Windows, `style-src 'unsafe-inline'`, actions CI non épinglées.
- **Performances (version de développement) :** démarrage en 2 à 3 s. Sur 5 000 scènes, la plupart des écrans s'ouvrent en moins de 1 s, le plateau en 3,9 s et la galerie en 6,4 s. Pas de fuite mémoire observée.
- **Données :** copies vérifiées, copie avant migration, reprise après interruption. Une trame illisible serait remplacée par une trame vide [C].
- **Tests :** 2 magasins de données sur 32 ont un test ; ni `plotStore` ni `arcStore`. Les tests Rust laissent des dossiers dans le dossier temporaire.
- **Documentation :** `FONCTIONNALITES.md` cite encore le jeu vidéo et le jeu de rôle.

---

## G. Plan priorisé

### P0 : critique

| Action | Solution | Fichiers | Difficulté | Risque de régression | Validé quand |
|---|---|---|---|---|---|
| **P0-3** Saisies perdues | Un mécanisme commun, tiré de `boardStore` | `plotStore.ts`, `arcStore.ts`, `StickyWallView.tsx` | Moyenne | Moyen (annulation) | Refus et fermeture immédiate : rien n'est perdu |
| **P0-1** Restauration | Copie préalable facultative ; accès depuis le tableau de bord et l'écran d'erreur | `backup_service.rs`, `BackupsSection.tsx`, `Dashboard.tsx` | Moyenne | Moyen | Base supprimée ou abîmée restaurée, avec tests |
| **P0-2** Protéger `app.db` | Copies tournantes, détection des projets orphelins, restauration guidée | `app_db.rs`, `lib.rs`, `setupStore.ts` | Élevée | Élevé (clés) | `app.db` retirée : alerte, puis projets retrouvés |

### P1 : important

| Action | Solution | Fichiers | Dépend de | Difficulté | Validé quand |
|---|---|---|---|---|---|
| ✅ **P1-1** Tests et CI | Fait | Voir « Suivi des corrections » | — | Faible | Toutes les étapes de la CI passent |
| **P1-2** Statut exact | Compléter la liste des commandes | `saveStatus.ts` | P0-3 | Faible | Chaque échec s'affiche |
| **P1-3** Exports | Espaces, mises en forme, sommaire, auteur | `novelExport.ts`, `epubExport.ts`, `ManuscriptView.tsx` | — | Moyenne | Tests, et ouverture dans Word et une liseuse |
| **P1-4** Copies hors disque | Dossier au choix ; `.ganix` avec mot de passe | `backup_service.rs`, `ganix_service/` | P0-2 | Moyenne | Projet retrouvé sur un autre ordinateur |
| **P1-5** Diffusion | Signature et mise à jour intégrée | `tauri.conf.json`, CI | Certificat | Moyenne | Installation et mise à jour sans alerte |

### P2 : amélioration

| Action | Solution | Fichiers | Dépend de | Validé quand |
|---|---|---|---|---|
| Fiche d'épisode (bug 12) | File d'attente, comme la fiche du roman | `EpisodeCard.tsx`, `SeriesProgressView.tsx`, `ProgressView.tsx`, `SeriesReadView.tsx` | Même nature que P0-3 | Deux changements enchaînés sont gardés |
| Messages de suppression | Textes FR et EN corrigés | `i18n/locales` | — | Texte conforme à la corbeille |
| Notes système | Une transaction | `system_note_service.rs` | — | Quelques secondes au plus sur le projet géant |
| Première copie | Relire le schéma ou réessayer | `project_db.rs` | — | Duplication réussie du premier coup |
| « Rendre privé » | Avertir et copier | `project_storage.rs`, textes | — | Une copie valide existe après |
| Données illisibles | Afficher l'erreur, ne rien écraser | `project_service.rs`, `plotStore.ts` | P0-3 | Projet signalé, trame intacte |
| Interface | Interrupteurs, noms accessibles, accents, filtres, cadres vides | Écrans cités en E | — | Contrôle visuel et clavier |
| Planches et projets publics | Corbeille ; protection contre la suppression | `board_service.rs`, `project_service.rs` | — | Restauration possible |
| Double envoi d'une page | Bloquer pendant l'enregistrement | `StructureNodeView.tsx` | P0-3 | Aucun doublon |
| Tests manquants | Magasins de données (images de référence : faites avec P1-1) | `src/stores` | — | Trame, arcs et post-it couverts |

### P3 : évolution

| Action | Solution | Fichiers | Dépend de |
|---|---|---|---|
| Dette technique | Découper les gros composants au fil des besoins | `Workspace.tsx`, `StructureNodeView.tsx` | Tests P2 |
| Performances | Galerie, plateau, index de recherche | `search_service.rs`, `PlotBoard.tsx` | Mesure en version publiée |
| Ménage | Documentation, dossiers de tests, « Bientôt » | `FONCTIONNALITES.md`, tests Rust | — |
| Nouvelles fonctions | Section C, dans l'ordre d'importance | Selon la fonction | P0 et P1 |

**Ordre :** ~~P1-1~~ → P0-3 → P0-1 → P0-2 → P1-2 → P1-3 → P1-4 → P1-5 → P2 → P3.
