# Audit UX/UI de GANIS — 17 décembre 2026

> Audit réalisé **sans aucune modification du code**. L'application réelle a été pilotée (exécutable Tauri `target/debug/ganis.exe` recompilé, interface servie par Vite) sur un **dossier de données temporaire** : aucun compte ni projet existant n'a été touché.
> Méthode : 3 passages automatisés (Playwright relié à WebView2), **245 captures** à 1280 × 800, 960 × 620 et 800 × 600, en thème clair et sombre, sur les projets d'exemple Roman, Manga, Série et Film, un projet vierge, puis lecture du code concerné. Sur chaque écran, des contrôles automatiques ont relevé : éléments interactifs sans nom accessible, zones cliquables de moins de 24 px, textes de moins de 12 px, contrastes sous WCAG AA et structure des titres.
>
> Légende des preuves : **[V]** vu à l'écran ou mesuré dans l'application, **[C]** confirmé dans le code, **[H]** hypothèse à valider par un test utilisateur.

---

## PARTIE 1 — Synthèse générale

| Indicateur | Valeur |
|---|---|
| Interfaces examinées | **71** écrans, vues, fenêtres et menus distincts (voir Partie 2) |
| Composants examinés | ≈ **60** familles de composants (boutons, champs, onglets, cartes, arbres, menus, fenêtres, barres…) ; 30 à 104 éléments interactifs mesurés par écran |
| Problèmes retenus | **34** |
| Répartition | **P0 : 0 · P1 : 4 · P2 : 18 · P3 : 12** |

**Aucun problème P0.** Aucune perte de données, aucune action essentielle inaccessible, aucun écran bloquant n'a été constaté. Plusieurs protections sont déjà en place et fonctionnent :
- fenêtres qui refusent de se fermer sur une saisie en cours ;
- corbeille de 30 jours et bouton « Annuler » ;
- notifications mises en pause au survol ;
- rechargement de la fenêtre (F5, Ctrl+R) bloqué ;
- `prefers-reduced-motion` respecté ;
- couleurs de base au-dessus de 4,5:1.

**Principaux problèmes structurels**
1. **Des contenus essentiels n'apparaissent pas au premier regard.** La liste des projets est repliée par défaut, et le graphe des relations s'ouvre sur une zone vide (UX-01, UX-02).
2. **L'aide interrompt plus qu'elle n'accompagne.** Le guide de démarrage compte 17 étapes, et certaines étapes de tutoriel ne tiennent pas compte du contexte (UX-04, UX-05). *Rectifié : seuls le tutoriel du type de projet et ceux des 5 modules du monde s'ouvrent d'eux-mêmes, pas celui de chaque module (voir « Rectifications »).*
3. **La densité l'emporte sur la lisibilité dans les vues de travail.** Le plateau des trames descend à 9,6 px, la zone d'écriture d'une scène est étroite, et l'arborescence du découpage apparaît deux fois (UX-03, UX-06, UX-21).
4. **La couleur porte seule certaines informations, et certaines couleurs servent de texte.** C'est le cas des types de relation, des échéances dépassées et des pastilles de trames (UX-07, UX-08, UX-09).
5. **Les libellés et repères varient entre types de projet.** Il y a cinq noms pour « lire l'histoire », un bouton « Voir le tutoriel » présent ou absent selon le module, et des compteurs sans légende (UX-12, UX-13, UX-15).

**Niveau de maturité.** Je ne donne volontairement pas de note chiffrée : aucune méthode de pondération n'a été validée avec toi. Qualitativement, le socle est **avancé** :
- tokens de couleur documentés et contrastés ;
- composants partagés (`field.ts`, `segmented.ts`, `button.tsx`) ;
- états de chargement soignés, raccourcis clavier, palette de commandes, recherche transversale ;
- adaptation correcte à 800 px : menu « hamburger » et panneau latéral masqué.

Les défauts relevés relèvent surtout de l'**ergonomie des vues denses** et de l'**orchestration de l'aide**, pas du socle.

---

## PARTIE 2 — Inventaire des interfaces

Statut : ✅ examinée dans l'application · 🟡 examinée partiellement (capture sans interaction approfondie) · 📄 examinée dans le code seulement · ⛔ non testée.

