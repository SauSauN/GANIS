# Audit fonctionnel de GANIS : ce qui manque

> Décembre 2026. Fait à partir de `FONCTIONNALITES.md`, du code (`src/`, `src-tauri/src/`), des ADR et de l'audit de sécurité.
> Il ne liste que les **manques**. Ce qui existe déjà est décrit dans `FONCTIONNALITES.md`.

## Priorités

| Priorité | Sens |
|---|---|
| **P1 : essentiel** | Un auteur peut perdre son travail, ne pas pouvoir installer GANIS, ou trouver un type de projet vide. À faire en premier. |
| **P2 : important** | Attendu par la plupart des auteurs du type concerné ; son absence pousse vers un autre logiciel. |
| **P3 : confort** | Utile ou différenciant, mais on s'en passe. |

## Vue d'ensemble

| Type de projet | État | Manque principal |
|---|---|---|
| Roman | Complet | Export EPUB et réglages de mise en page (P2) |
| Manga / BD | Complet | Export des planches dessinées (P2) |
| Film | Très complet | Storyboard (P3) |
| Série | Très complet | Arcs de saison suivis épisode par épisode (P2) |
| Webtoon | Correct, emprunte au manga | Outils propres au défilement vertical (P2) |
| **Jeu vidéo** | **Aucun outil dédié** | Dialogues à embranchements, quêtes, variables (**P1**) |
| **Jeu de rôle** | **Aucun outil dédié** | PNJ jouables, rencontres, journal de campagne, aides de jeu (**P1**) |
| Personnalisé | Correct pour son rôle | Choisir les outils d'un autre type (P3) |

---

## 1. Outil général

### P1 : essentiel

| Manque | Constat | Proposition |
|---|---|---|
| **Copies de sécurité hors de l'ordinateur** | Les copies automatiques restent dans le dossier de données, sur le même disque (ADR 0002, 0006). Le `.ganix` est le seul moyen de sortir un projet, et il n'est **pas chiffré**. Un disque mort ou un vol fait perdre tous les projets. | Copie automatique vers un dossier choisi (clé USB, dossier OneDrive / Dropbox), chiffrée. Export `.ganix` chiffré par mot de passe en option. |
| **Installateur signé et mise à jour installée** | Les exécutables ne sont pas signés (audit de sécurité, GAN-01) : Windows affiche un avertissement SmartScreen. La vérification de mise à jour ne fait que comparer le numéro de version : il faut retélécharger soi-même. Le plugin `tauri-plugin-updater` n'est pas installé. | Signature du code, puis mise à jour signée installée en un clic. |
| **Univers partagé entre projets** | Un tome 2, une suite ou une adaptation (roman → série) ne peut pas réutiliser les personnages, lieux et fiches du monde du tome 1. La seule voie est de dupliquer le projet, et les deux copies divergent. C'est pourtant un argument de GANIS (« passage facile d'un format à l'autre », §28.2). | Copier des fiches vers un autre projet au minimum. Au mieux, un univers commun à plusieurs projets. |

### P2 : important

| Manque | Constat | Proposition |
|---|---|---|
| **Mode concentration** | Pas d'écran d'écriture épuré (sans barres ni panneaux) pour une scène. Seuls la vue épurée du plateau et le plein écran des relations existent. | Plein écran d'écriture : texte centré, compteur de mots discret, Échap pour sortir. |
| **Deux onglets côte à côte** | On ne peut pas afficher une fiche à côté d'une scène, ni deux scènes. L'aperçu des fiches (`SheetDock`) affiche une fiche et son inspecteur, pas deux onglets. | Écran partagé en deux groupes d'onglets. |
| **Commentaires dans le texte** ✅ (fait) | Impossible d'annoter un passage d'une scène ou d'une note (« à revoir », remarque de relecture). Il faut écrire dans le texte lui-même. | Commentaires ancrés sur une sélection, liste des commentaires ouverts, résolution. |
| **Packages annoncés « Bientôt »** | Packs d'icônes, listes, modèles de fiches et extensions sont affichés comme « Bientôt » dans Paramètres › Développeur (`DeveloperSection.tsx`). Seuls les thèmes existent. | Livrer au moins les **modèles de fiches** et les **listes**, sinon retirer les cartes « Bientôt ». |
| **Démos des autres types** | Les projets de démonstration couvrent roman, manga, film, série et webtoon. Rien pour jeu vidéo, jeu de rôle ni personnalisé (`seed_demo.rs`). | Une démo par type, une fois leurs outils faits. |

