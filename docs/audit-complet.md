# Audit complet de GANIS et suivi des corrections

> Audit du 23 décembre 2026, fait sur le commit `b2849ce`. Mis à jour à la fin de chaque chantier.
> Audits plus ciblés : `audit-roman.md`, `audit-ux-ui.md`, `audit-fonctionnel.md`, `audit-code-architecture.md`.

**Niveau de preuve :** **[V]** vérifié par un essai réel · **[C]** lu dans le code, non reproduit · **[H]** hypothèse.

## Suivi des corrections

| Chantier                                                | État                                               | Date             |
| ------------------------------------------------------- | -------------------------------------------------- | ---------------- |
| **P1-1** Tests et CI                                    | ✅ Corrigé et validé                               | 23 décembre 2026 |
| **P0-3** Saisies perdues (trame, arcs, post-it, fiches) | ✅ Corrigé et validé                               | 25 décembre 2026 |
| **P0-1** Restauration d'une base abîmée                 | ✅ Corrigé et validé                               | 25 décembre 2026 |
| **P0-2** Protection d'`app.db`                          | ✅ Corrigé et validé                               | 25 décembre 2026 |
| **P1-2** Statut exact dans la barre d'état              | ✅ Corrigé et validé                               | 25 décembre 2026 |
| **P1-3** Exports du roman                               | ✅ Corrigé et testé                                | 25 décembre 2026 |
| **P1-4** Copies hors du disque                          | ✅ Corrigé et testé                                | 25 décembre 2026 |
| **P1-5a** Mise à jour intégrée                          | ✅ Corrigé et testé ; clé des mises à jour à créer | 26 décembre 2026 |
| **P1-5b** Signature Windows (alerte à l'installation)   | À faire                                            |                  |
| **P2-1** Données illisibles                             | ✅ Corrigé et testé                                | 25 décembre 2026 |
| **P2-2** « Rendre privé »                               | ✅ Corrigé et testé                                | 25 décembre 2026 |
| **P2-3** Écritures simultanées                          | ✅ Corrigé et testé                                | 25 décembre 2026 |
| **P2-4** Suppressions sans protection                   | ✅ Corrigé et testé                                | 26 décembre 2026 |
| **Bug 16** (P2) Fiches illisibles                       | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Bug 17** (P2) Réglages illisibles ou pas lus          | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Bug 8** (P2) Textes de suppression faux               | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Bug 18** (P2) Remplacer dans tout le roman            | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Bug 7** (P2) Première copie d'un projet neuf          | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Manga** (P2) Page envoyée deux fois                   | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Bug 10** (P2) Notes système lentes                    | ✅ Corrigé et testé                                | 29 décembre 2026 |
| **Interface** (P2) Double œil et interrupteurs éteints  | ✅ Corrigé et testé                                | 30 décembre 2026 |
| **Interface** (P2) Dix points d'affichage               | ✅ Corrigé et testé                                | 30 décembre 2026 |
| **Tests des magasins de données** (P2)                  | ✅ Corrigé et testé                                | 30 décembre 2026 |
| **P3**, et P1-5b                                        | À faire                                            |                  |

### P1-1 : tests et CI

| Problème                                   | Cause                                                                                                             | Correction                                                                                 | Preuve                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Suite principale arrêtée au test 10 sur 78 | Playwright fait défiler dans le même geste que son clic, et les menus se ferment au défilement (commit `191ac93`) | Aide `clickInView` : amener à l'écran, attendre, puis cliquer                              | Tests 10 et 33 réussis ; suite 78 sur 78, deux fois |
| Tests visuels bloqués à la première étape  | Le guide de démarrage s'ouvrait après la vérification ; l'image de référence montrait même ce guide               | Attendre le guide et le fermer ; dix images refaites                                       | 10 sur 10, deux fois sans régénérer les images      |
| Test 54 (fiche d'épisode) instable         | Défaut de l'application : bug 12 ci-dessous                                                                       | Le test attend chaque enregistrement et vérifie les trois champs. Bug 12 corrigé avec P0-3 | Suite 78 sur 78, deux fois                          |
| Clippy : 24 erreurs                        | Code antérieur aux règles de Rust 1.99, et une fonction utilisée seulement par des tests                          | Réécritures à comportement identique ; fonction réservée aux tests                         | Clippy sans erreur, 322 tests Rust réussis          |
| Prettier : 5 fichiers                      | Fichiers non mis en forme                                                                                         | Présentation seulement                                                                     | `format:check` réussi                               |
| `npm audit` : 1 alerte haute               | `parse5` 8.0.1, outil de développement                                                                            | `parse5` 8.1.1                                                                             | 0 alerte                                            |

La suggestion de clippy pour `is_app_url` n'a **pas** été suivie : elle aurait autorisé `localhost` dans la version publiée. La condition est gardée, et un test la protège (`the_local_server_is_only_accepted_in_development`).

**Restes connus**

- La CI n'a pas été exécutée sur GitHub : ses étapes l'ont été sur un ordinateur Windows. Les tâches `audit` et `ui` y tournent sous Linux.
- La CI prend toujours la dernière version de Rust : une future version de clippy peut la faire échouer sans changement du code.
- Les images de référence dépendent de l'ordinateur. Les tests visuels sont ignorés sur GitHub, et tolèrent 1 % de pixels différents.

### P0-3 : saisies perdues

Chaque perte a d'abord été reproduite par un test qui échoue, puis corrigée. Le bug 12 (P2) est traité ici, car il a la même cause.

| Problème                                                                                             | Cause                                                                        | Correction                                                                      | Preuve                                       |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------- |
| Trame : geste perdu en fermant aussitôt, ou après un refus                                           | La modification était oubliée avant la fin de l'écriture, sans être signalée | File commune `src/lib/saveQueue.ts`                                             | 0 événement gardé sur 1 avant, 1 sur 1 après |
| Trame : deux écritures en même temps                                                                 | Rien n'attendait la première                                                 | Une seule écriture à la fois, toujours la dernière version                      | `plotStore.test.ts`                          |
| Arcs : texte perdu, sans question                                                                    | L'échec était abandonné                                                      | Même file, un élément par personnage                                            | `arcStore.test.ts`, `saves.spec.ts`          |
| Post-it : le texte s'efface de l'écran après un refus                                                | Le mur était relu, et la saisie oubliée                                      | Même file ; le texte reste, même onglet fermé                                   | `noteStore.test.ts`, `saves.spec.ts`         |
| Post-it pris juste après la frappe : l'ancien texte revient (bug 14)                                 | Le moteur relisait puis réécrivait toute la fiche                            | Seuls les champs reçus sont écrits, en une instruction                          | 92 textes perdus sur 100 avant, 0 après      |
| Fiches d'épisode et de chapitre, fiche du film, dépouillement : un champ en efface un autre (bug 12) | Chaque champ renvoyait la fiche telle qu'affichée                            | La fiche est complétée au moment d'écrire, depuis la dernière version           | Les 4 parcours échouaient, les 4 passent     |
| Champ en cours de frappe perdu avec Alt+F4 (bug 13)                                                  | Le champ s'enregistre quand on le quitte, et la fermeture ne le quitte pas   | La fermeture quitte le champ, puis attend les écritures (3 s au plus par étape) | Logline vide avant, gardée après             |

**Ce qui change à l'usage :** en quittant, ces saisies sont écrites sans question. La question n'apparaît que si l'écriture échoue. Après une copie restaurée ou un import qui remplace le projet, ce qui attendait est oublié, pour ne pas écraser les données rétablies.

**Restes connus**

- ~~La barre d'état ignore les commandes `save_`, `replace_` et `import_`.~~ Corrigé (P1-2).
- Le moteur relit puis réécrit de la même façon les notes, les éléments du plan, le dossier éditorial et le projet (bug 15) [C].
- `boardStore.ts` garde sa propre file, qui fonctionne. Fermer juste après un geste sur une planche pose donc encore la question, et une planche refusée n'est pas oubliée après une restauration [C].
- Les refus et les lenteurs sont simulés dans la page ; un vrai disque plein n'a pas été essayé.
- L'oubli après une restauration ou un import est testé sur la file seule, pas de bout en bout dans l'application.

### P0-1 : restauration d'une base abîmée

| Problème                                                                      | Cause                                                                     | Correction                                                                                                                                                                                        | Preuve                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Copie saine refusée quand la base est abîmée ou absente                       | GANIS copiait d'abord l'état actuel, illisible                            | Base vraiment abîmée (contrôle d'intégrité) : renommée `project.db.illisible-<date>`, jamais effacée, puis copie restaurée. Base saine mais copie préalable impossible : refus, rien n'est touché | 5 tests Rust échouaient, tous passent                             |
| Base vidée (0 octet) ouverte comme un projet vide                             | Seule l'existence du fichier était vérifiée                               | Signalée comme introuvable, et restaurable                                                                                                                                                        | `an_emptied_database_is_reported_and_can_be_restored`             |
| Copies accessibles seulement depuis le projet ouvert                          | Un seul écran                                                             | Menu « ⋯ » de la carte, et bouton « Restaurer une copie » quand l'ouverture échoue                                                                                                                | `restore.spec.ts`, 3 parcours                                     |
| Conseil trompeur (« exportez le projet »)                                     | Erreur générale                                                           | Message propre aux données illisibles                                                                                                                                                             | `projectStore.test.ts`                                            |
| Projet refermé, mais fichier encore ouvert (bug de sqlx)                      | `close()` de sqlx 0.8.6 peut oublier une connexion en train d'être rendue | `close_db` referme jusqu'à la dernière ; aussi pour l'import et la déconnexion                                                                                                                    | Échec après 74 et 120 fermetures avant ; 3 × 200 sans échec après |
| Question affichée derrière une autre fenêtre, Échap reçu par celle du dessous | Ordre d'affichage et de réception du clavier                              | Question placée après les pages ; seule la fenêtre la plus récente reçoit le clavier                                                                                                              | `dialog.test.tsx`, échouait avant                                 |

**Restes connus**

- Si un autre programme verrouille la base plus d'une seconde pendant le remplacement, la restauration échoue. L'ancienne base peut alors avoir déjà été écrasée par des zéros ; son contenu est dans la copie faite juste avant, et une nouvelle restauration suffit [C].
- Les bases mises de côté restent dans le dossier du projet jusqu'à sa suppression définitive : aucun écran ne les liste.
- Un projet abîmé seulement en partie peut s'ouvrir quand même. Ses copies restent accessibles par le menu de sa carte, mais aucun bandeau ne le signale.
- Vitest lancé pendant une compilation dépasse parfois son délai de 5 s sur cet ordinateur (3 tests, puis 1). La suite passe en entier avec deux processus (`--maxWorkers=2`).

### P0-2 : protection d'`app.db`

| Problème                                                           | Cause                                                         | Correction                                                                             | Preuve                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `app.db` disparue ou vidée : GANIS se présente comme neuf          | La base était recréée sans vérifier s'il existait des projets | Alerte, rien n'est créé, restauration d'une copie                                      | 2 tests échouaient ; parcours réel                       |
| `app.db` et `device.key` disparues : nouvelle clé créée en silence | Même cause                                                    | Clé de secours demandée s'il reste des copies ; sinon alerte                           | Test qui échouait avant                                  |
| Aucune copie                                                       | `app.db` n'était pas prévue                                   | 10 copies vérifiées, dans la minute après un changement de compte, de projet ou de clé | Tests Rust et parcours réel                              |
| En-tête abîmé : la clé de l'ordinateur accusée à tort              | Même erreur SQLCipher dans les deux cas                       | Une copie qui s'ouvre avec la clé innocente la clé                                     | `a_damaged_app_db_is_reported_as_damaged_and_kept_aside` |
| Une vieille copie accepterait un ancien mot de passe               | Conséquence des copies                                        | Copies contenant une clé retirée effacées après une copie neuve                        | `an_old_password_no_longer_opens_any_copy`               |

**Restes connus**

- ~~Copies sur le même disque : panne ou vol non couverts.~~ Les projets ont maintenant des copies externes (P1-4). Celles d'`app.db` restent sur le disque : inutiles ailleurs, et les projets se réimportent dans un nouveau compte.
- `device.key` perdue ou Windows réinstallé : la clé de secours reste indispensable.
- Un en-tête abîmé **sans aucune copie** accuse encore la clé : rien ne permet de distinguer les deux cas.
- Un projet créé dans la minute avant l'incident peut manquer dans la copie.
- Les bases mises de côté gardent leurs anciennes clés, chiffrées avec la clé d'appareil. Aucun écran ne les liste.
- Après « Repartir de zéro », GANIS ne propose pas de reprendre les anciens fichiers : il faut le faire à la main.
- Si Windows empêche d'effacer une ancienne copie, GANIS ne réessaie qu'à la copie suivante.

### P1-2 : statut exact dans la barre d'état

| Problème                                                                                                                             | Cause                                                      | Correction                                                                     | Preuve                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Un refus ne s'affiche pas comme un échec : arcs, planches, scénarios, réglages de cohérence et de publication, remplacement, imports | Commandes reconnues au début de leur nom, liste incomplète | Commandes ajoutées une par une dans `saveStatus.ts`                            | `saveStatus.test.ts` (17 tests échouaient) ; parcours réel de l'arc |
| Documents choisis ou repris d'une autre application : jamais signalés                                                                | Ces commandes n'écrivent pas toujours                      | Seul leur résultat décide ; annulation ou absence de changement n'affiche rien | `saveStatus.test.ts`                                                |
| « Enregistré » affiché à la connexion, sans rien d'enregistré                                                                        | `set_session_idle_limit` prise pour une écriture           | Commande exclue                                                                | `saveStatus.test.ts`                                                |
| Une nouvelle commande pouvait être oubliée                                                                                           | Aucun contrôle                                             | Un test lit les commandes du moteur et échoue si l'une n'est pas classée       | « chaque commande du moteur est classée »                           |

**Restes connus**

- La barre garde un seul état : une écriture réussie efface l'échec d'une autre. Les saisies à enregistrement automatique restent alors signalées « non enregistrées » ; un geste ponctuel refusé (une suppression, par exemple) ne l'est plus.
- Les changements de compte et de clés ne passent pas par la barre : leurs fenêtres affichent elles-mêmes leurs erreurs.

### P1-3 : exports du roman

| Problème                                                  | Cause                                                                  | Correction                                                                                                   | Preuve                                              |
| --------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Espaces insécables perdues                                | Confondues avec les espaces ordinaires, puis retirées du PDF           | Gardées partout ; dans le PDF, l'espace fine insécable devient une espace insécable                          | `novelExportFidelity.test.ts` (10 tests échouaient) |
| Centrage et alignement à droite perdus, aussi à l'écran   | Retirés par `sanitizeHtml.ts` avant l'export (cause non vue à l'audit) | Seules ces deux valeurs sont gardées, réécrites par GANIS                                                    | Même fichier, et parcours réel                      |
| Listes, citations, texte barré, exposants, indices perdus | Conversion limitée à gras, italique et souligné                        | Ajoutés dans les quatre formats ; vraies listes dans Word                                                    | Même fichier ; fichiers ouverts et regardés         |
| Sommaire EPUB réduit aux parties                          | Seuls les fichiers y figuraient                                        | Chapitres et scènes rangés sous leur partie ; nouveau chapitre sur une nouvelle page si le projet le demande | Chaque lien vérifié                                 |
| Auteur : nom du compte                                    | Nom de plume jamais lu                                                 | Nom de plume, sinon nom du compte ; aussi à l'écran et dans les propriétés du fichier Word                   | `novel-export.spec.ts`                              |

Word ouvert avec LibreOffice, PDF avec le lecteur de Windows, page EPUB dans un navigateur.

**Restes connus**

- Fichiers non ouverts dans Microsoft Word ni sur une vraie liseuse ; EPUB non contrôlé par EPUBCheck.
- La langue de l'EPUB reste celle de l'interface : il faudrait un réglage par projet.
- Tableaux, images et encadrés sont encore réduits à leur texte ou absents ; polices, couleurs et surlignage ne sont pas exportés.
- PDF en Times ou Courier : les lettres absentes de ces polices deviennent « ? » (japonais, cyrillique).

### P1-4 : copies hors de l'ordinateur

| Problème                                         | Cause                                                                         | Correction                                                                                                                       | Preuve                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Panne ou vol : projets et copies perdus ensemble | Copies sur le même disque, lisibles seulement avec les clés de cet ordinateur | Copies `.ganix` protégées dans un dossier au choix, une fois par jour, 5 gardées par projet, et « Copier maintenant » (ADR 0008) | `external-backup.spec.ts` : premier dossier de données effacé, texte retrouvé dans un GANIS vide |
| `.ganix` d'un projet privé lisible par tous      | Format toujours en clair                                                      | Mot de passe au choix à l'export, demandé à l'import                                                                             | Même parcours ; `protected_tests.rs` : fichier modifié, coupé ou réordonné refusé                |

**Ce qui change à l'usage :** chaque export `.ganix` ouvre une fenêtre qui propose un mot de passe. Elle remplace l'avertissement des projets privés, et sa case « Ne plus demander ».

**Garanties testées :** clé débranchée ou écriture impossible sans gêner le travail ; rappel après 7 jours ; aucun fichier étranger au réglage effacé ; aucun reste en clair ; réglage invisible des autres comptes ; anciens `.ganix` toujours lus.

**Restes connus**

- Mot de passe oublié : les fichiers sont définitivement illisibles.
- Réglage désactivé au départ : tant qu'il n'est pas activé, une panne du disque fait toujours tout perdre.
- Un projet jamais ouvert n'est copié que par « Copier maintenant ». Les projets publics ne le sont que si un compte est connecté.
- Le nom du projet est visible dans le nom du fichier.
- Une archive en clair existe un instant dans le dossier de travail pendant l'export et l'import, comme avant ; un reste est effacé au démarrage.
- La clé USB est jouée par un dossier : aucune vraie clé, aucun disque réseau ni dossier synchronisé essayé. L'écriture impossible est simulée, sans vrai disque plein.
- Les fenêtres de Windows ne se pilotent pas : dans la version de développement seulement, les tests leur donnent la réponse (`dialogs.rs`).

### P2-1 : données illisibles

| Problème                                                               | Cause                                                          | Correction                                                                                                                                                                                     | Preuve                                                          |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Projet absent du tableau de bord, sans message                         | Ligne écartée de la liste quand son nom ne se déchiffrait plus | Toujours listé, marqué « Abîmé », avec la marche à suivre. Nom ou description illisible : le contenu s'ouvre, et un nouveau nom répare la fiche. Clé illisible : l'ouverture explique pourquoi | `encryption_tests.rs` : 3 tests                                 |
| Trame illisible remplacée par une trame vide au premier geste          | JSON abîmé lu comme un document vide (`plotStore.ts`)          | Message, aucune écriture (`src/lib/storedDocument.ts`)                                                                                                                                         | `unreadableDocuments.test.ts` : 13 cas échouaient, tous passent |
| Même défaut pour les arcs et les planches (trouvé pendant ce chantier) | Même lecture                                                   | Même correction ; une planche illisible ne se duplique pas                                                                                                                                     | Même fichier, et `unreadable-data.spec.ts`                      |

**Garanties testées :** un favori ne remplace jamais un nom illisible ; rendre public est refusé tant que le nom n'est pas réparé ; la corbeille montre aussi ces projets ; la base d'un projet sans clé n'est pas touchée.

**Restes connus**

- Clé d'un projet illisible : seul un fichier `.ganix` permet de le retrouver. Les copies locales demandent la même clé.
- ~~Fiches de personnages, de lieux et du monde : des champs illisibles s'affichent vides, et enregistrer la fiche les remplace.~~ Corrigé (bug 16).
- Dans la vraie application, les réponses du moteur sont abîmées par le test : les bases sont chiffrées et le moteur refuse d'y écrire un document abîmé.

### P2-2 : « Rendre privé »

| Problème                                                | Cause                             | Correction                                                                                       | Preuve                                                                                                   |
| ------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Aucune copie de sécurité utilisable après le changement | Nouvelle clé, sans nouvelle copie | Copie vérifiée faite aussitôt par le moteur, sans effacer les anciennes                          | `encryption_tests.rs` : le test échouait (10 copies, toutes refusées), il passe ; `make-private.spec.ts` |
| Rien ne le disait                                       | Confirmation muette               | Avertissement dans la confirmation et dans l'aide ; message d'erreur si la nouvelle copie échoue | `VisibilityCard.test.tsx`                                                                                |

**Restes connus**

- Les anciennes copies restent dans la liste sans être marquées ; les restaurer est refusé avec une explication. Le tri habituel les efface au fil des nouvelles copies.
- Si la copie échoue, le projet est quand même privé : l'utilisateur est invité à en refaire une.

### P2-3 : écritures simultanées

| Problème                                                                                                                                               | Cause                                                    | Correction                                                                               | Preuve                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Deux enregistrements au même instant sur une note, un élément du plan, le dossier éditorial ou un projet : l'un remettait l'ancienne valeur de l'autre | Le moteur relisait tout, puis réécrivait tous les champs | Une seule instruction, qui n'écrit que les champs reçus                                  | `concurrent_writes_tests.rs` : 80 à 100 pertes sur 100 avant, aucune après ; `saves.spec.ts` dans la vraie application, en échec avant |
| Même défaut entre une fiche de personnage ou de lieu et la note qui lui est liée (trouvé pendant ce chantier)                                          | Champs de la fiche relus puis réécrits en bloc           | Écriture seulement si la fiche n'a pas bougé, sinon nouvel essai avec ses valeurs à jour | `concurrent_writes_tests.rs` : 99 pertes sur 100 avant, aucune après                                                                   |

Deux tests de P1-4 (`external_backup_tests.rs`) échouaient par moments, à cause de l'horloge et non de GANIS : corrigés, puis réussis douze fois de suite.

**Restes connus**

- Si le **même** champ est enregistré deux fois au même instant, la dernière écriture l'emporte : c'est voulu.
- ~~Remplacer dans tout le roman vérifie chaque texte avant d'écrire, mais pas au moment même d'écrire.~~ Reproduit et corrigé (bug 18).

### P2-4 : suppressions sans protection

| Problème                                                                                | Cause                                                                                               | Correction                                                                                          | Preuve                                                                                      |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Une planche supprimée était perdue                                                      | Effacée directement, sans corbeille                                                                 | Corbeille du projet pendant 30 jours, « Annuler » et Ctrl+Z ; le dernier geste est enregistré avant | `board_service.rs`, `boardStore.test.ts`, `deletions.spec.ts` (en échec avant)              |
| Un projet public se supprimait d'un clic, sans prévenir que les autres le perdent aussi | Le nom n'était demandé qu'à l'effacement définitif, mais la corbeille s'efface seule après 30 jours | Avertissement et nom à retaper dès la suppression, exigés aussi par le moteur                       | `encryption_tests.rs`, `ProjectDeleteDialog.test.tsx`, `deletions.spec.ts` (en échec avant) |

**Précision sur l'audit :** les projets publics allaient déjà dans la corbeille ; le constat initial ne le disait pas.

**Restes connus**

- Un invité peut toujours supprimer un projet public, après avoir retapé son nom : ce projet n'appartient à personne, et GANIS n'a pas d'administrateur.
- Si l'enregistrement du dernier geste échoue, la planche part quand même à la corbeille, sans ce geste ; l'échec est affiché.

### Bug 16 (P2) : fiches illisibles

| Problème                                                                                                                        | Cause                                                                         | Correction                                                                                                            | Preuve                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Une fiche de personnage, de lieu ou du monde aux champs abîmés s'affichait vide, et l'enregistrer effaçait le texte récupérable | Des champs illisibles étaient lus comme des champs vides                      | Le moteur refuse d'écrire par-dessus (`sheet_fields.rs`) ; la fiche affiche un avertissement à la place du formulaire | `unreadable_sheets_tests.rs` (en échec avant), `unreadable-data.spec.ts` |
| La note liée perdait son texte dès l'ouverture des notes, sans aucun geste [V]                                                  | Elle était refaite à partir de la fiche lue comme vide                        | La note d'une fiche illisible n'est plus touchée ; la modifier est refusé, l'épingler reste possible                  | `unreadable_sheets_tests.rs` (en échec avant)                            |
| Une seule fiche abîmée empêchait de supprimer d'autres personnages ou lieux [V]                                                 | Recherche des liens dans toutes les fiches, arrêtée par la première illisible | Les fiches illisibles sont passées                                                                                    | `unreadable_sheets_tests.rs` (en échec avant)                            |
| Dupliquer ou exporter une fiche abîmée donnait une fiche vide, sans le dire [C]                                                 | Même lecture                                                                  | Refus avec un message ; l'export nomme la fiche, que l'on peut décocher                                               | `unreadableSheets.test.ts`, `data_package_tests.rs`                      |

**Réparer :** le bouton « Versions » reste accessible sur la fiche. Remettre une version précédente la répare (testé dans le moteur et à l'écran).

**Restes connus**

- Sans version précédente ni copie de sécurité, le texte abîmé reste dans la base, mais aucun écran ne permet de le lire. Dès qu'il existe une version, la comparaison le montre tel quel.
- ~~Même lecture « illisible = vide » ailleurs : réglages, liens du glossaire et dépouillement.~~ Corrigé (bug 17).
- Dans la vraie application, les réponses du moteur sont abîmées par le test, comme pour P2-1 ; les tests Rust, eux, abîment une vraie base temporaire.

### Bug 17 (P2) : réglages illisibles ou pas lus

| Problème                                                                                              | Cause                                                                          | Correction                                                                                                     | Preuve                                                                     |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Listes et types personnalisés abîmés (personnages, lieux, monde) effacés au premier changement [V]    | Lus comme vides ; pour les lieux, changer une liste réécrivait aussi les types | Refus d'écrire par-dessus (`stored_json.rs`), un seul réglage écrit à la fois, avertissement dans les réglages | `unreadable_settings_tests.rs` (en échec avant), `unreadable-data.spec.ts` |
| Fiche du film et dépouillement effacés après une simple erreur de lecture [V]                         | L'écran partait d'une fiche vide, puis l'enregistrait en entier                | Rien ne s'enregistre tant que la lecture n'a pas réussi ; l'échec est signalé et une relecture suffit          | `unreadableSettings.test.ts` (en échec avant)                              |
| Repères et règles de cohérence effacés dans le même cas, ou s'ils étaient abîmés [V]                  | Même cause                                                                     | Même correction                                                                                                | `unreadableSettings.test.ts` (en échec avant)                              |
| Liens du glossaire, moments clés, révision, numéros verrouillés ou dépouillement abîmés : effacés [V] | Lus comme vides                                                                | La partie abîmée reste telle quelle et le reste s'enregistre ; un dépouillement abîmé n'est plus modifiable    | `unreadable_settings_tests.rs` (en échec avant)                            |
| Corriger un terme du glossaire avant la lecture des fiches retirait ses liens [V]                     | Fiches pas encore lues prises pour des fiches supprimées                       | Les liens d'un module pas lu sont gardés                                                                       | `GlossaryView.test.tsx` (en échec avant)                                   |
| Types ajoutés abîmés : perdus à l'export de données, remplacés à l'import [C]                         | Même lecture                                                                   | Refus avec un message                                                                                          | `data_package_tests.rs`                                                    |
| Mise en page des exports : réglages par défaut après une erreur de lecture [C]                        | Même cause                                                                     | L'erreur s'affiche à la place des réglages                                                                     | Pas de test dédié                                                          |

**Restes connus**

- Un réglage abîmé ne se répare que par une copie de sécurité : les réglages n'ont pas de versions.
- Catégories abîmées d'un module du monde, et mise en page des exports abîmée : les valeurs par défaut reviennent, à choisir de nouveau. Aucun texte n'est concerné.
- Profil du compte : non corrigé, car chiffré et authentifié ; un profil abîmé est refusé à l'ouverture, pas lu comme vide.

### Bug 8 (P2) : textes de suppression faux

| Problème                                                                                               | Cause                                              | Correction                                                            | Preuve                                                        |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| La confirmation annonçait une perte définitive pour un personnage, un lieu, une note ou un post-it [V] | Textes jamais revus depuis l'ajout de la corbeille | Textes français et anglais : corbeille, restauration pendant 30 jours | `deletionTexts.test.ts` (en échec avant), `deletions.spec.ts` |
| Même erreur dans le découpage : « Cette action est définitive », absente du premier audit [V]          | Même cause                                         | Même correction, textes compris                                       | Mêmes tests                                                   |

**Vérifié :** les cinq éléments, supprimés par l'écran puis restaurés, reviennent identiques, images du personnage et du lieu comprises.

**Textes justes, gardés :** étape d'un arc (ni corbeille ni annulation), versions, thèmes, compte, image retirée d'une fiche.

**Complété ensuite :** la confirmation d'un dossier de notes annonce maintenant la corbeille (voir « dix points d'affichage »).

### Bug 18 (P2) : remplacer dans tout le roman

| Problème                                                                                | Cause                                               | Correction                                                                                                                                     | Preuve                                                               |
| --------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| « Annuler » effaçait ce qui avait été écrit depuis le remplacement [V]                  | L'ancien texte était réécrit sans regarder l'actuel | Une scène modifiée depuis garde son texte et GANIS la nomme ; les autres reviennent. Une phrase pas encore enregistrée est d'abord enregistrée | `replace.spec.ts` (en échec avant), `concurrent_writes_tests.rs`     |
| Une phrase enregistrée pendant le remplacement était perdue [V]                         | Texte vérifié, puis écrit séparément                | Vérification et écriture dans la même instruction                                                                                              | `concurrent_writes_tests.rs` : 12 pertes sur 100 avant, aucune après |
| Un échec en cours de route laissait une partie du roman remplacée, sans « Annuler » [V] | Une écriture par scène                              | Partout ou nulle part                                                                                                                          | `concurrent_writes_tests.rs` (en échec avant)                        |
| Le remplacement se faisait même sans la version promise [V]                             | Échec de la version ignoré                          | Sans version, rien n'est remplacé                                                                                                              | `concurrent_writes_tests.rs` (en échec avant)                        |
| Un texte modifié dans la même seconde que la recherche passait pour inchangé [C]        | Comparaison de l'heure, à la seconde près           | Comparaison du texte lui-même (empreinte)                                                                                                      | Pas de test dédié                                                    |

**Restes connus**

- Un remplacement refusé au dernier moment peut laisser des versions « Avant … » en trop, sans effet sur le texte.
- « Annuler » ne reste affiché que 15 secondes ; ensuite, l'ancien texte se retrouve dans les versions de chaque scène.

### Bug 7 (P2) : première copie d'un projet neuf refusée

| Problème                                                                                                                            | Cause                                                                                                                       | Correction                                                                     | Preuve                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Dupliquer un projet neuf, ou en faire une copie de sécurité, échouait à chaque premier essai [V] : 8 refus sur 8 dans l'application | Après la création de la base, la connexion garde une ancienne image de sa structure ; l'export de SQLCipher ne la relit pas | Structure relue juste avant l'export (`project_db.rs`), pour toutes les copies | `project_db.rs`, `first-copy.spec.ts` (en échec avant) |
| Même refus quand une autre connexion venait de changer la structure ; un second essai échouait aussi [V]                            | Même cause                                                                                                                  | Même correction : un simple nouvel essai n'aurait pas suffi                    | `project_db.rs` (en échec avant)                       |

### Manga (P2) : page envoyée deux fois

| Problème                                                                                                                                                                | Cause                                                                                                                   | Correction                                                                                                                                                                         | Preuve                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Une page enregistrée plusieurs fois de suite laissait des doublons de ses nouvelles cases dans la corbeille [V] (noté [C] dans l'audit) : 2 doublons après trois Ctrl+S | Une case neuve part sans identifiant ; deux envois ensemble la créaient deux fois, et la première allait à la corbeille | Un seul envoi à la fois (`usePageScript.ts`) : le suivant attend les identifiants, et un envoi identique n'est pas refait. Rien n'est bloqué à l'écran, on peut continuer d'écrire | `usePageScript.test.ts`, `saves.spec.ts` (en échec avant) |

**Restes connus**

- Les doublons déjà présents dans une corbeille y restent ; on peut les effacer sans risque pour la page.
- Le scénario d'une scène (série, film) a la même construction, mais n'utilise pas la corbeille : un double envoi recrée ses éléments sans en perdre le texte (lu dans le code, non testé).

### Bug 10 (P2) : notes système lentes

| Problème                                                                                                                                                           | Cause                                                   | Correction                                                                                                   | Preuve                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Première ouverture des notes très longue sur un gros roman [V] : 12,9 s pour 5 000 scènes au moment de corriger (31,9 s dans l'audit, mesurées dans l'application) | Le disque était attendu à chaque note                   | Notes préparées d'abord, puis écrites d'un bloc : 1,7 s (même mesure, moteur seul, version de développement) | `system_note_service.rs` : nombre d'écritures (en échec avant) et mesure à lancer à la main |
| Une panne au milieu laissait une partie des notes créées [V]                                                                                                       | Écritures séparées                                      | Toutes ou aucune ; la lecture suivante recommence                                                            | `system_note_service.rs` (en échec avant)                                                   |
| Désactiver l'option pendant une mise à jour pouvait laisser des notes [C]                                                                                          | La suppression n'attendait pas la fin de la mise à jour | Elle l'attend                                                                                                | Pas de test dédié                                                                           |

**Reste connu :** le roman géant de l'audit n'a pas été rouvert dans l'application ; la durée ressentie n'y est pas remesurée. Les fiches sont toujours comparées à chaque ouverture des notes (0,5 à 0,9 s sur 5 000 scènes).

### Interface (P2) : double œil et interrupteurs éteints

| Problème                                                 | Cause                                                             | Correction                                                                                                       | Preuve                                                                                                 |
| -------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Deux icônes « œil » dans un champ de mot de passe [V]    | WebView2 ajoute la sienne à celle de GANIS                        | Celle de WebView2 est masquée, seulement dans les champs qui ont le bouton de GANIS (`AccountFields.tsx`)        | `interface.spec.ts` (en échec avant)                                                                   |
| Un interrupteur éteint paraissait allumé [V]             | Il prenait la couleur des bordures de champ, teintée par le thème | Gris neutre calculé pour chaque thème, au moins 3:1 sur les fonds (`--switch-off`, `colorTheme.ts`, `index.css`) | `interface.spec.ts` (en échec avant), `colorTheme.test.ts` (tous les thèmes intégrés, clair et sombre) |
| Le même interrupteur était recopié dans trois écrans [V] | Copies antérieures au composant commun                            | Enregistrement, Découpage et modules facultatifs utilisent `ui/switch.tsx`                                       | `interface.spec.ts` : chacun s'allume                                                                  |

**Reste connu :** Les champs de connexion, de verrouillage et du compte n'ont pas le bouton de GANIS : ils gardent l'œil de Windows, qui disparaît quand on quitte le champ.

### Interface (P2) : dix points d'affichage

| Problème                                                     | Cause                                                       | Correction                                                                                                                                                                                | Preuve                                                                                                   |
| ------------------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| « Nouvelle relation » affiché deux fois                      | Bouton du haut répété dans le cadre vide et dans le panneau | Bouton du haut seul, retiré du cadre vide et du panneau du personnage choisi (`RelationsView.tsx`)                                                                                        | `interface-details.spec.ts`                                                                              |
| Deux boutons dans le cadre du manuscrit vide                 | Boutons placés dans le cadre                                | Dans la barre du haut, à droite (`ManuscriptView.tsx`)                                                                                                                                    | `interface-details.spec.ts`                                                                              |
| Deux boutons principaux dans la trame                        | Même style pour « Événement » et « Trame »                  | « Trame » devient secondaire (`PlotBoardToolbar.tsx`)                                                                                                                                     | `interface-details.spec.ts`                                                                              |
| Suivi de rédaction : 70 px cachés à 1 280 px [V]             | Largeur minimale trop grande                                | Titre raccourci, barre d'avancement masquée si la place manque, le pourcentage reste (`ProgressView.tsx`)                                                                                 | `interface-details.spec.ts` (en échec avant)                                                             |
| Titre et ⓘ deux fois dans les paramètres [V]                 | La page et sa carte portent le même titre                   | Un seul titre ; les deux explications sont réunies dans son ⓘ (`ProjectSettingsPanel.tsx`)                                                                                                | `interface-details.spec.ts` (en échec avant)                                                             |
| Filtres du tableau de bord semblables à des statistiques [V] | Quatre grandes cartes                                       | Quatre grands boutons sur toute la largeur, celui choisi en couleur (`Dashboard.tsx` ; un sélecteur compact, essayé d'abord, a été jugé trop petit) ; icône par type de projet déjà faite | `interface-details.spec.ts` (en échec avant)                                                             |
| Erreurs empilées, sans « Réessayer » [V]                     | Chaque échec créait un message                              | Un seul message par échec ; « Réessayer » enregistre le texte du moment, et n'apparaît que si réessayer peut suffire (`toastStore.ts`, `notify.ts`, `unsavedChanges.ts`)                  | `interface-details.spec.ts` (en échec avant), `toastStore.test.ts`, `notify.test.ts`                     |
| Éditeur du synopsis et replis du suivi sans nom [V]          | Aucun nom accessible                                        | Noms ajoutés, en français et en anglais                                                                                                                                                   | `interface-details.spec.ts` (en échec avant)                                                             |
| « helene » ne trouve pas « Hélène » [V]                      | Recherches sensibles aux accents                            | Même règle que la recherche globale : projets, relations, listes à cocher, paquets                                                                                                        | `interface-details.spec.ts` pour les projets (en échec avant) ; même fonction ailleurs, sans test propre |
| Dossier de notes : la corbeille n'est pas annoncée           | Texte incomplet                                             | La confirmation l'annonce, avec le délai de 30 jours                                                                                                                                      | `interface-details.spec.ts`                                                                              |

**À savoir :** au premier passage complet, « copies de sécurité : faire une copie puis la restaurer » a dépassé les 15 s d'attente. La restauration avait réussi, son message est arrivé juste après. Relancé, le parcours entier dure 4,9 s : lenteur passagère de l'ordinateur, moteur inchangé. L'image de référence du tableau de bord vide a été remplacée volontairement.

**Reste connu :** les erreurs des thèmes et du plan restent affichées dans leur page. « Réessayer » a été vérifié dans l'application sur le synopsis ; les autres fiches utilisent la même fonction. Le message de suppression d'un dossier de la galerie n'a pas été revu.

### Tests des magasins de données (P2)

**Correction commune :** `createReader` (`src/stores/helpers.ts`). Une réponse périmée est ignorée ; si les données ont changé pendant la lecture, celle-ci est refaite. Aucun changement d'affichage, de moteur ni de format.

| Problème                                                                                                                                                                                | Cause                                                                                 | Fichiers                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Film, dépouillement : une phrase enregistrée était effacée du disque au geste suivant [V]                                                                                               | La fiche est réécrite en entier, à partir d'une version ramenée par une lecture lente | `seriesStore.ts`                                                                                  |
| Arcs : un geste avant la fin de la lecture remplaçait l'arc par un arc vide [V]                                                                                                         | Aucune vérification que l'arc était lu                                                | `arcStore.ts`                                                                                     |
| Trame, planches : ancien contenu affiché après un enregistrement passé pendant la lecture [V]                                                                                           | La lecture ignorait les écritures finies entre-temps                                  | `plotStore.ts`, `boardStore.ts`                                                                   |
| Listes (personnages, lieux, monde, relations, liens, glossaire, notes, pages hors récit), découpage, réglages manga, cadrages, thèmes, corbeille, projets : retour à l'état d'avant [V] | Même cause                                                                            | Les magasins correspondants                                                                       |
| Découpage et synopsis : une réponse du projet quitté remplaçait le projet ouvert [V]                                                                                                    | Projet non vérifié                                                                    | `structureStore.ts`, `synopsisStore.ts`                                                           |
| Projets, thèmes, logo, planches : données d'un compte remises en mémoire après sa déconnexion [V]                                                                                       | La réponse en route n'était pas annulée                                               | `projectStore.ts`, `packageStore.ts`, `projectLogoStore.ts`, `boardStore.ts`                      |
| Règles de cohérence : deux clics rapides pouvaient être écrits dans le désordre [V]                                                                                                     | Écritures simultanées                                                                 | `coherenceStore.ts` : une écriture à la fois, retour au dernier réglage enregistré en cas d'échec |

**Tests ajoutés :** 136, dans `listStores`, `storyStores`, `settingStores`, `sessionStores` et `documentStores.test.ts`, avec un faux moteur commun (`src/test/fakeApi.ts`). Lancés sur l'ancien code, 38 échouent ; sur le nouveau, tous réussissent.

**À savoir :** ces croisements ont été provoqués par des réponses retenues dans les tests, pas observés dans l'application. Ils demandent une lecture lente au mauvais moment.

**Reste connu :** les positions du graphe des relations s'affichent avant d'être enregistrées ; après un échec, l'écran les garde jusqu'à la prochaine lecture. Les magasins de simple affichage (zoom, confirmation, rechargement) n'ont pas de test propre.

### P1-5a : mise à jour intégrée

| Problème                                                                                    | Cause                                     | Correction                                                                                                                               | Preuve                                                          |
| ------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| GANIS annonçait une nouvelle version sans pouvoir l'installer                               | Seule la page de téléchargement s'ouvrait | « Installer la version » : travail enregistré, projets copiés, téléchargement, contrôle de la signature, fermeture normale, installateur | `update.spec.ts` : 8 parcours sur la vraie application          |
| Un fichier modifié ou une ancienne version auraient pu se faire passer pour une mise à jour | —                                         | Signature obligatoire, qui couvre aussi le numéro de version                                                                             | `update.spec.ts` : fichier modifié, autre clé, ancienne version |
| Une mise à jour sans copie aurait mis les textes en danger                                  | —                                         | Copie vérifiée des projets accessibles qui ont changé ; si elle échoue, rien n'est installé et le projet est nommé                       | `update_tests.rs`, `update.spec.ts`                             |
| Aucune façon répétable de préparer une version                                              | —                                         | `release.yml` : étiquette `v…` → brouillon signé, publié à la main ; mode d'emploi dans `publier-une-version.md`                         | `releaseManifest.test.ts` ; workflow **non lancé** sur GitHub   |

**Version publiée compilée une fois sur cet ordinateur, avec une clé temporaire :** installateurs `.exe` et `.msi` signés pour la version 1.0.0, `latest.json` produit à partir d'eux. Ces fichiers-là n'ont pas été installés. Un premier essai depuis Git Bash a échoué (mauvais Perl pour OpenSSL) : l'étape de `release.yml` utilise donc PowerShell.

**Test fiabilisé :** `AppearanceSection.test.tsx` dépassait parfois son délai de 5 secondes (6,8 s). Ses recherches sont limitées à la carte concernée : 0,27 s, mêmes vérifications.

**Restes connus**

- Le bouton « Installer » n'apparaît pas tant que la clé publique n'est pas dans `tauri.conf.json` : GANIS garde alors la page de téléchargement.
- Le bouton « Installer la version » n'a pas été essayé avec le vrai installateur : `update.spec.ts` en utilise un faux. L'installation par-dessus une autre version, elle, est essayée (ci-dessous).
- GANIS 1.0.0 doit être remplacé une fois à la main.
- Avant une mise à jour, seuls les projets publics et ceux du compte connecté sont copiés. Un projet déjà illisible est laissé tel quel, sans bloquer.
- Alerte de Windows à l'installation : P1-5b.

### Essai réel d'installation (31 décembre 2026)

Installateurs de GANIS 1.0.0 créés sur cet ordinateur, non signés, non publiés : `GANIS_1.0.0_x64-setup.exe` (10 Mo) et `GANIS_1.0.0_x64_en-US.msi` (13 Mo), dans `src-tauri/target/release/bundle`.

L'essai a été fait avec « GANIS Essai » : même code, mais nom, dossier et données séparés, pour ne pas remplacer le GANIS 0.1.0 déjà installé.

| Étape                                                                         | Résultat                |
| ----------------------------------------------------------------------------- | ----------------------- |
| Installation, raccourci, liste des applications de Windows                    | Réussi                  |
| Premier lancement, assistant, projet et texte enregistrés                     | Réussi                  |
| Version 1.0.1 installée par-dessus la 1.0.0 : projet et texte intacts         | Réussi                  |
| Désinstallation : programme et raccourci retirés, projets gardés              | Réussi                  |
| Réinstallation : projet et texte retrouvés                                    | Réussi                  |
| Dossiers du GANIS 0.1.0 et des vrais projets identiques avant et après        | Réussi                  |
| Association des fichiers `.ganix` et `.ganixpkg` retirée à la désinstallation | Réussi après correction |

**Défaut trouvé et corrigé :** après une mise à jour puis une désinstallation, Windows gardait pour `.ganix` et `.ganixpkg` un lien vers un programme absent. Cause : le modèle d'installateur de Tauri (`APP_ASSOCIATE`) notait GANIS comme « ancien programme » lors de la seconde installation, puis le remettait en se désinstallant.

- **Correction :** `src-tauri/windows/hooks.nsh`, déclaré dans `tauri.conf.json` (`installerHooks`). Avant l'installation, le vrai ancien programme est remis ; après la désinstallation, ce que GANIS a laissé est retiré. Ce qu'un autre programme a inscrit est gardé.
- **Preuve :** sept situations dans un petit installateur de test (l'ancien code laisse des traces dans les sept, le nouveau dans aucune), puis l'essai complet ci-dessus refait en entier. `installerHooks.test.ts` vérifie que chaque type de fichier déclaré est traité.
- **Limite :** l'essai à sept situations a été fait à la main, il n'est pas dans la CI. L'installateur `.msi` n'utilise pas ce modèle et n'a pas été essayé.

**Non essayé :** l'installateur `.msi`, l'installateur « GANIS » lui-même (il remplacerait la version 0.1.0), les fenêtres de l'installateur (essai en mode silencieux), le double-clic sur un `.ganix`, un autre ordinateur et l'alerte de Windows au téléchargement (P1-5b).

---

## A. Diagnostic général

GANIS est un logiciel avancé et sérieux, proche d'une version publiable. Ses parcours normaux fonctionnent. Ses faiblesses apparaissent quand quelque chose se passe mal. Les pertes de données relevées par l'audit (P0) sont corrigées ; les projets peuvent être copiés hors de l'ordinateur (P1-4), si l'utilisateur active ce réglage.

**Note : 87/100** (73 à l'audit, 75 après P1-1, 77 après P0-3, 79 après P0-1, 82 après P0-2, 83 après P1-2, 85 après P1-3)

| Critère                | Note                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| Fonctionnalités        | 22/25 (20 à l'audit)                                              |
| Fiabilité des données  | 20/20 (12 à l'audit, 14 après P0-3, 16 après P0-1, 19 après P0-2) |
| Sécurité               | 13/15 (12 à l'audit)                                              |
| UX et accessibilité    | 13/15 (12 à l'audit)                                              |
| Code et maintenabilité | 8/10                                                              |
| Performances           | 4/5                                                               |
| Tests, CI et diffusion | 7/10 (5 avant P1-1)                                               |

La pondération est un repère, pas une mesure.

**Risques majeurs**

1. ~~Une copie de sécurité saine ne peut pas être restaurée quand la base est abîmée.~~ Corrigé (P0-1).
2. ~~La base centrale `app.db` n'est copiée nulle part.~~ Corrigé (P0-2) ; les projets se retrouvent aussi depuis leurs copies externes (P1-4).
3. ~~La trame, les arcs et les post-it peuvent perdre du texte.~~ Corrigé (P0-3).
4. ~~La suite de tests s'arrête au 10ᵉ test sur 78.~~ Corrigé (P1-1).

### Contrôles

| Contrôle                                                    | À l'audit                            | Après P1-1              | Après P0-3                              | Après P0-1                              | Après P0-2                              | Après P1-2                       | Après P1-3                       | Après P1-4                              | Après P2-1                              | Après P2-2                              | Après P2-3                              | Après P2-4                              | Après P1-5a                                       | Après bug 16                            | Après bug 17                            | Après bug 8                                      | Après bug 18                            | Après bug 7                             | Après manga et bug 10                   | Après œil et interrupteurs              | Après les dix points                             | Après les magasins                         |
| ----------------------------------------------------------- | ------------------------------------ | ----------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | -------------------------------- | -------------------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | ------------------------------------------------- | --------------------------------------- | --------------------------------------- | ------------------------------------------------ | --------------------------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| Typage, ESLint, build Rust, `cargo fmt`                     | ✅                                   | ✅                      | ✅                                      | ✅                                      | ✅                                      | ✅ typage et ESLint              | ✅ typage et ESLint              | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                                | ✅                                      | ✅                                      | ✅ typage et ESLint ; Rust inchangé, non relancé | ✅                                      | ✅                                      | ✅                                      | ✅ (moteur inchangé : Rust non relancé) | ✅ (moteur inchangé : Rust non relancé)          | ✅ (moteur inchangé : Rust non relancé)    |
| Vitest                                                      | ✅ 547                               | ✅ 547                  | ✅ 568                                  | ✅ 575                                  | ✅ 578                                  | ✅ 601                           | ✅ 612                           | ✅ 621                                  | ✅ 638                                  | ✅ 640                                  | ✅ 640                                  | ✅ 643                                  | ✅ 650                                            | ✅ 656                                  | ✅ 665                                  | ✅ 679                                           | ✅ 680                                  | ✅ 680                                  | ✅ 686                                  | ✅ 688                                  | ✅ 699                                           | ✅ 834                                     |
| Tests Rust                                                  | ✅ 321, 6 ignorés                    | ✅ 322, 6 ignorés       | ✅ 323, 6 ignorés                       | ✅ 330, 6 ignorés                       | ✅ 341, 6 ignorés                       | Non relancé : code Rust inchangé | Non relancé : code Rust inchangé | ✅ 353, 6 ignorés                       | ✅ 356, 6 ignorés                       | ✅ 359, 6 ignorés                       | ✅ 365, 6 ignorés                       | ✅ 365, 6 ignorés                       | ✅ 369, 6 ignorés                                 | ✅ 376, 6 ignorés                       | ✅ 383, 6 ignorés                       | Non relancé : aucun code Rust changé             | ✅ 387, 6 ignorés                       | ✅ 389, 6 ignorés                       | ✅ 391, 7 ignorés                       | Non relancé : moteur inchangé           | Non relancé : moteur inchangé                    | Non relancé : moteur inchangé              |
| Types générés                                               | ✅                                   | ✅                      | ✅                                      | ✅                                      | ✅                                      | Non relancé : code Rust inchangé | Non relancé : code Rust inchangé | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                                | ✅                                      | ✅                                      | ✅                                               | ✅                                      | ✅                                      | ✅                                      | Non relancé : moteur inchangé           | Non relancé : moteur inchangé                    | Non relancé : moteur inchangé              |
| Playwright : premier lancement et paquets                   | ✅ 2 sur 2                           | ✅ 2 sur 2              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                       | ✅ 2 sur 2                       | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                                        | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                                       | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : suite principale                               | ❌ 9 réussis, 1 échec, 68 non lancés | ✅ 78 sur 78, deux fois | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                     | ✅ 78 sur 78                     | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                                      | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                                     | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78                            | ✅ 78 sur 78 au second passage (voir la section) | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : saisies (`saves.spec.ts`)                      | —                                    | —                       | ✅ 11 sur 11, deux fois                 | ✅ 11 sur 11                            | ✅ 11 sur 11                            | ✅ 11 sur 11                     | ✅ 11 sur 11                     | ✅ 11 sur 11                            | ✅ 11 sur 11                            | ✅ 11 sur 11                            | ✅ 12 sur 12                            | ✅ 12 sur 12                            | ✅ 12 sur 12                                      | ✅ 12 sur 12                            | ✅ 12 sur 12                            | ✅ 12 sur 12                                     | ✅ 12 sur 12                            | ✅ 12 sur 12                            | ✅ 13 sur 13                            | ✅ 13 sur 13                            | ✅ 13 sur 13                                     | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : restauration (`restore.spec.ts`)               | —                                    | —                       | —                                       | ✅ 3 sur 3, deux fois                   | ✅ 3 sur 3                              | ✅ 3 sur 3                       | ✅ 3 sur 3                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                        | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : perte d'`app.db` (`app-db-loss.spec.ts`)       | —                                    | —                       | —                                       | —                                       | ✅ 3 sur 3, deux fois                   | ✅ 3 sur 3                       | ✅ 3 sur 3                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                        | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : export du roman (`novel-export.spec.ts`)       | —                                    | —                       | —                                       | —                                       | —                                       | —                                | ✅ 1 sur 1, deux fois            | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                        | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                       | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : copies externes (`external-backup.spec.ts`)    | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | ✅ 3 sur 3, deux fois                   | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                        | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : données illisibles (`unreadable-data.spec.ts`) | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | ✅ 1 sur 1, deux fois                   | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                        | ✅ 2 sur 2                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : rendre privé (`make-private.spec.ts`)          | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | ✅ 1 sur 1, deux fois                   | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                        | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                       | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                              | ✅ 1 sur 1                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : suppressions (`deletions.spec.ts`)             | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | ✅ 2 sur 2                              | ✅ 2 sur 2                                        | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 3 sur 3                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : mise à jour (`update.spec.ts`)                 | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | ✅ 8 sur 8, deux fois                             | ✅ 8 sur 8                              | ✅ 8 sur 8                              | ✅ 8 sur 8                                       | ✅ 8 sur 8                              | ✅ 8 sur 8                              | ✅ 8 sur 8                              | ✅ 8 sur 8                              | ✅ 8 sur 8                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : remplacer (`replace.spec.ts`)                  | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | —                                                 | —                                       | —                                       | —                                                | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : première copie (`first-copy.spec.ts`)          | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | —                                                 | —                                       | —                                       | —                                                | —                                       | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                              | ✅ 2 sur 2                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : plateau des trames (`plot-board.spec.ts`)      | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | —                                                 | —                                       | —                                       | —                                                | —                                       | —                                       | ✅ 3 sur 3                              | ✅ 3 sur 3                              | ✅ 3 sur 3                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : interface (`interface.spec.ts`)                | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | —                                                 | —                                       | —                                       | —                                                | —                                       | —                                       | —                                       | ✅ 4 sur 4                              | ✅ 4 sur 4                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : dix points (`interface-details.spec.ts`)       | —                                    | —                       | —                                       | —                                       | —                                       | —                                | —                                | —                                       | —                                       | —                                       | —                                       | —                                       | —                                                 | —                                       | —                                       | —                                                | —                                       | —                                       | —                                       | —                                       | ✅ 6 sur 6                                       | ✅ passage complet : 146 réussis, 1 ignoré |
| Playwright : tests visuels                                  | ❌ bloqués à la 1ʳᵉ étape            | ✅ 10 sur 10, deux fois | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                     | ✅ 10 sur 10                     | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                                      | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                                     | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                            | ✅ 10 sur 10                                     | ✅ passage complet : 146 réussis, 1 ignoré |
| Prettier                                                    | ❌ 5 fichiers                        | ✅                      | ✅                                      | ✅                                      | ✅                                      | ✅                               | ✅                               | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                                | ✅                                      | ✅                                      | ✅                                               | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                               | ✅                                         |
| Clippy (Rust 1.99)                                          | ❌ 24 erreurs                        | ✅                      | ✅                                      | ✅                                      | ✅                                      | Non relancé : code Rust inchangé | Non relancé : code Rust inchangé | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                      | ✅                                                | ✅                                      | ✅                                      | Non relancé : aucun code Rust changé             | ✅                                      | ✅                                      | ✅                                      | Non relancé : moteur inchangé           | Non relancé : moteur inchangé                    | Non relancé : moteur inchangé              |
| `npm audit`                                                 | ❌ 1 alerte haute                    | ✅                      | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé                      | Non relancé                      | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | ✅                                                | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée          | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée          | Non relancé : aucune dépendance changée    |
| `cargo audit`                                               | ✅ 2 avis ignorés et justifiés       | ✅ inchangé             | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé                      | Non relancé                      | Non relancé : aucune dépendance ajoutée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | ✅ 2 avis ignorés et justifiés, 12 avertissements | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucun code Rust changé             | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée | Non relancé : aucune dépendance changée          | Non relancé : aucune dépendance changée    |

**Non testé :** macOS et Linux, version publiée, CI sur GitHub, vraie coupure de courant, vrai disque plein (refus d'écriture simulés), récupération par e-mail, lecteur d'écran, ouverture des exports dans Microsoft Word ou une liseuse.

---

## B. Tableau d'audit fonctionnel

« † » : code lu ou écran ouvert seulement, fonction non exercée.

| Fonctionnalité                  | État                           | Problème constaté                                                                    | Amélioration nécessaire             | Priorité |
| ------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------- | -------- |
| Premier lancement               | Conforme                       | ~~Si `app.db` a disparu, GANIS se présente comme neuf~~                              | Fait (P0-2)                         | —        |
| Création de compte              | Conforme                       | —                                                                                    | —                                   | —        |
| Connexion                       | Conforme                       | —                                                                                    | —                                   | —        |
| Verrouillage après inactivité † | Conforme                       | Commentaire de code périmé                                                           | Le corriger                         | P3       |
| Récupération par clé †          | Conforme                       | ~~Ne protège pas de la perte d'`app.db`~~                                            | Fait (P0-2)                         | —        |
| Récupération par e-mail †       | Fonctionnelle mais perfectible | Secret en clair chez Supabase                                                        | Le chiffrer                         | P3       |
| Espace public                   | Conforme                       | ~~Un invité peut supprimer un projet public sans avertissement~~                     | Fait (P2-4)                         | —        |
| Tableau de bord                 | Conforme                       | ~~Un projet illisible disparaît sans message~~                                       | Fait (P2-1)                         | —        |
| Recherche de projets            | Fonctionnelle                  | Les accents ne comptent plus (corrigé)                                               | Rien à faire                        | —        |
| Création de projet              | Conforme                       | —                                                                                    | —                                   | —        |
| Duplication                     | Défectueuse sur un projet neuf | Le premier essai échoue                                                              | Voir bug 7                          | P2       |
| Archivage et favoris            | Conforme                       | —                                                                                    | —                                   | —        |
| Corbeille des projets           | Conforme                       | —                                                                                    | —                                   | —        |
| Export `.ganix`                 | Conforme                       | ~~Fichier toujours non chiffré~~                                                     | Fait (P1-4) : mot de passe au choix | —        |
| Import `.ganix`                 | Conforme                       | —                                                                                    | —                                   | —        |
| Paquets `.ganixpkg`             | Conforme                       | —                                                                                    | —                                   | —        |
| Synopsis                        | Fonctionnelle                  | Éditeur nommé pour les lecteurs d'écran (corrigé)                                    | Rien à faire                        | —        |
| Glossaire                       | Conforme                       | —                                                                                    | —                                   | —        |
| Galerie                         | Fonctionnelle mais perfectible | 6,4 s sur le projet géant                                                            | Mesurer en version publiée          | P3       |
| Historique                      | Conforme                       | —                                                                                    | —                                   | —        |
| Versions †                      | Conforme                       | ~~Fonction inutilisée signalée par clippy~~                                          | Fait (P1-1)                         | —        |
| Corbeille du projet             | Conforme                       | —                                                                                    | —                                   | —        |
| Notes                           | Conforme                       | ~~Message « définitivement » faux~~                                                  | Fait (bug 8)                        | —        |
| Notes système                   | Conforme                       | Corrigé (bug 10) : 12,9 s → 1,7 s pour 5 000 scènes                                  | —                                   | —        |
| Mur de post-it                  | Conforme                       | ~~Texte effacé si l'écriture échoue~~                                                | Fait (P0-3)                         | —        |
| Planches d'inspiration          | Conforme                       | ~~Suppression définitive, sans corbeille~~                                           | Fait (P2-4)                         | —        |
| Plan du récit                   | Conforme                       | —                                                                                    | —                                   | —        |
| Fiche de scène                  | Conforme                       | —                                                                                    | —                                   | —        |
| Lecture complète                | Conforme                       | —                                                                                    | —                                   | —        |
| Plateau des trames              | Conforme                       | ~~Perte de gestes~~                                                                  | Fait (P0-3)                         | —        |
| Frise chronologique †           | Conforme                       | ~~Même enregistrement que le plateau~~                                               | Fait (P0-3)                         | —        |
| Lecture de la trame             | Conforme                       | —                                                                                    | —                                   | —        |
| Cohérence                       | Conforme                       | —                                                                                    | —                                   | —        |
| Fiches de personnages           | Conforme                       | ~~Message « définitivement » faux~~                                                  | Fait (bug 8)                        | —        |
| Relations                       | Fonctionnelle                  | Bouton en double retiré, les accents ne comptent plus (corrigé)                      | Rien à faire                        | —        |
| Arcs de personnage              | Fonctionnelle mais perfectible | ~~Perte de texte~~ (P0-3) ; ~~refus affiché « non enregistré »~~ (P1-2)              | —                                   | —        |
| Lieux                           | Conforme                       | ~~Message « définitivement » faux~~                                                  | Fait (bug 8)                        | —        |
| Objets                          | Conforme                       | —                                                                                    | —                                   | —        |
| Faune et flore                  | Conforme                       | —                                                                                    | —                                   | —        |
| Factions                        | Conforme                       | —                                                                                    | —                                   | —        |
| Peuples                         | Conforme                       | —                                                                                    | —                                   | —        |
| Magie                           | Conforme                       | —                                                                                    | —                                   | —        |
| Recherche globale               | Fonctionnelle mais perfectible | Environ 2 s sur le projet géant                                                      | Index, si besoin confirmé           | P3       |
| Palette de commandes            | Conforme                       | —                                                                                    | —                                   | —        |
| Manuscrit                       | Incomplète                     | Lecture seule : on écrit scène par scène                                             | Écriture en continu                 | P3       |
| Suivi de rédaction              | Fonctionnelle mais perfectible | Boutons de repli sans nom ; ~~bug 12~~ (P0-3)                                        | Les nommer                          | P2       |
| Rechercher et remplacer †       | Conforme                       | —                                                                                    | —                                   | —        |
| Import de manuscrit †           | Conforme                       | —                                                                                    | —                                   | —        |
| Dossier éditorial               | Conforme                       | —                                                                                    | —                                   | —        |
| Export PDF, Word, texte         | Fonctionnelle mais perfectible | ~~Espaces insécables et mises en forme perdues~~ (P1-3) ; tableaux et images réduits | Exporter les tableaux               | P3       |
| Export EPUB                     | Fonctionnelle mais perfectible | ~~Chapitres absents du sommaire~~ (P1-3) ; langue de l'interface                     | Langue par projet                   | P3       |
| Continuité                      | Conforme                       | —                                                                                    | —                                   | —        |
| Manga : scénario de page        | Conforme                       | Corrigé : un seul envoi à la fois, plus de doublon                                   | —                                   | —        |
| Manga : chemin de fer           | Conforme                       | —                                                                                    | —                                   | —        |
| Manga : fabrication †           | Conforme                       | —                                                                                    | —                                   | —        |
| Série : scénario                | Conforme                       | —                                                                                    | —                                   | —        |
| Série : fiche d'épisode         | Conforme                       | ~~Deux changements enchaînés aussitôt s'écrasent~~                                   | Fait (P0-3)                         | —        |
| Série : suivi                   | Conforme                       | ~~Même mécanisme que la fiche d'épisode~~                                            | Fait (P0-3)                         | —        |
| Film : scénario et dossier      | Conforme                       | —                                                                                    | —                                   | —        |
| Dépouillement                   | Conforme                       | —                                                                                    | —                                   | —        |
| Tableau de liège                | Conforme                       | —                                                                                    | —                                   | —        |
| Import Fountain                 | Conforme                       | —                                                                                    | —                                   | —        |
| Import FDX †                    | Conforme                       | —                                                                                    | —                                   | —        |
| Webtoon †                       | Fonctionnelle mais perfectible | Pas de vignette ni de calendrier de publication                                      | Selon le besoin                     | P3       |
| Projet personnalisé †           | Conforme                       | —                                                                                    | —                                   | —        |
| Documents joints †              | Conforme                       | —                                                                                    | —                                   | —        |
| Enregistrement automatique      | À revoir architecturalement    | Plusieurs mécanismes, pas la même sûreté                                             | Un seul mécanisme                   | P0       |
| Barre d'état                    | Fonctionnelle mais perfectible | ~~Ignore certains échecs~~ (P1-2) ; un seul état pour toutes les écritures           | —                                   | P3       |
| Copies de sécurité              | Conforme                       | ~~Sur le même disque~~ (P1-4) ; ~~sans `app.db`~~ (P0-2)                             | Fait                                | —        |
| Restauration                    | Conforme                       | ~~Impossible si la base est abîmée~~                                                 | Fait (P0-1)                         | —        |
| Changement de visibilité        | Conforme                       | ~~Rend les anciennes copies inutilisables sans le dire~~                             | Fait (P2-2)                         | —        |
| Thèmes et paquets               | Fonctionnelle mais perfectible | Types annoncés « Bientôt »                                                           | Les masquer                         | P3       |
| Aide et tutoriels               | Conforme                       | —                                                                                    | —                                   | —        |
| Vérification de mise à jour †   | Testée ; à activer             | S'installe depuis GANIS après copie et contrôle ; clé à créer (P1-5a)                | Signature Windows (P1-5b)           | P1       |

---

## C. Fonctionnalités manquantes

| Nom                                                          | Problème résolu                   | Importance            | Module            | Dépendances          | Complexité |
| ------------------------------------------------------------ | --------------------------------- | --------------------- | ----------------- | -------------------- | ---------- |
| Copie d'`app.db` et kit de récupération                      | Perte de tous les projets privés  | Indispensable         | Sécurité          | Clé d'appareil       | Moyenne    |
| ✅ Restauration depuis le tableau de bord (faite)            | Projet abîmé sans issue           | Indispensable         | Tableau de bord   | P0-1                 | Faible     |
| ✅ Copies vers un autre disque (faites)                      | Panne ou vol de l'ordinateur      | Indispensable         | Copies            | P0-2                 | Moyenne    |
| ✅ `.ganix` protégé par mot de passe (fait)                  | Export privé lisible par tous     | Fortement recommandée | Import/export     | —                    | Moyenne    |
| Installateur signé (mise à jour intégrée : faite avec P1-5a) | Alertes Windows                   | Fortement recommandée | Diffusion         | Certificat à acheter | Moyenne    |
| Typographie française                                        | Corrections manuelles avant envoi | Fortement recommandée | Manuscrit         | P1-3                 | Moyenne    |
| Échange Word commenté avec un relecteur                      | Retours recopiés à la main        | Fortement recommandée | Manuscrit         | P1-3                 | Élevée     |
| Série de romans, univers partagé                             | Fiches recopiées entre tomes      | Fortement recommandée | Projets           | `.ganixpkg`          | Élevée     |
| Manuscrit modifiable en continu                              | Écriture fragmentée               | Confort               | Manuscrit         | P0-3                 | Élevée     |
| Mode concentration, deux onglets côte à côte                 | Allers-retours                    | Confort               | Espace de travail | —                    | Moyenne    |
| Export partiel, couper ou fusionner des scènes               | Manipulations longues             | Confort               | Manuscrit         | —                    | Moyenne    |
| Storyboard, analyse de style                                 | Besoins spécialisés               | Avancée               | Manga, roman      | —                    | Élevée     |
| Collaboration en direct, cloud maison                        | Aucun besoin constaté             | **Disproportionnée**  | —                 | —                    | —          |

---

## D. Bugs et anomalies

**1. Restauration impossible quand la base est abîmée [V], P0 : ✅ corrigé (P0-1)**

- **Étapes :** faire une copie, abîmer ou supprimer `project.db`, restaurer la copie.
- **Actuel :** refus, « Erreur d'accès aux données ». **Attendu :** le projet revient. Remise à la main, la copie fonctionne.
- **Cause :** GANIS copie d'abord l'état actuel, donc la base illisible (`src-tauri/src/services/backup_service.rs:446`).
- **Correction :** si cette copie échoue, mettre le fichier abîmé de côté et continuer.

**2. Perte d'`app.db` : tous les projets privés illisibles, sans alerte [V], P0 : ✅ corrigé (P0-2)**

- **Étapes :** retirer `app.db`, lancer GANIS.
- **Actuel :** écran de premier lancement. **Attendu :** une alerte et une restauration.
- **Cause :** le fichier contient toutes les clés et n'est jamais copié. L'absence de compte suffit à déclencher l'accueil (`src-tauri/src/db/app_db.rs:202`).
- **Lié :** un en-tête abîmé affiche à tort « clé de cet ordinateur » incorrecte.
- **Correction :** copies tournantes d'`app.db`, et détection des dossiers de projets orphelins.

**3. Trame : gestes perdus [V], P0 : ✅ corrigé (P0-3)**

- **Étapes :** ajouter un événement, fermer aussitôt GANIS, relancer.
- **Actuel :** l'événement a disparu, sans erreur ni question. Après une écriture refusée : aucun nouvel essai, 2 événements sur 3 perdus à la fermeture.
- **Cause :** `src/stores/plotStore.ts:123` ne déclare pas ses modifications en attente.
- **Correction :** reprendre le modèle de `src/stores/boardStore.ts`.

**4. Arcs : texte perdu et faux « Enregistré » [V], P0 : ✅ perte corrigée (P0-3), liste des commandes complétée (P1-2)**

- **Étapes :** écrire dans un arc pendant que l'écriture est refusée, puis fermer.
- **Actuel :** la barre indique « Enregistré », et le texte est perdu à la fermeture, sans question.
- **Cause :** `src/stores/arcStore.ts:44` abandonne après l'échec, et `src/lib/saveStatus.ts:21` ignore les commandes `save_`, `replace_` et `import_`.
- **Correction :** même modèle que les planches, et liste de commandes complétée.

**5. Post-it : le texte disparaît de l'écran [V], P0 : ✅ corrigé (P0-3)**

- **Étapes :** taper un texte pendant que l'écriture est refusée.
- **Actuel :** le post-it redevient vide. **Attendu :** le texte reste et GANIS réessaie.
- **Cause :** la saisie est oubliée avant la fin de l'écriture (`src/components/workspace/views/StickyWallView.tsx:74`).
- **Correction :** ne l'oublier qu'après le succès.

**6. Exports du roman dégradés [V], P1 : ✅ corrigé (P1-3)**

- **Étapes :** exporter un texte avec espaces insécables, puis un roman à parties et chapitres en EPUB.
- **Actuel :** espaces insécables, centrage, listes, citations, texte barré et exposants perdus. Le sommaire EPUB ne contient que les parties.
- **Cause :** `src/lib/novelExport.ts:91` et `src/lib/epubExport.ts:44`.
- **Lié [C] :** l'auteur exporté est le nom du compte, et la langue du livre est celle de l'interface (`src/components/novel/ManuscriptView.tsx:90`).
- **Correction :** conserver ces éléments, faire un sommaire à deux niveaux et utiliser le nom de plume.

**7. Première copie d'un projet neuf refusée [V], P2 : ✅ corrigé**

- **Étapes :** dupliquer ou copier un projet jamais ouvert à l'écran.
- **Actuel :** échec, puis succès au second essai. Ouvrir le projet suffit à l'éviter.
- **Cause :** « database schema has changed » pendant l'export (`src-tauri/src/db/project_db.rs:133`).
- **Correction :** relire le schéma avant l'export, ou réessayer une fois.

**8. Messages de suppression faux [V], P2 : ✅ corrigé**

- **Actuel :** « définitivement supprimées » pour un personnage, alors qu'il va dans la corbeille et se restaure. Même texte pour les lieux, les notes et les post-it.
- **Correction :** aligner les textes sur celui des modules du monde, qui est juste.

**9. Copies inutilisables après « Rendre privé » [V], P2 : ✅ corrigé (P2-2)**

- **Actuel :** la copie d'avant reste listée, mais sa restauration est refusée. La confirmation n'en dit rien.
- **Cause :** nouvelle clé, sans nouvelle copie (`src-tauri/src/services/project_storage.rs:435`).
- **Correction :** prévenir, puis faire une copie aussitôt.

**10. Notes : 31,9 s d'attente sur le roman géant [V], P2 : ✅ corrigé**

- **Étapes :** ouvrir Notes pour la première fois dans un projet de 5 000 scènes.
- **Cause :** une écriture disque par note système (`src-tauri/src/services/system_note_service.rs:594`).
- **Correction :** une seule transaction.

**11. Suite de tests bloquée [V], P1 : ✅ corrigé (P1-1)**

- **Cause :** les menus se ferment au défilement, et Playwright fait défiler juste avant de cliquer. L'application n'était pas en faute.
- **Correction faite :** `clickInView` dans `tests/ganis-app.ts`.

**12. Fiche d'épisode : un changement en écrase un autre [V], P2 (trouvé pendant P1-1) : ✅ corrigé (P0-3)**

- **Étapes :** dans la fiche d'un épisode, saisir la durée visée, valider avec Entrée et changer aussitôt le statut.
- **Actuel :** la durée est perdue en base, sans message : 9 fois sur 12 quand les deux gestes s'enchaînent, 0 fois sur 24 avec 100 ou 400 ms entre les deux. Pendant la suite de tests, c'est le statut qui a été perdu une fois.
- **Attendu :** les deux changements sont gardés.
- **Cause :** chaque changement renvoie tous les champs, à partir de l'état affiché avant la réponse précédente (`src/components/series/EpisodeCard.tsx:56`).
- **Même défaut, reproduit pendant P0-3 [V] :** la fiche du chapitre, la fiche du film avec ses repères, et le dépouillement. Les tableaux de suivi et les révisions du scénario partagent la même écriture et la même correction.
- **Erreur de l'audit, corrigée :** `NovelSheetCards.tsx` était cité comme modèle à suivre ; il avait le même défaut.
- **Correction faite :** `createFieldQueue` dans `src/lib/saveQueue.ts`.

**13. Champ en cours de frappe perdu à la fermeture [V], P0 (trouvé pendant P0-3) : ✅ corrigé (P0-3)**

- **Étapes :** écrire la logline d'un épisode et fermer avec Alt+F4, sans quitter le champ.
- **Cause :** le champ s'enregistre quand on le quitte ; la fermeture ne le quittait pas.
- **Correction faite :** `settleBeforeClosing` dans `UnsavedChangesGuard.tsx`.

**14. Post-it déplacé juste après la frappe : l'ancien texte revient [V], P0 (trouvé pendant P0-3) : ✅ corrigé (P0-3)**

- **Preuve :** 92 textes perdus sur 100 quand le texte et la mise au premier plan partent en même temps ; 0 après.
- **Cause :** `update_sticky` (`src-tauri/src/services/note_service.rs`) relisait toute la fiche puis la réécrivait.
- **Correction faite :** une seule instruction, qui ne touche que les champs reçus.

**16. Base encore ouverte après la fermeture d'un projet [V], P0 (trouvé pendant P0-1) : ✅ corrigé (P0-1)**

- **Actuel :** de temps en temps, GANIS gardait lui-même `project.db` ouvert ; le fichier ne pouvait être ni remplacé ni supprimé. **Attendu :** toutes les connexions sont fermées.
- **Cause :** `SqlitePool::close` de sqlx 0.8.6. **Correction :** `close_db` (`project_db.rs`).

**15. Même construction ailleurs dans le moteur [V], P2 (trouvé pendant P0-3) : ✅ corrigé (P2-3)**

- **Où :** `update_note`, l'élément du plan (`structure_service.rs`), le dossier éditorial (`novel_service.rs`) et le projet (`project_service.rs`).
- **Risque :** épingler une note à l'instant où son texte s'enregistre pourrait remettre l'ancien texte. Il faut deux écritures au même moment, ce qu'aucun geste ne provoque systématiquement ici. Reproduit par des tests pendant P2-3 ; jamais observé à la main.
- **Correction :** la même que pour les post-it, avec un test par fonction (fait).

---

**16. Champs de fiche illisibles remplacés [V], P2 (trouvé pendant P2-1) : ✅ corrigé**

- **Où :** personnages (`character_service.rs:291`), lieux (`location_service.rs:258`), monde (`world_service.rs:388`).
- **Risque :** des champs abîmés s'affichent vides ; enregistrer la fiche les remplace. Très improbable, car la base chiffrée détecte un fichier abîmé avant. Reproduit par des tests, avec aussi la perte du texte de la note liée.
- **Correction :** refuser l'enregistrement avec un message clair (fait, voir « Suivi des corrections »).

---

**17. Réglages illisibles ou pas lus effacés [V], P2 (trouvé pendant le bug 16) : ✅ corrigé**

- **Où :** réglages des personnages, des lieux et du monde, glossaire, fiche du film, dépouillement, cohérence.
- **Risque :** une donnée abîmée, ou une simple erreur de lecture passagère, passait pour vide ; le premier changement l'effaçait.
- **Correction :** voir « Suivi des corrections ».

## E. Audit UX/UI

| Écran                      | Constat                                                                                | Recommandation                                                           |
| -------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ✅ Tableau de bord         | ~~Les quatre filtres ressemblent à des statistiques ; même icône pour tous les types~~ | Quatre boutons, celui choisi en couleur ; icône du type de projet (fait) |
| ✅ Projet abîmé            | ~~Erreur dans la page, sans issue proposée~~                                           | Bouton « Restaurer une copie » (fait, P0-1)                              |
| ✅ Messages d'erreur       | ~~Conseil générique, empilé à chaque échec~~                                           | Un seul message, avec « Réessayer » (fait)                               |
| ✅ Paramètres              | ~~Un interrupteur éteint est violet, il paraît allumé~~                                | Gris neutre quand il est éteint (fait)                                   |
| ✅ Paramètres, modules     | ~~Titre et ⓘ affichés deux fois~~                                                      | N'en garder qu'un (fait)                                                 |
| ✅ Relations               | ~~« Nouvelle relation » deux fois à l'écran~~                                          | Retirer celui du cadre vide (fait)                                       |
| ✅ Manuscrit vide          | ~~Deux boutons dans le cadre vide~~                                                    | Les placer au-dessus à droite (fait)                                     |
| ✅ Suivi de rédaction      | ~~Dernière colonne coupée à 1 280 px~~                                                 | Réduire ou rendre défilable (fait)                                       |
| ✅ Trame                   | ~~Deux boutons principaux côte à côte~~                                                | Un seul bouton principal (fait)                                          |
| ✅ Mots de passe           | ~~Deux icônes « œil » dans le champ : celle de Windows et celle de GANIS~~             | Masquer celle de Windows (fait)                                          |
| Petite fenêtre (520 × 400) | Aucun débordement                                                                      | Rien à faire                                                             |
| Clavier                    | Repère de focus visible sur 24 éléments sur 24                                         | Rien à faire                                                             |

Sur 87 écrans parcourus (roman et série), seuls l'éditeur du synopsis et les boutons de repli du suivi n'avaient pas de nom accessible (corrigé).

---

## F. Audit technique

- **Architecture :** bonne séparation entre interface, commandes et services. La trame, les arcs, les post-it et les fiches partagent la même file d'enregistrement depuis P0-3 ; les planches gardent la leur.
- **Code :** 52 désactivations de la règle React sur les dépendances. Fiches de personnages, lieux et monde très proches. Une refonte n'est pas justifiée.
- **Sécurité, vérifié :** contenu des projets privés chiffré, archives contrôlées, HTML nettoyé, navigation extérieure bloquée (testé pour la version publiée depuis P1-1). Aucune faille critique trouvée, ce qui ne prouve pas qu'il n'y en a pas.
- **Sécurité, risques réels :** installateur non signé, paquets `.ganixpkg` de données en clair.
- **Sécurité, risques plus théoriques :** clé d'appareil en clair hors Windows, `style-src 'unsafe-inline'`, actions CI non épinglées.
- **Performances (version de développement) :** démarrage en 2 à 3 s. Sur 5 000 scènes, la plupart des écrans s'ouvrent en moins de 1 s, le plateau en 3,9 s et la galerie en 6,4 s. Pas de fuite mémoire observée.
- **Données :** copies vérifiées, copie avant migration, reprise après interruption. Une trame, un arc ou une planche illisible est signalé et n'est plus remplacé (P2-1).
- **Tests :** chaque magasin qui enregistre des données a maintenant un test (5 sur 32 avant). Les tests Rust laissent des dossiers dans le dossier temporaire.
- **Documentation :** `FONCTIONNALITES.md` cite encore le jeu vidéo et le jeu de rôle.

---

## G. Plan priorisé

### P0 : critique

| Action                        | Solution                              | Fichiers                                                                    | Difficulté | Risque de régression | Validé quand                                      |
| ----------------------------- | ------------------------------------- | --------------------------------------------------------------------------- | ---------- | -------------------- | ------------------------------------------------- |
| ✅ **P0-3** Saisies perdues   | Fait                                  | Voir « Suivi des corrections »                                              | Moyenne    | Moyen (annulation)   | Refus et fermeture immédiate : rien n'est perdu   |
| ✅ **P0-1** Restauration      | Fait : voir « Suivi des corrections » | `backup_service.rs`, `BackupsSection.tsx`, `Dashboard.tsx`                  | Moyenne    | Moyen                | Base supprimée ou abîmée restaurée, avec tests    |
| ✅ **P0-2** Protéger `app.db` | Fait : voir « Suivi des corrections » | `app_backup_service.rs`, `app_db.rs`, `device.rs`, `lib.rs`, `DataLost.tsx` | Élevée     | Élevé (clés)         | `app.db` retirée : alerte, puis projets retrouvés |

### P1 : important

| Action                         | Solution                                                    | Fichiers                                                                                        | Dépend de  | Difficulté | Validé quand                                 |
| ------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------- | ---------- | -------------------------------------------- |
| ✅ **P1-1** Tests et CI        | Fait                                                        | Voir « Suivi des corrections »                                                                  | —          | Faible     | Toutes les étapes de la CI passent           |
| ✅ **P1-2** Statut exact       | Fait : voir « Suivi des corrections »                       | `saveStatus.ts`, `client.ts`                                                                    | P0-3       | Faible     | Chaque échec s'affiche                       |
| ✅ **P1-3** Exports            | Fait : voir « Suivi des corrections »                       | `novelExport.ts`, `epubExport.ts`, `sanitizeHtml.ts`, `ManuscriptView.tsx`, `StoryReadView.tsx` | —          | Moyenne    | Tests, et ouverture dans Word et une liseuse |
| ✅ **P1-4** Copies hors disque | Fait : voir « Suivi des corrections »                       | `external_backup_service.rs`, `ganix_service/protected.rs`, `ExternalBackupCard.tsx`            | P0-2       | Moyenne    | Projet retrouvé sur un autre ordinateur      |
| **P1-5** Diffusion             | ~~Mise à jour intégrée~~ (P1-5a), signature Windows (P1-5b) | `tauri.conf.json`, CI                                                                           | Certificat | Moyenne    | Installation et mise à jour sans alerte      |

### P2 : amélioration

| Action                                  | Solution                                      | Fichiers                                                                                                                          | Dépend de | Validé quand                                         |
| --------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------- |
| ✅ Fiche d'épisode (bug 12)             | Fait avec P0-3                                | Voir « Suivi des corrections »                                                                                                    | —         | Deux changements enchaînés sont gardés               |
| ✅ Écritures simultanées (bug 15, P2-3) | Fait : n'écrire que les champs reçus          | `system_note_service.rs`, `note_service.rs`, `structure_service.rs`, `novel_service.rs`, `project_service.rs`                     | —         | Un test par fonction, deux écritures en même temps   |
| ~~Messages de suppression~~ (fait)      | Textes FR et EN corrigés                      | `i18n/locales`                                                                                                                    | —         | Texte conforme à la corbeille                        |
| ✅ Notes système (bug 10)               | Fait : voir « Suivi des corrections »         | `system_note_service.rs`                                                                                                          | —         | 1,7 s pour 5 000 scènes                              |
| ~~Première copie~~ (fait)               | Relire le schéma ou réessayer                 | `project_db.rs`                                                                                                                   | —         | Duplication réussie du premier coup                  |
| ✅ « Rendre privé » (P2-2)              | Fait : voir « Suivi des corrections »         | `project_storage.rs`, `VisibilityCard.tsx`, `visibilityNotice.ts`                                                                 | —         | Une copie valide existe après                        |
| ✅ Données illisibles (P2-1)            | Fait : voir « Suivi des corrections »         | `project_service.rs`, `storedDocument.ts`, magasins trame, arcs et planches                                                       | P0-3      | Projet signalé, trame intacte                        |
| ✅ Champs de fiche illisibles (bug 16)  | Fait : voir « Suivi des corrections »         | `sheet_fields.rs`, `character_service.rs`, `location_service.rs`, `world_service.rs`, `system_note_service.rs`, `data_package.rs` | —         | Fiche abîmée : enregistrement refusé, champs intacts |
| ✅ Interface                            | Fait : voir « Suivi des corrections »         | Écrans cités en E                                                                                                                 | —         | Contrôle visuel et clavier                           |
| ✅ Planches et projets publics (P2-4)   | Fait : voir « Suivi des corrections »         | `board_service.rs`, `project_service.rs`, `ProjectDeleteDialog.tsx`                                                               | —         | Restauration possible                                |
| ✅ Double envoi d'une page              | Fait : voir « Suivi des corrections »         | `usePageScript.ts`                                                                                                                | P0-3      | Aucun doublon                                        |
| ✅ Tests manquants                      | Fait : voir « Tests des magasins de données » | `src/stores`                                                                                                                      | —         | Chaque magasin qui écrit a un test                   |

### P3 : évolution

| Action              | Solution                                        | Fichiers                                 | Dépend de                 |
| ------------------- | ----------------------------------------------- | ---------------------------------------- | ------------------------- |
| Dette technique     | Découper les gros composants au fil des besoins | `Workspace.tsx`, `StructureNodeView.tsx` | Tests P2                  |
| Performances        | Galerie, plateau, index de recherche            | `search_service.rs`, `PlotBoard.tsx`     | Mesure en version publiée |
| Ménage              | Documentation, dossiers de tests, « Bientôt »   | `FONCTIONNALITES.md`, tests Rust         | —                         |
| Nouvelles fonctions | Section C, dans l'ordre d'importance            | Selon la fonction                        | P0 et P1                  |

**Ordre :** ~~P1-1~~ → ~~P0-3~~ → ~~P0-1~~ → ~~P0-2~~ → ~~P1-2~~ → ~~P1-3~~ → ~~P1-4~~ → ~~P2-1~~ → ~~P2-2~~ → ~~P2-3~~ → ~~P2-4~~ → ~~P1-5a~~ → ~~bug 16~~ → ~~bug 17~~ → ~~reste de P2~~ → P1-5b → P3 (ordre validé le 25 décembre 2026).