### A. Hors projet
| # | Interface | Fichier principal | Statut |
|---|---|---|---|
| 1 | Accueil (« Donnez forme à vos histoires ») | `pages/Welcome.tsx` | ✅ |
| 2 | Création du premier compte (+ erreurs de validation) | `pages/Setup.tsx` | ✅ |
| 3 | Connexion | `pages/Login.tsx` | ⛔ |
| 4 | Inscription, Récupération (clé, e-mail) | `pages/Register.tsx`, `Recover*.tsx` | ⛔ |
| 5 | Assistant du premier lancement (langue, niveau) | `startup/FirstRunWizard.tsx` | 📄 (sauté par le lanceur de test) |
| 6 | Guide de démarrage (17 étapes) | `layout/HelpDialogs.tsx` | ✅ |
| 7 | Tableau de bord vide | `pages/Dashboard.tsx` | ✅ |
| 8 | Tableau de bord avec projets (replié, puis déplié) | `pages/Dashboard.tsx`, `projects/ProjectCard.tsx` | ✅ |
| 9 | Fenêtre « Créer un nouveau projet » / « Modifier » | `projects/ProjectFormDialog.tsx` | ✅ |
| 10 | Menu « ⋯ » d'une carte projet | `documents/ActionMenu.tsx` | ✅ |
| 11 | Confirmation « Mettre ce projet à la corbeille ? » | `pages/Dashboard.tsx` | ✅ |
| 12 | Paramètres généraux : Compte, Apparence, Enregistrement, Développeur | `pages/Settings.tsx`, `settings/*` | ✅ |
| 13 | Packages | `pages/Packages.tsx` | ✅ |
| 14 | Rythme de travail | `pages/Activity.tsx` | ✅ |
| 15 | Éditeur de thème | `pages/ThemeEditor.tsx` | ⛔ |
| 16 | Menus Fichier, Édition, Affichage, Projet, Aide | `layout/MenuBar.tsx` | ✅ |
| 17 | Menu utilisateur | `layout/UserMenu.tsx` | ⛔ (non ouvert par l'automate) |
| 18 | Verrouillage après inactivité, appareil verrouillé | `layout/IdleLock.tsx`, `auth/DeviceLocked.tsx` | ⛔ |
| 19 | Import/Export .ganix (fenêtres et progression) | `projects/Ganix*.tsx` | 📄 (fenêtres de fichiers natives) |

### B. Espace de travail (communs à tous les types)
| # | Interface | Statut |
|---|---|---|
| 20 | Barre de titre, barre d'activités (repliée et dépliée), panneau des fonctionnalités, onglets, barre d'état | ✅ |
| 21 | Aucun onglet ouvert | ✅ |
| 22 | Palette de commandes (Ctrl+K), avec et sans saisie | ✅ |
| 23 | Panneau de recherche | ✅ |
| 24 | « Que voulez-vous créer ? » (Ctrl+N) | ✅ |
| 25 | Raccourcis clavier, Centre d'aide | ✅ |
| 26 | Tutoriels de module (11 vus) | ✅ |
| 27 | Détails : Accueil, Synopsis, Glossaire, Galerie, Historique, Corbeille | ✅ |
| 28 | Notes : liste, éditeur, mur de post-it, planches d'inspiration | ✅ (éditeur 🟡) |
| 29 | Découpage : plan du récit, fiche d'une scène | ✅ |
| 30 | Trame : plateau, événement sélectionné et inspecteur, frise, lecture, cohérence, filtre par trame | ✅ |
| 31 | Personnages : liste (cartes), fiche, panneau « Modifier la relation », relations (graphe, matrice), arcs | ✅ |
| 32 | Lieux, Objets, Faune et flore, Factions, Peuples, Magie : listes | ✅ (fiches 🟡) |
| 33 | Paramètres du projet : 15 sections | ✅ |
| 34 | Thème sombre (plateau, personnages), fenêtres de 960 et 800 px | ✅ |

### C. Vues propres à un type de projet
| # | Interface | Statut |
|---|---|---|
| 35 | Roman › Manuscrit, Suivi de rédaction, Rechercher et remplacer, Importer, Dossier éditorial, Continuité | ✅ |
| 36 | Roman › Mode lecture plein écran (▶) | ✅ |
| 37 | Manga › Lecture, Chemin de fer, Suivi de fabrication, Suivi du scénario, Continuité | ✅ |
| 38 | Série › Lecture du scénario, Suivi des épisodes, Tableau de liège, Dépouillement, Continuité, Import | ✅ |
| 39 | Film, Webtoon | 📄 (projets créés, non parcourus en détail : vues partagées avec Série et Manga) |
| 40 | Projet vierge : premier contact avec chaque module | ✅ |

**Non testé, à signaler :** glisser-déposer (cartes, onglets, trames), sortie réelle des exports (PDF, DOCX, EPUB), lecteur d'écran réel (NVDA ou Narrateur), thème « Contraste élevé » appliqué, écrans de connexion et de récupération, verrouillage, éditeur de thème, perte de connexion (sans objet : l'application est hors ligne).

---

## PARTIE 3 — Audit détaillé par interface

### 3.1 Tableau de bord