### P3 : confort

| Manque | Proposition |
|---|---|
| Carte du monde | Image de carte sur laquelle épingler les lieux. Un clic ouvre la fiche. |
| Minuteur d'écriture (sprints) | Séance chronométrée liée à « Aujourd'hui » : mots écrits pendant la séance. |
| Lecture à voix haute | Pour se relire : synthèse vocale de Windows, entièrement hors ligne. |
| Générateur de noms | Noms de personnages et de lieux par culture ou sonorité, reliable au module Peuples. |
| Synchronisation entre ordinateurs, version mobile | Hors du principe « 100 % hors ligne ». À n'envisager que par un dossier synchronisé choisi par l'auteur (voir P1, copies). |

---

## 2. Par type de projet

### Roman (Manuscrit)

Très complet : écriture, progression, objectifs du jour, remplacer partout, import, dossier éditorial, continuité.

| Priorité | Manque | Détail |
|---|---|---|
| P2 ✅ | **Export EPUB** (fait) | Formats actuels : Word, PDF, texte (`novelExport.ts`). L'EPUB est indispensable pour l'auto-édition (Kindle, Kobo) et les bêta-lecteurs sur liseuse. |
| P2 ✅ | **Réglages de l'export** (fait : Paramètres du projet › Mise en page des exports) | Police, interligne, en-têtes, saut de page entre chapitres, séparateur de scènes, page de titre. Prévoir un préréglage « manuscrit éditeur » (Times 12, double interligne, nom / titre / page en en-tête). |
| P2 ✅ | Commentaires de relecture (fait) | Voir l'outil général. Particulièrement utile en révision. |
| P3 | Répétitions et tics d'écriture | Mots trop répétés dans une page, phrases très longues, adverbes. Analyse locale, sans rien corriger. |
| P3 | Notes de bas de page | Absentes de l'éditeur de scène et de l'export. |

### Manga / BD (Scénario)

Très complet : cases, chemin de fer, pages hors récit, fabrication, export du scénario, continuité.

| Priorité | Manque | Détail |
|---|---|---|
| P2 ✅ | **Export des planches** (fait : PDF et .zip des dessins d'origine) | Les dessins rangés sur les pages se lisent dans GANIS (« Lire les pages »), mais ne s'exportent pas en PDF ou en images, dans l'ordre du chemin de fer, pour un éditeur ou un imprimeur. |
| P2 ✅ | Script pour le lettreur (fait) | Liste seule des bulles, page par page et case par case, numérotées, à placer au lettrage. Les textes sont aujourd'hui mêlés au scénario complet. |
| P3 | Modèles de page personnels | Dessiner et enregistrer ses propres dispositions de cases, en plus des modèles intégrés. |

### Webtoon

Il utilise le module Manga, avec un chemin de fer vertical.

| Priorité | Manque | Détail |
|---|---|---|
| P2 ✅ | **Longueur de l'épisode** (fait : cases visées par épisode et part de cases muettes ; la hauteur en pixels n'est pas mesurée) | Hauteur totale visée et rythme du défilement (espaces entre les cases), plutôt qu'un nombre de pages. |
| P2 ◐ | Export d'épisode (bande verticale faite, 800 × 1 280 px ; vignette non faite) | Bande verticale découpée aux dimensions demandées par les plateformes, plus la vignette de l'épisode. |
| P3 | Calendrier de publication | Rythme hebdomadaire, épisodes d'avance (« buffer »), échéances. La série a déjà les échéances, à reprendre ici. |

### Film

Le type le plus complet : format standard, révisions, dépouillement, plan de travail, tableau de liège, import et export Fountain / FDX.

| Priorité | Manque | Détail |
|---|---|---|
| P3 | Storyboard | Une image par plan, dans la scène, et une lecture en planches. |
| P3 | Calendrier de tournage | Le plan de travail regroupe les scènes, mais ne les place pas sur des jours de tournage. |

### Série

Les mêmes outils que le film, plus le suivi des épisodes et la bible.

| Priorité | Manque | Détail |
|---|---|---|
| P2 ✅ | **Arcs de saison** (fait : grille dans le Suivi des épisodes) | Voir sur une grille, épisode par épisode, quelles intrigues (A, B, C, fil rouge) avancent. Aujourd'hui, il faut passer par le plateau des trames, sans vue par épisode. |
| P3 | Structure d'un épisode | Préréglages teaser / actes / tag selon le format (26, 52 minutes). |

### Jeu vidéo (P1 : aucun outil dédié)

Le type n'a que les modules communs, avec un découpage actes › quêtes › missions. Rien n'est propre à l'écriture de jeu.

| Priorité | Manque | Détail |
|---|---|---|
| **P1** | **Dialogues à embranchements** | Arbre de répliques avec choix du joueur, conditions et conséquences ; un aperçu pour « jouer » le dialogue. C'est le cœur de l'écriture de jeu. |
| **P1** | **Fiches de quête** | Objectifs, déclencheur, récompense, PNJ et lieux impliqués, état (verrouillée, active, terminée), quêtes qui en débloquent d'autres. |
| P2 | Variables et drapeaux | Ce que le joueur a fait ou possède (« a parlé au forgeron »), utilisés par les dialogues et les quêtes, avec une vérification par le moteur de cohérence. |
| P2 | Export pour les moteurs | JSON, ou formats Ink / Yarn Spinner, pour reprendre les dialogues dans Unity, Godot ou Unreal. |
| P3 | Fins multiples | Chemins menant à chaque fin, et ce qui y conduit. |

### Jeu de rôle (P1 : aucun outil dédié)

Le type n'a que les modules communs, avec un découpage scénarios › sessions › rencontres.

| Priorité | Manque | Détail |
|---|---|---|
| **P1** | **Journal de campagne** | Compte rendu de chaque session jouée : ce qui s'est passé, décisions des joueurs, fils ouverts. C'est distinct du scénario prévu. |
| **P1** | **Caractéristiques des PNJ et des créatures** | Bloc de caractéristiques libre (nom / valeur), indépendant du système de jeu, sur les fiches personnage et faune. |
| P2 | Fiches de rencontre | Adversaires, terrain, enjeux, trésor, issue. |
| P2 | Secrets du MJ et aides de jeu | Distinguer ce que savent les joueurs de ce que sait le MJ. Afficher une image ou un texte en plein écran (second écran) pour la table. |
| P2 | Personnages joueurs | Fiches des PJ avec le nom du joueur, et leurs liens avec l'univers. |
| P3 | Tables aléatoires | Rencontres, noms, butins, tirés au dé. |

### Personnalisé

Il fait ce qu'on lui demande : un découpage générique entièrement renommable et les modules communs.

| Priorité | Manque | Détail |
|---|---|---|
| P3 | Emprunter les outils d'un type | Activer, par exemple, le Manuscrit ou le Scénario sur un projet personnalisé (nouvelle, podcast, bande dessinée courte). |

---

## 3. Ordre de travail proposé

1. **Copies hors de l'ordinateur** et **`.ganix` chiffré** : la sécurité du travail avant tout.
2. **Signature et mise à jour installée** : sans elles, chaque version doit être retéléchargée à la main.
3. **Jeu de rôle** : journal de campagne et caractéristiques. C'est le plus proche de l'existant (fiches, liens, découpage).
4. **Jeu vidéo** : quêtes, puis dialogues à embranchements. C'est le plus gros chantier.
5. **Univers partagé entre projets.**
6. **Export EPUB et réglages d'export du roman.**
7. Mode concentration, écran partagé, commentaires.
8. Les P2 propres à chaque type, puis les P3.