**Élément : section « Tous les projets »**
- Fonction actuelle : liste de toutes les cartes projet, repliable.
- Problème constaté [V][C] : la liste est **repliée à chaque arrivée** (`useState(false)`, jamais mémorisé). Avec 5 projets et aucun encore ouvert (cas d'un import, des projets d'exemple ou d'un nouvel ordinateur), l'écran n'affiche **aucune carte** : quatre compteurs, puis un titre replié et 400 px de vide.
- Principes : Visibility of System Status, Recognition over Recall, Discoverability.
- Pourquoi est-ce problématique ? L'action principale de l'écran (ouvrir un projet) demande un clic de plus, et ce n'est pas évident : l'écran a l'air vide.
- Impact : désorientation au premier usage, clic supplémentaire à chaque retour.
- Correction :
  - déplier par défaut quand la section « Récents » est absente ou contient moins de 3 projets ;
  - mémoriser l'état choisi dans `preferences.ts` (clé `dashboard.listOpen`).
- Résultat attendu : au moins une rangée de cartes visible dès l'arrivée.
- Priorité **P1** · Complexité faible · `src/pages/Dashboard.tsx:89` et `:204`.

**Élément : quatre tuiles « Projets actifs / Favoris / Archivés / Corbeille »**
- Fonction actuelle : filtres de la liste, présentés comme des tuiles de statistiques (nombre en 24 px).
- Problème [V] : l'apparence est celle d'indicateurs, pas de filtres. Le filtre actif n'est signalé que par un liseré. Elles occupent 110 px de haut, et affichent quatre « 0 » quand le compte est vide.
- Principes : Affordance, Signifiers, Jakob's Law (des filtres ressemblent à des onglets ou à des puces).
- Correction :
  - les remplacer par un sélecteur segmenté `SEGMENTED_GROUP` (`components/common/segmented.ts`) : « Actifs 5 · Favoris 0 · Archivés 0 · Corbeille 0 » sur 32 px ;
  - le masquer tant qu'aucun projet n'existe.
- Priorité **P2** · Complexité faible · `Dashboard.tsx` (bloc des filtres, l. ~545-570).

**Élément : cartes projet**
- Constat [V] :
  - même icône « document » pour tous les types ;
  - badge « Privé » sur toutes les cartes de l'espace privé, alors que ce badge n'apporte aucune information puisque l'espace entier est privé.
- Principes : Recognition over Recall, Aesthetic and Minimalist Design.
- Correction :
  - utiliser l'icône du type (celles de `workspace/modules.ts`) ;
  - n'afficher la visibilité que si elle diffère de celle de l'espace.
- Priorité **P3** · faible · `src/components/projects/ProjectCard.tsx`.

**Éléments conformes** : bouton principal « Nouveau projet » unique et coloré, recherche pleine largeur avec libellé accessible, état vide avec action, confirmation de corbeille claire et réversible (30 jours plus « Annuler »).

### 3.2 Accueil et création du compte

**Élément : boutons « Commencer » / « Se connecter »**
- Problème [V] : « Commencer », le bouton principal, ouvre l'**espace public non chiffré**. Cette conséquence n'est expliquée qu'à l'étape 2 du guide, après coup.
- Principes : Error Prevention, Match Between System and Real World.
- Impact : un auteur peut créer ses premiers textes sans chiffrement sans l'avoir compris.
- Correction : renommer le bouton « Essayer sans compte » et ajouter sous les boutons une ligne en `text-xs text-muted-foreground` : « Sans compte, vos projets ne sont pas chiffrés et restent visibles par tous sur cet ordinateur. »
- Priorité **P2** · faible · `src/pages/Welcome.tsx`, `i18n/locales/*/welcome.json`.

**Élément : carte « Bienvenue dans GANIS » (Setup)**
- Constat [V] : aucun titre `h1` sur l'écran (« Bienvenue… » est un `div`). La validation en ligne est bonne : message d'erreur et consigne sous chaque champ, cadre rouge.
- Correction : rendre le titre en `<h1>` (même style).
- Priorité **P3** · faible · `src/pages/Setup.tsx`.

### 3.3 Aide intégrée

**Élément : tutoriels de module ouverts d'office**
- Problème [V][C] : au niveau « Je débute », qui est aussi la valeur par défaut tant que l'assistant n'a rien enregistré, **chaque module ouvre une fenêtre modale à sa première visite**. Sur le projet Roman, on compte 11 fenêtres de 5 à 8 étapes, en plus du tutoriel du type de projet (8 étapes) et du guide de démarrage (17 étapes). L'étape 1 du tutoriel « Objets » dit « Activez le module » avec un bouton « Ouvrir : Objets » alors que l'utilisateur **est déjà dans ce module**.
- Principes : User Control and Freedom, Cognitive Load, Progressive Disclosure, Peak-End Rule.
- Impact : chaque découverte d'un module commence par une interruption ; on apprend vite à fermer sans lire.
- Correction :
  1. dans `showTutorialOnce` (`src/lib/tutorials.ts:314`), ne plus ouvrir la fenêtre. À la place, afficher dans le panneau du module une bannière non bloquante : icône, « Découvrir ce module · 5 étapes », boutons « Voir » et « Plus tard ». Ce sont les deux boutons de la bannière ; le cadre vide, lui, reste sans bouton ;
  2. sauter les étapes dont la condition est déjà remplie : ajouter un champ `skipWhen?: (ctx) => boolean` aux étapes, par exemple « module actif » pour l'étape « Activez le module ».
- Priorité **P2** (atténué par le choix du niveau) · moyenne · `src/lib/tutorials.ts`, `src/components/workspace/TutorialDialog.tsx`.

**Élément : guide de démarrage (17 étapes)**
- Problème [V] : 17 pastilles et autant d'écrans, ouverts juste après la création du compte.
- Principes : Miller's Law, Chunking, Pareto.
- Correction : garder 5 étapes (espaces, projet, modules, enregistrement, aide). Déplacer les autres dans « Aide › Centre d'aide », par module.
- Priorité **P2** · faible (contenu) · `src/components/layout/HelpDialogs.tsx`, `i18n/*/help.json`.

### 3.4 Espace de travail : cadre commun

**Élément : aucun onglet ouvert**
- Problème [V][C] : seul le logo au trait (160 px) s'affiche, sans texte visible (choix assumé en commentaire, `Workspace.tsx:1030`). Cela contredit la règle retenue pour GANIS : « cadre vide = icône + texte ».
- Principes : Visibility of System Status, Help and Documentation.
- Correction : sous le logo, ajouter un `<p className="text-sm text-muted-foreground">` « Aucun onglet ouvert » et une ligne d'aide « Choisissez une fonctionnalité à gauche, ou Ctrl+K », sans bouton.
- Priorité **P2** · faible · `src/pages/Workspace.tsx:1029-1037`.

**Élément : mode plein écran ou lecture (double-clic sur un onglet, bouton ▶)**
- Problème [V][C] : en mode agrandi, la barre d'activités et le panneau disparaissent, et **Échap ne fait pas revenir** : aucun gestionnaire `Escape` n'agit sur `maximized` (`Workspace.tsx:199`). Seule une petite icône en haut à droite permet de sortir.
- Principes : User Control and Freedom, Jakob's Law (Échap quitte le plein écran partout ailleurs).
- Correction :
  - sur `keydown` `Escape`, appeler `setMaximized(false)` si le focus n'est ni dans un champ, ni dans l'éditeur, ni dans un menu ouvert ;
  - remplacer l'icône de sortie par un bouton texte « Quitter le plein écran (Échap) ».
- Priorité **P2** · faible · `src/pages/Workspace.tsx`, `src/components/workspace/WorkspaceTabs.tsx`.

**Élément : onglets**
- Constat [V][C] : la zone cliquable de l'onglet (`button role=tab`) mesure **20 px de haut** dans une barre de 36 px. Les 16 px restants ne réagissent pas, et le titre d'aperçu en italique est tronqué à 144 px.
- Principes : Fitts's Law, WCAG 2.5.8.
- Correction : donner `h-full` au `button role=tab` et des marges intérieures `px-3` (bouton de fermeture gardé à part, 24 × 24).
- Priorité **P3** · faible · `src/components/workspace/WorkspaceTabs.tsx:204-215`.

**Élément : barre d'activités repliée (13 icônes dans un projet Roman avec modules du monde)**
- Problème [V] : les icônes cube, empreinte, drapeau, masque et éclair ne disent pas d'elles-mêmes « Objets », « Faune et flore », « Factions », « Peuples » ou « Magie ». Le nom accessible « Magie » ne contient pas le libellé visible « Magie et pouvoirs » (WCAG 2.5.3).
- Principes : Recognition over Recall, Hick's Law, Gestalt (proximité).
- Correction :
  - séparer les modules du monde par un trait et un intitulé « Monde » (visible en mode déplié) ;
  - `aria-label` = libellé complet ;
  - garder l'infobulle.
- Priorité **P2** · faible · `src/components/layout/ActivityBar.tsx`, `src/components/workspace/modules.ts`.

**Élément : barre d'état**
- Constat [V] :
  - « Enregistré à 16:44 » et « Projet local » s'affichent sur le tableau de bord et dans les paramètres, alors qu'aucun projet n'est ouvert ;
  - les boutons de zoom mesurent 20 × 20 et la piste du curseur 4 px de haut.
- Principes : Visibility of System Status (une information vraie), Fitts.
- Correction :
  - masquer ces deux indications hors de `/workspace` ;
  - boutons de zoom en `size-6` ;
  - curseur avec `h-4` de zone active.
- Priorité **P3** · faible · `src/components/layout/StatusBar.tsx`, `StatusZoom.tsx:25,70`.

**Élément : boutons « ⓘ » (InfoTip, 162 usages)**
- Constat [V][C] :
  - 20 × 20 px ;
  - présents sur chaque titre de carte des paramètres, souvent jusqu'à 4 par écran.
- Principes : Aesthetic and Minimalist Design, Fitts.
- Correction :
  - zone cliquable de 24 px, avec un `after:` invisible pour garder le dessin ;
  - réserver « ⓘ » aux notions non évidentes ; ailleurs, une phrase de description sous le titre suffit.
- Priorité **P3** · faible pour la taille, moyenne pour le tri des usages · `src/components/common/InfoTip.tsx:23`.

### 3.5 Découpage

**Élément : fiche d'une scène (texte du roman)**
- Problème [V] : à 1280 px, l'éditeur de texte n'occupe que la colonne droite, soit environ **370 px de texte, 8 à 10 mots par ligne**. Sa barre d'outils se replie sur 3 lignes. La carte de gauche consacre 120 px à un grand « 2 ».
- Principes : Pareto (écrire est l'action principale), Visual Hierarchy, Typography (55 à 75 caractères par ligne).
- Correction : sous 1440 px, empiler la carte d'identité au-dessus, réduite à un bandeau de 64 px (numéro, titre, fil d'Ariane, « Voir dans le plan »). Donner à l'éditeur toute la largeur avec `max-w-[70ch]`, et une barre d'outils sur une ligne avec débordement dans le menu « ⋯ ».
- Priorité **P1** · moyenne · `src/components/workspace/views/StructureNodeView.tsx`, `StructureNodeSections.tsx`.

**Élément : arbre du panneau latéral**
- Problème [V] : après un clic, la ligne sélectionnée défile horizontalement : « Scène 2 » devient « ıe 2 — La plaquot… ».
- Principes : Prägnanz, Predictability.
- Correction : `overflow-x: hidden` sur le conteneur de l'arbre (le texte est déjà tronqué par `truncate`), et `scrollIntoView({ block: "nearest", inline: "nearest" })` sur les lignes.
- Priorité **P2** · faible · `src/components/structure/SideBarStructure.tsx`.

**Élément : Plan du récit**
- Constats [V] :
  - l'arborescence complète figure **deux fois**, dans le panneau et dans la vue ;
  - trois boutons principaux de même poids (« + Partie », « + Chapitre », « + Scène ») ;
  - colonne de nombres (« 11 », « •2 », « •1 ») sans en-tête ;
  - « Modèle de découpage » occupe le haut de la vue alors qu'on le règle une seule fois.
- Principes : Von Restorff, Recognition over Recall, Progressive Disclosure.
- Correction :
  - un seul bouton principal « + Scène », les deux autres en `variant="outline"` ;
  - en-tête de colonne « Événements » (et `title` sur chaque nombre) ;
  - déplacer le modèle dans une partie repliable « Modèle : Roman ▸ » ;
  - [H] replier le panneau latéral quand la vue « Plan » est active (à tester).
- Priorité **P2** pour les compteurs, **P3** pour le reste · faible · `src/components/workspace/views/StructurePlanView.tsx`.

### 3.6 Trame

**Élément : cartes du plateau des trames**
- Problème [V][C] : à 100 % de zoom, la description est à 11,5 px, les personnages à 10,5 px, la puce de scène et la pastille à 9,6 px (`0.6rem`). Cela contredit la règle des 12 px minimum adoptée le 0f7a1fb.
- Principes : Typography Hierarchy, Accessibility (lisibilité).
- Correction : à zoom 1, `Math.max(12, 12 * m.zoom)` pour les lignes secondaires et `text-xs` (12 px) pour les puces. Les tailles inférieures restent autorisées seulement quand le zoom est inférieur à 100 %.
- Priorité **P2** · faible · `src/components/plot/PlotBoard.tsx:1085, 1090, 1114, 1123`.

**Élément : barre d'outils du plateau**
- Constat [V] : « + Événement » et « + Trame » sont tous deux en bleu plein ; l'icône « courbe de tension » n'a pas de libellé visible.
- Correction : « + Trame » en `outline` ; libellé « Tension » à côté de l'icône au-dessus de 1100 px.
- Priorité **P3** · faible · `src/components/plot/PlotBoardToolbar.tsx`.

**Élément : projet vierge, plateau vide**
- Constat [V] : la colonne « Trame principale » est vide, sans invitation. L'inspecteur ouvert à droite (« Aucun événement ») prend 320 px pour rien.
- Correction : inspecteur fermé tant que rien n'est sélectionné ; texte d'état vide dans la première rangée (« Ajoutez un premier événement avec + Événement »).
- Priorité **P3** · faible · `PlotBoard.tsx`, `PlotPanel.tsx`.

### 3.7 Personnages

**Élément : graphe des relations**
- Problème [V][C] : à l'ouverture, le graphe montre une **surface vide** (constaté à 1280 et à 800 px, après 3,5 s d'attente). Les personnages n'apparaissent que dans la mini-carte. Cause : le cadrage automatique est bridé à `FIT_MIN_ZOOM = 0.45`. Comme les personnages sans relation sont placés loin du groupe, l'ensemble ne tient pas à 45 % et la vue se centre sur le vide.
- Principes : Visibility of System Status, Direct Manipulation.
- Impact : on croit qu'il n'y a pas de relations.
- Correction : au premier cadrage, utiliser `minZoom: 0.15` (le minimum du graphe) ; placer les personnages isolés en rangée sous le groupe principal plutôt qu'au loin ; garder 0,45 seulement pour les re-cadrages suivants.
- Priorité **P1** · moyenne · `src/components/relations/RelationGraph.tsx:61, 354, 408`.

**Élément : types de relation affichés en couleur dans la fiche**
- Problème [V] : « ↔ Rivalité » est écrit en orange #ea580c (**3,56:1**) et « ↔ Amitié » en vert #16a34a (**3,30:1**) sur blanc.
- Principe : WCAG 1.4.3.
- Correction : texte en `text-foreground` et couleur réservée à une pastille de 8 px avant le nom ; ou teintes 700 (#c2410c 5,2:1, #15803d 5,0:1).
- Priorité **P2** · faible · `src/components/relations/useRelationColors.ts` et liste des relations de la fiche (`CharacterEditView.tsx`).

**Élément : panneau « Modifier la relation »**
- Constat [V] :
  - deux pictogrammes d'échange superposés (rond orange « Réciproque » et ⇄ dessous) sans distinction de rôle ;
  - les noms sont tronqués dans des champs de 115 px.
- Principes : Signifiers, Consistency.
- Correction :
  - « Réciproque » en interrupteur `Switch` libellé ;
  - « Inverser le sens » en bouton texte ;
  - noms sur deux lignes sous les portraits.
- Priorité **P2** · faible · `src/components/relations/RelationDialog.tsx`.

**Élément : champs « Nom complet »**
- Constat [V][C] : deux champs sous un seul libellé ; le second (« CASTAING ») n'a pas de libellé visible (seulement `aria-label`).
- Principe : Accessible Forms (libellé permanent).
- Correction : deux libellés « Prénom » et « Nom » côte à côte (`grid-cols-2`).
- Priorité **P3** · faible · `src/components/characters/CharacterForm.tsx:284-293`.

**Élément : cartes de la liste**
- Constat [V] : la barre de progression « 29 % » n'a pas de libellé, et on ne sait pas qu'elle mesure le remplissage de la fiche.
- Correction : texte « Fiche remplie · 29 % ».
- Priorité **P3** · faible · `src/components/workspace/views/CharacterListView.tsx`.

### 3.8 Manuscrit, scénario et suivis

**Élément : texte justifié du manuscrit**
- Constat [V] : justification sans césure, d'où de larges blancs (« le dos   tourné   au poêle »).
- Correction : `hyphens: auto` et `lang="fr"` (ou la langue de l'interface) sur le conteneur.
- Priorité **P3** · faible · `src/components/novel/manuscript.css`.

**Élément : échéances des épisodes (Série › Suivi des épisodes)**
- Constat [V][C] : une échéance dépassée n'est signalée que par le **rouge**. Le texte `sr-only` aide les lecteurs d'écran mais rien n'est visible pour les personnes daltoniennes.
- Principe : WCAG 1.4.1.
- Correction : ajouter une icône `AlertCircle` de 14 px et « en retard » en `text-xs`.
- Priorité **P2** · faible · `src/components/series/SeriesProgressView.tsx:248`.

**Élément : libellés blancs sur couleurs de trame (arcs de saison, puces de série)**
- Constat [V] : « Inès et sa mère, épisode 1… » est en blanc sur une couleur claire (**2,13:1**).
- Correction : choisir la couleur du texte selon la luminance du fond (utilitaire déjà présent dans `lib/colorTheme.ts`).
- Priorité **P2** · faible · `src/components/series/SeasonArcsCard.tsx`, `lib/colorTheme.ts`.

**Élément : chemin de fer (manga)**
- Constat [V] : les compteurs « 22/22 » et « 13/27 » ne sont signalés que par des icônes, et l'icône « ↻ » sur certaines pages n'a pas de légende visible.
- Correction : « Scénario 22/22 » et « Dessin 13/27 » en texte ; légende des pictogrammes dans l'infobulle « ⓘ » existante.
- Priorité **P2** · faible · `src/components/manga/FlatplanView.tsx`.

### 3.9 Notes, recherche, paramètres

**Élément : extraits de la recherche**
- Constat [V] : un extrait affiche une valeur interne « #3d4a5… » (couleur), parce que la recherche indexe les champs de couleur.
- Principe : Match Between System and Real World.
- Correction : exclure les champs de type couleur, image et identifiant de l'indexation.
- Priorité **P2** · faible · `src/lib/search.ts` et/ou `src-tauri/src/services/search_service.rs`.

**Élément : bouton « Enregistrer » des notes**
- Constat [V][C] : le bouton est visible, grisé, alors que l'enregistrement automatique est actif par défaut (3 s) et que la barre d'état dit « Enregistré à… ». Ce double signal est inutile.
- Correction : ne l'afficher que si l'enregistrement automatique est désactivé, ou quand une modification est en attente.
- Priorité **P3** · faible · `src/components/workspace/views/NoteEditView.tsx`, `common/SaveButton.tsx`.

**Élément : Paramètres › Compte › Rôle « Utilisateur »**
- Constat [V] : le rôle n'a plus de signification depuis le retrait de l'administrateur.
- Correction : retirer la ligne.
- Priorité **P3** · faible · `src/components/settings/AccountSection.tsx`.

**Éléments conformes** :
- Apparence (cartes de thème avec aperçu et coche, choix « Système ») ;
- palette Ctrl+K (résultats groupés, mot surligné, « Échap » affiché) ;
- fenêtre « Que voulez-vous créer ? » (chiffres 1 à 0, mémoire du dernier choix) ;
- fenêtres protégées contre la fermeture accidentelle ;
- notifications en `aria-live`, mises en pause au survol.

---

## PARTIE 4 — Tableau global des corrections

| ID | Interface | Élément | Problème | Correction | Priorité | Complexité |
|---|---|---|---|---|---|---|
| UX-01 | Tableau de bord | Section « Tous les projets » | Repliée par défaut, l'écran ne montre aucune carte | Déplier si peu de récents et mémoriser l'état | **P1** | Faible |
| UX-02 | Personnages › Relations | Graphe | S'ouvre sur une zone vide : les personnages sans relation sont rejetés très loin du groupe | Isolés placés sur un anneau autour du groupe, cadrage jusqu'à 0,15 | **P1** | Moyenne |
| UX-03 | Découpage › Scène | Éditeur de texte | Zone d'écriture d'environ 370 px, barre sur 3 lignes | Carte réduite en bandeau, éditeur pleine largeur, 70ch | **P1** | Moyenne |
| UX-04 | Aide | Tutoriels de module | Étape « Activez le module » montrée alors qu'il est déjà activé | Sauter l'étape quand le module est actif | P2 (rectifié, était P1) | Faible |
| UX-05 | Aide | Guide de démarrage | 17 étapes | Réduire à 5 et déplacer le reste au centre d'aide | P2 | Faible |
| UX-06 | Trame › Plateau | Cartes | Textes de 9,6 à 11,5 px à 100 % | Minimum 12 px à zoom 1 | P2 | Faible |
| UX-07 | Personnages › Fiche | Types de relation | Texte coloré à 3,3–3,6:1 | Couleur en pastille, texte en `foreground` | P2 | Faible |
| UX-08 | Série › Suivi | Échéances | Retard signalé par la couleur seule | Icône et « en retard » | P2 | Faible |
| UX-09 | Série › Arcs | Puces colorées | Blanc sur couleur claire, 2,13:1 | Texte selon la luminance | P2 | Faible |
| UX-10 | Espace de travail | Aucun onglet | Logo seul, sans texte | Titre et consigne sous le logo | P2 | Faible |
| UX-11 | Espace de travail | Plein écran | Échap ne fait pas sortir | Gestionnaire Échap et bouton texte | P2 | Faible |
| UX-12 | Espace de travail | Barre d'activités | Icônes du monde ambiguës, nom « Magie » ≠ « Magie et pouvoirs » | Groupe « Monde » et `aria-label` complet | P2 | Faible |
| UX-13 | Plusieurs | Lecture de l'histoire | 5 libellés différents (Lecture de l'histoire, du scénario, complète, de la trame, Lire l'histoire) | Un vocabulaire : « Lire l'histoire » et « Lire la trame » | P2 | Faible |
| UX-14 | Accueil | « Commencer » | Ouvre l'espace non chiffré sans prévenir | « Essayer sans compte » et phrase d'avertissement | P2 | Faible |
| UX-15 | Découpage, Manga | Compteurs | Nombres et icônes sans légende | En-têtes, textes et `title` | P2 | Faible |
| UX-16 | Découpage | Arbre latéral | ~~Ligne sélectionnée décalée horizontalement~~ Faux positif : décalage causé par le script de test | — | Retiré | — |
| UX-17 | Recherche | Extraits | Valeur de couleur « #3d4a5… » affichée | Exclure couleurs et identifiants de l'index | P2 | Faible |
| UX-18 | Tableau de bord | Tuiles filtres | Ressemblent à des statistiques | Sélecteur segmenté avec compteurs | P2 | Faible |
| UX-19 | Personnages | « Modifier la relation » | Deux pictogrammes d'échange ambigus, noms tronqués | Interrupteur « Réciproque » et bouton « Inverser » | P2 | Faible |
| UX-20 | Manga › Chemin de fer | Compteurs et ↻ | Icônes seules | Libellés texte et légende | P2 | Faible |
| UX-21 | Découpage › Plan | Arborescence | Doublon panneau et vue | [H] replier le panneau en vue Plan | P2 | Moyenne |
| UX-22 | Tous modules | « Voir le tutoriel » | Présent ou absent selon le panneau (Détails, Série › Scénario) | Même entrée partout ou nulle part | P2 | Faible |
| UX-23 | Paramètres projet | 15 sections | Liste longue sans regroupement | Intertitres « Projet / Modules / Export et sécurité » | P3 | Faible |
| UX-24 | Espace de travail | Onglets | Zone cliquable de 20 px sur 36 | `h-full` sur le bouton | P3 | Faible |
| UX-25 | Barre d'état | Zoom et état | Boutons de 20 px ; état affiché hors projet | 24 px, masqué hors espace de travail | P3 | Faible |
| UX-26 | Partout | « ⓘ » | 20 px, 162 usages | Zone de 24 px et tri des usages | P3 | Moyenne |
| UX-27 | Découpage › Plan, Trame | Boutons d'ajout | Plusieurs boutons principaux côte à côte | Un seul principal par barre | P3 | Faible |
| UX-28 | Personnages | Nom complet | Second champ sans libellé visible | « Prénom » et « Nom » | P3 | Faible |
| UX-29 | Personnages | Cartes | Progression non libellée | « Fiche remplie · 29 % » | P3 | Faible |
| UX-30 | Tableau de bord | Cartes projet | Icône identique, badge « Privé » redondant | Icône du type, badge si différent | P3 | Faible |
| UX-31 | Manuscrit | Justification | Blancs sans césure | `hyphens: auto` et `lang` | P3 | Faible |
| UX-32 | Notes | « Enregistrer » | Visible avec l'enregistrement auto | Afficher seulement si utile | P3 | Faible |
| UX-33 | Paramètres › Compte | Rôle | Information sans objet | Retirer | P3 | Faible |
| UX-34 | Setup | Titre | Pas de `h1` | `<h1>` | P3 | Faible |

\* UX-04 : d'abord classé P1 sur une erreur de comptage (voir « Rectifications »), ramené à P2.

**Fréquence et portée (résumé)** :
- UX-01, UX-04, UX-12, UX-24, UX-25, UX-26 touchent **toutes les sessions** ou tous les écrans d'un projet ;
- UX-03, UX-06, UX-16 touchent l'**usage quotidien** d'un roman ;
- UX-02 touche chaque ouverture du graphe ;
- les autres touchent un seul écran.

---

## PARTIE 5 — Analyse du design system

| Domaine | Constat | Normalisation proposée |
|---|---|---|
| **Couleurs** | Tokens documentés (règle 60-30-10). Contrastes mesurés : texte secondaire #5d6590 = 5,4:1 sur le fond, 4,93:1 sur `muted` ; blanc sur `primary` = 4,84:1 ; bordure de champ = 3,02:1 (WCAG 1.4.11 respecté) ; sombre : texte secondaire 7,7:1. **Hors tokens** : couleurs de relation (#ea580c, #16a34a), couleurs de trame et de saison saisies par l'utilisateur, `.docx-preview` (#2563eb, #525252 codés en dur). | Une fonction `readableOn(bg)` unique pour tout texte posé sur une couleur libre ; teintes « 700 » quand une couleur de catégorie sert de texte. |
| **Typographie** | Geist ; titres 24/18/16 ; texte 14 ; secondaire 12. Exceptions sous 12 px dans `PlotBoard.tsx` (styles en ligne), `text-[0.6rem]` ×5, `text-[0.55rem]` ×1, SVG de `PageLayoutPreview` (7 et 4,2 px, aperçu miniature acceptable). | Interdire `text-[0.5x/0.6rem]` hors miniatures (règle ESLint `no-restricted-syntax` sur ces classes). |
| **Espacements** | Échelle Tailwind respectée. Cartes de paramètres alignées (`settings/styles.ts`). | — |
| **Rayons** | Tous dérivés de `--radius` (réglable) ; `.rounded` redéfini. Cohérent. | — |
| **Ombres** | Peu nombreuses (cartes `shadow-sm`, menus, fenêtres). Cohérent. | — |
| **Icônes** | Lucide partout, 16 px par défaut. Ambiguïté seulement pour les modules du monde (UX-12) et les compteurs à icône seule (UX-15, UX-20). | Toute icône portant une **donnée** a un libellé texte ; les icônes seules sont réservées aux actions universelles (fermer, annuler, rétablir, ⋯). |
| **Boutons** | `button.tsx` : 6 variantes et 8 tailles. Hauteur par défaut 32 px, `icon-xs` 24 px. **Exceptions** : InfoTip 20 px, StatusZoom 20 px, onglets 20 px. **Plusieurs boutons principaux** par barre (UX-27). | Minimum 24 × 24 partout. Règle « un seul `default` par barre d'outils ». |
| **Champs** | `field.ts` : trois hauteurs, un anneau de focus unique, état `aria-invalid`. Très bon. `select` natif stylé avec `appearance: base-select`. | — |
| **Cartes** | `Card` de base (`ring-1`), surchargée en `border` dans les paramètres. Deux styles de contour coexistent : `ring` et `border`. | Choisir un seul contour (`border`) et le mettre dans `Card` ; supprimer `ring-0 border` des surcharges. |
| **Sélecteurs segmentés** | `segmented.ts` partagé (Graphe/Matrice/Liste…). Les filtres du tableau de bord ne l'utilisent pas (UX-18). | Utiliser `SEGMENTED_*`. |
| **Interrupteurs** | `Switch` unique, `role="switch"`. Le panneau « Relation » utilise un pictogramme à la place (UX-19). | Utiliser `Switch`. |
| **Aide contextuelle** | « ⓘ » (162), « ? » de panneau, tutoriels modaux, guide. Quatre mécanismes. | Hiérarchie : description sous le titre, puis « ⓘ » pour une notion, puis « ? » du panneau qui ouvre le tutoriel. Plus de modale automatique (UX-04). |
| **États vides** | Règle « icône + texte, sans bouton » appliquée presque partout ; exception : aucun onglet (UX-10). | Composant unique `EmptyState({icon, title, hint})`. |

---

## PARTIE 6 — Parcours utilisateur

**1. Premier lancement, jusqu'au premier texte écrit (Roman)**
Accueil › « Se connecter » › création du compte › guide (17 étapes) › tableau de bord › « Nouveau projet » › tutoriel du type (8) › Découpage › tutoriel (5) › « + Scène » › fiche de la scène.
- Interruptions : 3 fenêtres d'aide, soit **30 étapes** avant d'écrire (niveau « Je débute »).
- Friction : la zone d'écriture est étroite (UX-03).
- Simplification : guide de 5 étapes, bannières non bloquantes, éditeur pleine largeur. On passe de 30 étapes à 5, plus des bannières qu'on consulte si on le souhaite.

**2. Reprendre un projet existant**
Tableau de bord › (dépliage de la liste si aucun récent, UX-01) › carte › espace de travail (rouvre l'accueil du projet).
- Bonne pratique déjà en place : « Revenir au projet » dans la barre de titre.

**3. Construire la trame**
Trame › Plateau › « + Événement » › inspecteur.
- Friction : textes trop petits (UX-06) et descriptions tronquées. Le double-clic ouvre en même temps l'édition du titre dans la carte et l'inspecteur : deux points d'édition simultanés.
- Ambiguïté : dans le panneau, les trames sont des boutons-filtres qui ressemblent à des éléments de liste.

**4. Relier des personnages**
Personnages › Relations › (vue vide, UX-02) › « Nouvelle relation » ou glisser le « + ».
- Point de friction majeur : on ne voit pas le graphe ; l'astuce « Glissez le + » n'a rien à quoi se rapporter.

**5. Mettre un projet à la corbeille puis le récupérer**
Carte › ⋯ › « Mettre à la corbeille » › confirmation › notification « Annuler » (8 s, pause au survol) › tuile Corbeille › restaurer.
- Parcours sûr. Optionnel : la confirmation pourrait disparaître puisque l'action est réversible (corbeille et « Annuler ») ; c'est une [H] à tester (Forgiveness contre friction).

**6. Écrire un roman et l'exporter**
Manuscrit › lecture › Exporter. Clair. La table des matières, le panneau et le texte créent trois colonnes ; acceptable à 1280 px. Le mode plein écran règle ce point, mais on n'en sort pas avec Échap (UX-11).

---

## PARTIE 7 — Plan de correction

Les corrections sont regroupées **par composant partagé**, pour ne toucher chaque fichier qu'une fois.

**Phase 1 — Corrections critiques (P0)** : aucune.

**Phase 2 — Améliorations majeures (P1)**
1. UX-01 : `Dashboard.tsx` (liste dépliée et état mémorisé). *À faire avec UX-18 et UX-30 (même écran).*
2. UX-02 : `RelationGraph.tsx` (cadrage initial et placement des isolés).
3. UX-03 : `StructureNodeView.tsx` et `StructureNodeSections.tsx` (bandeau et éditeur pleine largeur). *À faire avec UX-16 (arbre du même module).*
4. UX-04 : `tutorials.ts` et `TutorialDialog.tsx` (bannière et `skipWhen`). *Faire **avant** UX-05 et UX-22 : le guide et les entrées « Voir le tutoriel » dépendent du nouveau mécanisme.*

**Phase 3 — Optimisations ergonomiques (P2)**
- Lot « couleur lisible » (une seule fonction `readableOn`) : UX-07, UX-08, UX-09.
- Lot « aide » (après UX-04) : UX-05, UX-22, puis le tri des « ⓘ » (UX-26).
- Lot « cadre de l'espace de travail » (`Workspace.tsx`, `WorkspaceTabs.tsx`, `ActivityBar.tsx`) : UX-10, UX-11, UX-12, puis UX-24.
- Lot « libellés et compteurs » (i18n et vues) : UX-13, UX-15, UX-20.
- Lot « personnages » : UX-19, puis UX-28 et UX-29.
- Isolés : UX-14 (Welcome), UX-17 (index de recherche), UX-06 (PlotBoard), UX-21 ([H] à tester avant de coder).

**Phase 4 — Finitions visuelles (P3)**
UX-23, UX-25, UX-27, UX-30, UX-31, UX-32, UX-33, UX-34, puis la normalisation `Card` (contour unique) et la règle ESLint contre les tailles inférieures à 12 px.

**Dépendances clés** : UX-04 doit précéder UX-05, UX-22 et UX-26. `readableOn` doit précéder UX-07, UX-08 et UX-09. Les captures de référence (`tests/visual.spec.ts`) devront être régénérées après les phases 2 et 3 : tableau de bord, plateau des trames, liste des personnages.

---

## PARTIE 8 — Recommandations supplémentaires

| Recommandation | Nature |
|---|---|
| Faire un test avec 3 à 5 auteurs sur le parcours 1 (premier texte), avant et après UX-04 et UX-03. | Hypothèse nécessitant un test utilisateur |
| Replier automatiquement le panneau latéral dans les vues « plan », « plateau » et « graphe », qui ont leur propre navigation (UX-21). | Hypothèse nécessitant un test utilisateur |
| Supprimer la confirmation de mise à la corbeille, puisque l'action est réversible. | Hypothèse nécessitant un test utilisateur |
| Unifier l'annulation : « Édition › Annuler » ne vaut que dans un champ (« placez d'abord le curseur dans un champ »), le plateau a ses propres boutons, et une suppression ne s'annule que par la notification. Un historique d'annulation par onglet rendrait Ctrl+Z prévisible. | Non-conformité à une recommandation (Consistency, User Control) ; refonte, à cadrer |
| Ajouter une vérification automatique d'accessibilité (axe-core) aux tests e2e existants. Les contrôles de cet audit l'ont fait ponctuellement. | Amélioration facultative |
| Composant `EmptyState` partagé pour tous les cadres vides. | Amélioration facultative |
| Le projet d'exemple Roman active les modules Magie, Peuples et Factions pour une histoire réaliste : 13 icônes au lieu de 8. Désactiver ceux qui sont vides dans l'exemple. | Amélioration facultative |
| Vérifier visuellement le focus clavier sur le **nom des cartes projet** : l'anneau est dessiné par un pseudo-élément `::after` que mes contrôles automatiques ne mesurent pas. Je n'ai pas pu confirmer qu'il est visible. | Point non vérifié |

---

*Captures et mesures brutes (temporaires) : `C:\Users\nelly\AppData\Local\Temp\claude\s\063403976646\scratchpad\audit\out\` (`shots\` et `report.jsonl`).*

## Rectifications après vérification

Ces points ont été revus en corrigeant, sur l'application réelle.

- **UX-04, surestimé.** Seuls le tutoriel du type de projet et ceux des 5 modules du monde s'ouvrent d'eux-mêmes (`Workspace.tsx`). Les autres captures « aide » venaient de mon script, qui cliquait « Voir le tutoriel ». Le vrai défaut était l'étape « Activez le module », montrée alors que le module est déjà actif. Il passe en P2.
- **UX-02, cause précisée.** Le zoom bridé à 0,45 n'était qu'une partie du problème. Dans la disposition « Réseau », un personnage sans relation n'est que repoussé par les autres, et la gravité ne le retient qu'à une vingtaine d'écarts du groupe. Recadrer rendait alors tout le dessin minuscule. Ces personnages sont maintenant placés sur un anneau autour du groupe (`forceLayout`, `lib/relations.ts`).
- **UX-16, faux positif.** Le décalage venait de Playwright : pour cliquer sur un texte tronqué, il fait défiler la case pour le montrer. Un vrai clic de souris et les flèches du clavier ne décalent rien.
- **Contraste de « sans événement » (1,26:1), faux positif.** Ce texte est réservé aux lecteurs d'écran (`sr-only`), il n'est pas affiché.
- **Focus des cartes projet, non vérifié.** Il est dessiné par `::after`, que la mesure automatique ne voit pas. Il est retiré des constats.
