# GANIS — Liste complète des fonctionnalités

> **GANIS** est « l'atelier des auteurs et des scénaristes » : une application de bureau (Tauri + React) qui réunit en un seul endroit tout ce qu'il faut pour construire une histoire — personnages, lieux, univers, découpage, trame, notes et documents, tous liés entre eux — jusqu'à une version lisible et exportable.
>
> Elle fonctionne **entièrement hors ligne** : les projets restent sur l'ordinateur, les projets privés sont chiffrés.

---

## Sommaire

1. [Comptes, espaces et sécurité](#1-comptes-espaces-et-sécurité)
2. [Tableau de bord des projets](#2-tableau-de-bord-des-projets)
3. [Types de projets](#3-types-de-projets)
4. [L'espace de travail](#4-lespace-de-travail)
5. [Module Détails](#5-module-détails)
6. [Module Personnages](#6-module-personnages)
7. [Module Lieux](#7-module-lieux)
8. [Modules du monde (facultatifs)](#8-modules-du-monde-facultatifs)
9. [Module Découpage](#9-module-découpage)
10. [Module Roman (Manuscrit)](#10-module-roman-manuscrit)
11. [Module Scénario — Manga / BD](#11-module-scénario--manga--bd)
12. [Module Scénario — Film](#12-module-scénario--film)
13. [Module Scénario — Série](#13-module-scénario--série)
14. [Module Trame](#14-module-trame)
15. [Module Notes](#15-module-notes)
16. [Documents et fichiers](#16-documents-et-fichiers)
17. [Lecture complète (▶)](#17-lecture-complète-)
18. [Recherche et palette](#18-recherche-et-palette)
19. [Enregistrement, versions, historique, corbeille](#19-enregistrement-versions-historique-corbeille)
20. [Import / export de projets (.ganix)](#20-import--export-de-projets-ganix)
21. [Paramètres du projet](#21-paramètres-du-projet)
22. [Paramètres généraux](#22-paramètres-généraux)
23. [Packages, thèmes et mode développeur](#23-packages-thèmes-et-mode-développeur)
24. [Rythme de travail](#24-rythme-de-travail)
25. [Aide, tutoriels et support](#25-aide-tutoriels-et-support)
26. [Raccourcis clavier](#26-raccourcis-clavier)
27. [Divers et outils techniques](#27-divers-et-outils-techniques)
28. [Points forts de GANIS face aux autres logiciels](#28-points-forts-de-ganis-face-aux-autres-logiciels)

---

## 1. Comptes, espaces et sécurité

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Espace public (« Commencer »)** | Utiliser GANIS sans compte. Les projets n'y sont **pas chiffrés** et sont visibles/modifiables par toute personne utilisant GANIS sur cet ordinateur. Une fenêtre explique ce fonctionnement ; le badge « Espace public » la rouvre. |
| **Compte et espace privé** | Une fois connecté, les projets créés sont **privés et chiffrés** avec le mot de passe, et visibles seulement depuis ce compte. Les deux espaces ne se mélangent jamais. |
| **Inscription / connexion** | Créer un compte local et s'y connecter (avec limitation des tentatives de connexion contre les essais répétés). |
| **Clé de récupération** | Clé de 6 groupes de 6 caractères donnée à la création du compte : permet de redéfinir le mot de passe oublié sans perdre ses projets. |
| **Récupération par e-mail** | Facultatif : un code envoyé par e-mail (via Supabase) permet de choisir un nouveau mot de passe. Le serveur ne garde qu'un secret inutile sans l'ordinateur. Activable / désactivable / changement d'adresse. |
| **Clé de secours de l'ordinateur** | Les données de GANIS sont liées à l'ordinateur et au compte Windows. Cette clé, à enregistrer hors de l'ordinateur, permet de rouvrir les données après une réinstallation de Windows ou un changement d'ordinateur. |
| **Verrouillage automatique** | Après un délai d'inactivité choisi, GANIS efface la clé du compte de la mémoire et redemande le mot de passe ; les onglets et saisies restent en place. |
| **Changer de mot de passe / d'e-mail, supprimer le compte** | Gestion classique du compte dans Paramètres › Compte. |
| **Profil d'auteur** | Nom d'auteur, nom complet, site web, biographie (facultatif, chiffré, local). |
| **Visibilité d'un projet** | Passer un projet de public à privé (connexion + saisie du nom du projet) ou de privé à public (confirmation : il n'est plus chiffré). |

## 2. Tableau de bord des projets

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Nouveau projet (Ctrl+N)** | Créer un projet en choisissant son type ; il s'ouvre aussitôt. |
| **Projets récents** | Les derniers projets ouverts apparaissent en tête. |
| **Favoris (étoile)** | Retrouver rapidement ses projets importants. |
| **Archives** | Ranger un projet terminé ou en pause hors de la liste principale, sans le supprimer. |
| **Recherche de projets** | Filtrer les projets par nom ou description. |
| **Corbeille des projets** | Un projet supprimé y reste 30 jours, restaurable ; « Annuler » immédiat possible. Suppression définitive d'un projet public : il faut retaper son nom. |
| **Dupliquer un projet** | Essayer une variante sans toucher à l'original. |
| **Exporter / importer** | Icône de téléchargement sur la carte du projet (voir [§20](#20-import--export-de-projets-ganix)). |
| **Statut du projet** | En préparation, en cours, en pause, terminé — pour suivre l'avancement. |

## 3. Types de projets

Le type décide du découpage proposé et des outils d'écriture affichés dans la barre de gauche.

| Type | Découpage par défaut | Outils spécifiques |
|---|---|---|
| **Roman** | Parties › chapitres › scènes | Module **Manuscrit** ([§10](#10-module-roman-manuscrit)) |
| **Manga / BD** | Tomes › chapitres › pages › cases | Module **Scénario manga** ([§11](#11-module-scénario--manga--bd)) |
| **Webtoon** | Saisons › épisodes › séquences › cases | Module **Scénario manga** ([§11](#11-module-scénario--manga--bd)), chemin de fer en défilement vertical (sans vis-à-vis, tourné de page ni sens de lecture) |
| **Film** | Actes › séquences › scènes | Module **Scénario film** ([§12](#12-module-scénario--film)) |
| **Série** | Saisons › épisodes › scènes | Module **Scénario série** ([§13](#13-module-scénario--série)) |
| **Jeu vidéo** | Actes › quêtes › missions | Modules communs |
| **Jeu de rôle** | Scénarios › sessions › rencontres | Modules communs |
| **Personnalisé** | Générique : parties › sections › éléments, entièrement renommables | Modules communs |

Des **projets de démonstration** (roman, manga, film, série) peuvent être générés pour découvrir l'application.

## 4. L'espace de travail

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Barre des modules (gauche)** | Accès à Détails, Personnages, Lieux, modules du monde, Découpage, Trame, module du type de projet, Notes, Recherche et Paramètres du projet. Recliquer replie le panneau ; « Réduire » ne garde que les icônes. |
| **Panneau du milieu** | Liste les fonctions et les éléments du module (en arbre pour les éléments emboîtés). Redimensionnable ; se ferme en le glissant à gauche. |
| **Menu clic droit du panneau** | Ouvrir, Renommer, Ajouter dedans, Dupliquer, Supprimer (désactivable). |
| **Onglets** | Chaque fiche/vue s'ouvre dans un onglet ; glisser-déposer pour réordonner ; clic droit : épingler, fermer les autres / à gauche / à droite. |
| **Onglets épinglés** | Restaurés à la prochaine ouverture du projet. |
| **Onglets d'aperçu** | Comme VS Code : un simple clic ouvre un onglet provisoire (titre en italique) remplacé par le suivant ; double-clic, modification ou épinglage le gardent (réglable). |
| **Aperçu des fiches** | Bouton livre/crayon : passer une fiche en lecture seule résumée, puis revenir au formulaire (fiche par fiche ou pour toutes). |
| **Barre d'état** | Indique en permanence l'état d'enregistrement (enregistrement, enregistré, échec), les mots écrits dans la journée, etc. |
| **Notifications** | Messages d'enregistrement et d'erreur affichés en bas de l'écran sans faire bouger la page. |
| **Barre de menus** | Fichier, Édition, Projet, Aide… accessible au clavier (Alt ou F10). |
| **Thème clair/sombre en un clic** | Bouton dans la barre du haut. |
| **Création rapide** | Fenêtre « Que voulez-vous créer ? » : personnage, lieu, élément du découpage, note, post-it, objet, animal/plante, faction, peuple, magie — à la souris ou en tapant le chiffre correspondant. |
| **Menu Fichier** | Nouveau…, Enregistrer, Tout enregistrer, Fermer l'onglet, Exporter / Importer un .ganix, Tableau de bord, Paramètres généraux, Quitter. |
| **Menu Édition** | Annuler, Rétablir, Couper, Copier, Coller, Tout sélectionner, Rechercher, Corbeille, Historique. |
| **Menu Affichage** | Afficher/masquer le panneau latéral, barre des modules (icônes et noms / icônes seules), onglet suivant/précédent, thème clair/sombre, taille des images du panneau. |
| **Menu Projet** | Accueil, Synopsis, Paramètres du projet, Corbeille, Export .ganix, Historique, Lire l'histoire. |
| **Récupération après plantage** | Si un écran rencontre une erreur, un panneau propose « Réessayer » ou « Enregistrer et recharger GANIS » (les modifications en attente sont enregistrées d'abord), avec le détail technique à copier. |
| **Quitter sans perdre** | Avant de fermer un onglet modifié, de quitter ou de fermer GANIS : enregistrer, ne pas enregistrer ou annuler. |

## 5. Module Détails

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Accueil du projet** | Logo, description, type, statut et aperçu du synopsis : la carte d'identité du projet. |
| **Synopsis du projet** | Rédiger le résumé de l'histoire avec ses genres (fantasy, aventure, SF…), sous-genres et son ton (sombre, épique, humoristique…) sous forme d'étiquettes. Versionné. |
| **Galerie** | Logo du projet + images de l'univers (affiches, cartes, ambiances, croquis) rangées en dossiers façon iPhone (30 images max par dossier), glisser-déposer, aperçu et téléchargement de chaque image. Formats : PNG, JPEG, WebP, GIF. |
| **Glossaire** | Termes propres à l'histoire (mots inventés, concepts, titres…) par ordre alphabétique, avec définition, catégorie et liens vers les fiches (personnage, lieu, objet, faune et flore, faction, peuple, magie). |
| **Planches d'inspiration** | Tableaux libres (moodboards) mêlant images de la galerie, palettes de couleurs, citations, notes et titres, disposés librement et reliables entre eux. |
| **Historique** | Tout ce qui a été créé, modifié, supprimé ou restauré dans le projet, jour par jour, sur 90 jours ; un clic sur un nom ouvre l'élément. |
| **Corbeille** | Éléments supprimés depuis moins de 30 jours, à restaurer. |

## 6. Module Personnages

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Créer un personnage** | Fiche d'identité, apparence et personnalité, en **trois niveaux de détail** (essentiel, intermédiaire, avancé) choisis pour tout le projet. |
| **Portrait et galerie** | Image principale + galerie de références par glisser-déposer. |
| **Palette de couleurs** | Couleurs propres au personnage, qui encadrent son portrait. |
| **Cadre photo** | Cadre autour des photos de profil (couleur et épaisseur réglables). |
| **Carte « Pouvoirs »** | Activable dans les paramètres du projet pour les histoires avec pouvoirs, dons ou magie. |
| **Liens avec l'univers** | Section regroupant relations, lieux, faune et flore, objets, factions, peuples et magie liés au personnage, avec un seul bouton « Ajouter un lien ». |
| **Sections « Trame » et « Récit »** | Événements de la trame et éléments du découpage où le personnage apparaît (masquées par défaut, affichables dans les paramètres). |
| **Liste des personnages** | Vue grille ou tableau, recherche, filtres par rôle et statut, tri. |
| **Relations entre personnages** | Trois affichages : **Graphe**, **Matrice**, **Liste**. Le graphe propose plusieurs dispositions (réseau, cercle, par rôle, centré sur un personnage, arbre généalogique) ; personnages déplaçables librement. |
| **Moment de l'histoire** | Voir l'état des relations à une période donnée du récit. |
| **Arbre généalogique** | Famille d'un personnage génération par génération, d'après les relations « Famille » ; les membres intermédiaires non créés apparaissent en fantômes « Non mentionné ». |
| **Lien personnage ↔ lieu** | Où il vit, travaille, a grandi, avec la période du récit concernée. |
| **Arcs de personnage** | Type d'arc, croyance de départ, vérité finale, désir et besoin. Étapes reliées à un chapitre/scène avec un état intérieur de −5 à +5, choix et conséquence ; **courbe** d'évolution tracée automatiquement et comparaison avec les arcs des autres personnages. |

**Détail des champs de la fiche personnage (selon le niveau)**

- *Identité* : nom complet, prénom, nom, surnom, âge, date de naissance, genre, métier, origine, première apparition, description, objectif principal, trait distinctif, notes.
- *Apparence* : taille, corpulence, silhouette, teint, visage, yeux, cheveux, signes particuliers, voix, posture et démarche, style vestimentaire, tenue principale, accessoires, palette de couleurs.
- *Psychologie* : traits, forces, défauts, motivations, désir profond, peurs, faiblesses, valeurs, croyances, événement fondateur, secret, conflit intérieur, réaction face à l'adversité, arc prévu.
- *Pouvoirs* (si activé) : pouvoirs et leurs limites.
- **Rôles** : principal, secondaire, antagoniste, mentor, allié, figurant (liste modifiable).
- **Statuts** : vivant, décédé, disparu, transformé, identité changée, inconnu (liste modifiable).

**Relations** : 12 types (famille, amour, amitié, alliance, travail, mentor/élève, politique, rivalité, inimitié, trahison, secret partagé, autre), un sentiment (positif, neutre, négatif) et une intensité (de faible à très forte). Pour la famille, le lien précis (parent, enfant, couple, frères et sœurs, grands-parents, oncles/tantes, neveux/nièces, cousins) sert à dessiner l'arbre. Les couleurs des types de relations sont personnalisables dans un thème.

**Types d'arcs** : positif, chute puis rédemption, plat (il change les autres), circulaire, négatif, corruption, désillusion, tragique.

## 7. Module Lieux

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Créer un lieu** | Fiche dont les champs dépendent du type (ville, royaume, forêt, palais…). |
| **Lieux emboîtés** | Du continent à la pièce : « Ajouter un lieu dans… » range un lieu dans un autre ; affichage en arbre. |
| **Types et statuts personnalisés** | Créer ses propres types de lieux et statuts dans les paramètres du projet. |
| **Bannière, galerie, palette** | Image du lieu encadrée de ses couleurs, galerie d'images. |
| **Personnages liés** | Liste des personnages rattachés au lieu. |
| **Liste des lieux** | Tous les lieux de l'univers, rangés les uns dans les autres. |
| **Niveaux de détail** | Basique, intermédiaire, avancé, comme pour les personnages. |
| **Champs spécifiques** | Selon le type : état des lieux, type de port, niveau de sécurité, activité volcanique, type d'eau, retour possible (pour les mondes parallèles)… |

**Catégories et types de lieux intégrés** (plus vos types personnalisés) :

- *Agglomérations* : ville, village, hameau, bourg, métropole, cité, capitale, port, colonie, quartier, marché.
- *Territoires politiques* : royaume, empire, pays, principauté, duché, république, province, État, territoire autonome.
- *Régions géographiques* : région, continent, île, archipel, vallée, péninsule, plaine, massif montagneux.
- *Lieux construits* : château, forteresse, palais, temple, école, bibliothèque, prison, ruines.
- *Espaces naturels* : forêt, désert, montagne, lac, rivière, océan, grotte, volcan, marais.
- *Lieux particuliers ou fictifs* : donjon, dimension parallèle, monde céleste, royaume des morts, station spatiale, lieu sacré, zone interdite.

**Liens personnage ↔ lieu** : naissance, habite, a grandi, règne, propriétaire, travaille, fréquente, garde/protège, captivité, se cache, exil, décès, autre — avec une période du récit (depuis / jusqu'à).

## 8. Modules du monde (facultatifs)

Masqués par défaut ; à activer dans **Paramètres du projet**. Les désactiver ne supprime rien. Pour chacun : choix des catégories utiles, types personnalisés, champs adaptés au type, fiches emboîtables et « Liens avec l'univers » (avec période du récit si besoin).

| Module | À quoi ça sert |
|---|---|
| **Objets** | Armes, véhicules, vêtements, téléphones, objets magiques… Un objet peut être rangé dans un autre (clé dans un coffre). Liens : qui le possède, l'utilise, le recherche, où il se trouve (et quand il change de main). |
| **Faune et flore** | Espèces entières ou individus précis rangés sous leur espèce. Un animal peut **aussi devenir un personnage** (« Créer sa fiche de personnage »), les deux fiches restant liées. Liens : habitat, alimentation, propriétaire, usages. |
| **Factions** | Guildes, ordres, clans, armées, cultes, sociétés secrètes… avec branches (section, cellule, famille). Liens : chefs, fondateurs, membres, soutiens, alliés, ennemis, siège, territoires, ce qu'elle contrôle. |
| **Peuples, cultures et religions** | Peuples et races, cultures et traditions (dont langues), religions et croyances (panthéons, divinités, mythologies, prophéties). Liens : membres, pratiquants, locuteurs, fidèles, territoires, pouvoirs maîtrisés. |
| **Magie et pouvoirs** | Trois niveaux : système (magie, énergie, super-pouvoirs, divin, psychisme, alchimie) › écoles/branches › sorts/techniques. Champs : source, règles, coût, limites, effets, puissance, portée, risques. Liens : qui la maîtrise, l'enseigne, l'interdit. |
| **« Lier un élément »** | Relier objets, espèces, factions, personnages et lieux par des verbes : « possède », « vit à », « dirige », « fait partie de », « pratique », « maîtrise »… |
| **Vue liste / arbre / grille** | Chaque module a sa liste avec recherche, filtre par catégorie, arborescence dépliable ou grille. |
| **Suppression avec enfants** | En supprimant une fiche qui en contient d'autres, choisir de remonter les enfants d'un niveau ou à la racine. |

**Catégories, types et statuts intégrés**

| Module | Catégories | Exemples de types | Statuts |
|---|---|---|---|
| **Objets** | Armes ; armures et protections ; vêtements et accessoires ; véhicules ; technologie ; magie et artefacts ; documents et écrits ; outils du quotidien ; trésors ; nourriture et substances | Épée, arc, pistolet, armure, cape, bijou, voiture, navire, vaisseau spatial, téléphone, robot, baguette, grimoire, potion, relique, lettre, carte, journal intime, clé, coffre, couronne, poison… (≈70 types) | Intact, usé, abîmé, cassé, perdu, volé, caché, détruit, inconnu |
| **Faune et flore** | Faune ; flore | Mammifère, oiseau, reptile, poisson, insecte, créature fantastique, dragon, arbre, fleur, champignon, plante magique… | Commun, rare, menacé, éteint, légendaire, vivant, mort, disparu, inconnu |
| **Factions** | Pouvoir politique ; forces armées ; religion ; économie ; crime ; sociétés secrètes ; familles et clans ; groupes et mouvements | Gouvernement, rébellion, armée, ordre de chevaliers, mercenaires, église, culte, guilde, banque, mafia, pirates, réseau d'espions, maison noble, dynastie, tribu, académie… | Active, en ascension, en déclin, clandestine, interdite, dissoute, anéantie, inconnu |
| **Peuples** | Peuples et races ; cultures et traditions ; religions et croyances | Ethnie, race fantastique, civilisation extraterrestre, êtres artificiels, peuple nomade, fête, langue, caste, religion, panthéon, divinité, mythologie, philosophie, prophétie | Vivant, en expansion, en déclin, menacé, persécuté, disparu, légendaire, inconnu |
| **Magie** | Systèmes ; écoles et branches ; sorts et techniques | Système de magie, énergie intérieure, super-pouvoirs, pouvoir divin, psychisme, alchimie, école, élément, lignée, sort, rituel, transformation, invocation, art interdit | En usage, rare, secret, interdit, oublié, perdu, légendaire, inconnu |

## 9. Module Découpage

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Plan du récit** | Arborescence de l'histoire (parties/chapitres/scènes, actes/séquences, tomes/pages…) ; « Monter » / « Descendre » et glisser-déposer pour réordonner. |
| **Niveaux personnalisables** | Nom, numérotation et couleur de chaque niveau. |
| **Numérotation automatique** | Numéros calculés seuls ; renumérotation à chaque déplacement (activable) ; possibilité de sortir un élément de la numérotation (prologue, interlude). |
| **Fiche d'un élément** | Résumé, texte, et « Liens avec l'univers » : personnages (point de vue, présents…), lieux, fiches du monde, chacun avec son rôle. |
| **Documents d'un élément** | Ranger les fichiers (voir [§16](#16-documents-et-fichiers)). |
| **Continuité** | Parcours de chaque personnage élément par élément (rôle, état, changements) et **tableau des présences** ; l'état se note dans la carte « Continuité » de chaque scène. |
| **Lecture complète** | Voir [§17](#17-lecture-complète-). |

## 10. Module Roman (Manuscrit)

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Écriture dans les scènes** | Carte « Texte » de chaque scène (ou document Word/texte rangé sur la scène). Carte « Écriture » : objectif de mots, état de rédaction, point de vue, narration (personne, temps). Correction orthographique (FR Grammalecte, EN SCOWL). |
| **Manuscrit** | Tout le livre d'un seul tenant dans l'ordre du plan, avec sommaire, nombre de mots et temps de lecture ; **export Word, PDF, texte, EPUB** (liseuse). La mise en page des exports se règle dans les paramètres du projet. |
| **Commentaires de relecture** | Clic droit sur une sélection › « Commenter la sélection » : le passage est surligné, la remarque se lit au survol et dans la liste sous le texte (modifier, « Voir », « Résolu »). Les commentaires restent dans le texte chiffré et n'apparaissent dans aucun export. Aussi dans les notes. |
| **Suivi de rédaction (Progression)** | Mots par chapitre, objectif du roman et mots restants, états de rédaction, point de vue ; signale les scènes dont la narration s'écarte du reste. |
| **« Aujourd'hui »** | Objectif de mots par jour, séance en cours (« Nouvelle séance »), jours d'affilée, 30 derniers jours ; mots du jour dans la barre d'état. |
| **Rechercher et remplacer** | Corriger un nom ou un mot dans toutes les scènes (casse, mot entier), occurrences cochables ; une version de chaque scène est gardée et « Annuler » défait tout. |
| **Importer un manuscrit** | Reprendre un fichier **.docx, .md ou .txt** découpé automatiquement en parties, chapitres et scènes (`* * *` coupe les scènes) ; aperçu avant import et annulation en un clic. |
| **Dossier éditorial** | Pitch en une phrase, résumé court et long pour présenter le roman à un éditeur/agent ; « Depuis le synopsis » ; export séparé et versions. |
| **Continuité** | Parcours d'un personnage scène par scène et tableau des présences par chapitre. |

**Valeurs proposées** — États de rédaction : à écrire, premier jet, en révision, relu, corrigé. Narration : 1re, 2e ou 3e personne ; présent, passé ou futur.

## 11. Module Scénario — Manga / BD

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Pages et cases** | La fiche d'un chapitre crée ses pages en une fois (« Ajouter des pages ») ; chaque page décrit ses cases (cadrage, bulles, onomatopées…). Cases trouvées par la recherche et versionnées. |
| **Dessins des pages** | Ranger le dessin sur la fiche de sa page : affiché à côté des cases ; « Lire les pages » enchaîne les images d'un chapitre. |
| **Chemin de fer** | Toutes les pages d'un tome en planches, dans le sens de lecture choisi ; gestion des vis-à-vis et alerte quand une révélation tombe sur une page paire (au tourné). |
| **Pages hors récit** | Couverture, page de titre, sommaire, crédits, bonus, postface… placées dans les planches et les folios (couvertures sans folio). |
| **Suivi de fabrication** | Étape de chaque page (storyboard, crayonné, encrage, trames, lettrage, validée), page par page ou par sélection ; affichage en couleur sur le chemin de fer. |
| **Exporter le scénario** | Scénario du tome pour le dessinateur (Word, PDF, texte) : personnages et lieux, pages hors récit, folios, cases et textes. **Script de lettrage** à part : seulement les textes, page par page et case par case, bulles numérotées. |
| **Exporter les planches** | Menu « … » du chemin de fer : PDF des planches dessinées (une page blanche marquée pour celles sans dessin), ou archive .zip des dessins d'origine, nommés dans l'ordre. Webtoon : **bande verticale par épisode** (800 px de large, en morceaux de 1 280 px). |
| **Lecture de l'histoire** | Chapitre par chapitre : résumé puis contenu des pages. |
| **Suivi du scénario** | Pages prévues/écrites, statuts, volume de texte. Webtoon : **longueur visée d'un épisode en cases** (signalée si l'épisode est trop court ou trop long, à un quart près) et part de **cases muettes**, qui donne le rythme du défilement. |
| **Continuité** | Où apparaît chaque personnage et dans quel état, case par case. |

**Détail d'une case** : action, décor utile, lieu, moment, personnages (et leur état), indications pour le dessinateur (expression, angle, ambiance), continuité avec ce qui précède, et textes (bulles, narration, onomatopées) attribués à un personnage. Alerte « case chargée » au-delà d'un seuil de mots.

- **Cadrages** : plan d'ensemble, large, en pied, américain, moyen, gros plan, très gros plan, insert, par-dessus l'épaule, plongée, contre-plongée, vue subjective.
- **Rythme d'une page** : action/confrontation, révélation/surprise, pause/émotion, transition, suspense/fin de chapitre.
- **Modèles de page** : dispositions de cases prédéfinies à choisir.
- **Statut d'écriture** : à préparer, en cours, à réviser, finalisé.
- **Pages hors récit** : couverture, page de titre, sommaire, mentions et crédits, présentation des personnages, préface, bonus, postface, annonce du tome suivant, page blanche, 4e de couverture, autre.

## 12. Module Scénario — Film

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Scénario au format standard** | Dans chaque scène : en-tête INT./EXT., lieu, moment ; actions, répliques, transitions, plans, notes. **Suggestions à la frappe** (transitions, plans, noms de personnages et lieux). |
| **Fiche de séquence** | Statut d'écriture et durée estimée (1 page = 1 minute). |
| **Suivi du film** | Fiche du film (logline, pitch, note d'intention, durée visée, scénariste), durée estimée vs visée, durée et part de chaque acte, statut des séquences, répliques et **temps de parole** par personnage (par acte, plus longue absence). |
| **Repères de structure** | Élément déclencheur, pivots, point médian, climax placés sur des scènes, avec alerte s'ils tombent trop tôt/tard. |
| **Exporter le dossier** | Logline, pitch, note d'intention + synopsis, personnages, séquencier et traitement calculés depuis le plan (Word, PDF, texte). |
| **Lecture du scénario** | Tout le film, scènes numérotées, page de titre ; **export Word, PDF, texte, Fountain**. PDF au format standard (Courier 12, 55 lignes/page, « (À SUIVRE) » / « (SUITE) »). |
| **Révisions** | Verrouillage des numéros de scène (scène ajoutée = 12A), révisions en couleur, changements marqués d'un astérisque. |
| **Filtre par comédien** | Ne garder que les scènes d'un personnage (auditions). |
| **Dépouillement** | Par scène : personnages et leur état, fiches liées, figurants, accessoires, costumes, effets… ; **plan de travail** regroupant les scènes par décor, INT/EXT, jour/nuit ; exports pour la régie. |
| **Tableau de liège** | Une carte par scène, colorée selon son acte ; glisser pour déplacer, même vers une autre séquence. |
| **Importer un scénario** | Fichier **Fountain** ou **Final Draft (.fdx)** : scènes, répliques ; personnages et lieux reliés aux fiches existantes ou créés. |
| **Continuité** | Présence, état et répliques de chaque personnage scène par scène ; tableau des présences par séquence. |

- **Types de lignes du scénario** : action, réplique, transition, plan, note.
- **Couleurs de révision** (ordre de l'industrie) : blanche, bleue, rose, jaune, verte, dorée, chamois, saumon.
- **Fiche de dépouillement** : figurants, accessoires, costumes, maquillage et coiffure, véhicules, effets spéciaux/visuels, son et musique, notes de régie.
- **Repères de structure** : élément déclencheur, premier pivot, point médian, deuxième pivot, climax — avec un verdict (trop tôt, bien placé, trop tard).
- **Temps de parole** : estimé à la page-minute à partir des répliques, avec la plus longue absence de chaque personnage.
- **Extraits pour comédien (« sides »)** : ne garder que les scènes d'un personnage, prêtes à imprimer.

## 13. Module Scénario — Série

Mêmes outils que le film, adaptés aux épisodes :

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Tableau de liège** | Une colonne par épisode pour réorganiser la saison. |
| **Dépouillement et plan de travail** | Sur tous les épisodes, pour tourner par blocs. |
| **Import Fountain / Final Draft** | Reprendre un épisode. |
| **Révisions et numéros verrouillés** | Numérotation épisode.scène (2.5, puis 2.5A). |
| **Suivi des épisodes** | Statuts, scènes écrites, durée estimée vs visée, échéance de chaque épisode (en rouge si dépassée), temps de parole par épisode. |
| **Arcs de la saison** | Sous chaque saison : une ligne par trame de la Trame, une colonne par épisode, une pastille quand la trame y avance ; les épisodes où un arc disparaît en cours de route sont signalés. Rien ne se crée ici : un clic ouvre l'événement dans la Trame. |
| **Exporter la bible** | Concept, personnages, saisons et leurs épisodes assemblés en un document. |
| **Lecture du scénario** | Épisode par épisode ; export Word, PDF, texte, Fountain. |
| **Continuité** | Tableau des présences par épisode. |

## 14. Module Trame

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Plateau des trames** | Intrigues parallèles en colonnes, le temps vers le bas. Double-clic pour poser un événement, glisser pour le déplacer (moment ou trame). Double-clic sur l'en-tête pour renommer une piste. |
| **Liens de cause à effet** | Tirer la poignée d'une carte vers une autre : **impact**, **influence** ou **croisement**. |
| **État des événements** | Idée, brouillon, écrit, relu. |
| **Liens au projet** | Point de vue, personnages présents, lieu, chapitre (« Raconté dans »), notes et fiches du monde. |
| **Courbe de tension** | Bouton « Tension » pour visualiser l'intensité du récit. |
| **Parcourir** | Suivre l'histoire événement par événement : ordre du plan, ordre de lecture, ou une seule trame, avec ce que chaque événement déclenche. |
| **Mystères** | Question attendue par le lecteur : indices plantés dans des événements, événement de révélation, statut (ouvert, résolu, abandonné). |
| **Modèles de structure** | Trois actes, voyage du héros… placent actes et grandes étapes sur le plateau ; modèles personnalisés possibles. |
| **Cohérence** | Compare les fiches, leurs liens, le découpage et la trame, et signale ce qui se contredit. Le temps est compris : un retour en arrière daté reste avant, même s'il est lu plus tard. Les familles de règles sont les suivantes. **Temps** : lien qui finit avant de commencer, fin datée avant le début, cause datée après son effet. **Personnages** : présent après sa mort ou avant sa naissance, âge incompatible avec la naissance, à deux endroits à la même heure, mort sans moment. **Famille** : généalogie en boucle, liens qui s'excluent, aîné né après le plus jeune. **Relations** : amitié et inimitié au même moment. **Lieux** : lieu détruit encore utilisé, événement ailleurs que sa scène. **Objets** : objet perdu ou détruit qui réapparaît, deux propriétaires à la fois (une contradiction si l'objet est unique), objet sans son détenteur ou loin de l'endroit où il se trouve. **Pouvoirs** : magie que personne de présent ne maîtrise, magie interdite par le groupe. **Trame** : indice planté après la révélation, personnage absent de sa scène, et les repères du plateau (trame isolée, événement sans titre, lien qui remonte le temps…). Chaque signalement ouvre les éléments en cause. On peut l'ignorer quand c'est voulu : il part dans la Corbeille du projet, d'où on le restaure. On peut aussi désactiver une règle pour le projet. Rien n'est corrigé tout seul, et l'analyse reste sur l'ordinateur. |
| **Règles de l'univers** | Dans l'écran Cohérence, on pose les lois du monde avec des listes, sans rien programmer : magie ou objet réservé aux membres d'un groupe, magie impossible dans un lieu (et dans les lieux qu'il contient) ou pendant une époque de la frise, coût d'une magie à noter dans l'état du personnage, lieu interdit à un personnage avant une scène. Chaque infraction est signalée, avec l'explication de la règle. |
| **Carte Cohérence des fiches** | Sur chaque fiche : les points à vérifier qui la concernent, et les repères datés qui servent au moteur. Pour un personnage : naissance et mort (un événement de la trame, une scène ou une année). Pour un lieu ou un objet détruit, perdu… : depuis quand. Pour un objet : « objet unique ». |
| **Événements depuis le découpage** | Crée un événement par élément d'un niveau du plan (ex. chaque chapitre), avec son résumé. |
| **Vue épurée** | Masque les barres pour se concentrer sur le plateau. |
| **Annulation (Ctrl+Z)** | Chaque geste sur le plateau est annulable. |
| **Lecture de l'histoire** | Événements dans l'ordre du lecteur (par défaut celui du découpage, ou ordre manuel) avec tout ce qui s'y rattache, documents compris. |
| **Frise chronologique** | Événements placés selon leur date dans l'histoire, une ligne par trame, **époques** du monde en fond. Précision jusqu'au mois, jour ou heure, nom des années personnalisable. Zoom (−/+, Ctrl+molette), déplacement, vue d'ensemble, « Début du récit », légende. Clic sur un événement : détail et **âge des personnages** ; ← → pour naviguer. |
| **Époques** | Créer les grandes périodes du monde (nom, années, couleur), affichées en bandeaux. |
| **Section « Trame » des fiches** | Les fiches de personnages, lieux, découpage et monde montrent leurs événements. |

**Modèles de structure intégrés** : trois actes, voyage du héros (résumé), Save the Cat (simplifié), cercle en huit points, cinq actes (Freytag), structure en sept points, Kishōtenketsu, courbe de Fichte, colonne vertébrale du récit, enquête/polar, romance — plus **vos modèles** (une étape par ligne, ou à partir des actes actuels), avec nombre de moments visés et option de remplacer les actes existants.

**Repères automatiques détectés** : événement sans titre, trame principale vide trop longtemps, trame reliée à aucune autre ou qui n'atteint jamais la trame principale, lien qui remonte le temps, mystère sans indice, mystère résolu sans réponse, aucun point pivot, événement daté avant un autre alors qu'il est raconté comme du passé.

**Lecture de l'histoire** : deux modes, par plan ou par trame.

## 15. Module Notes

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Éditeur riche** | Titres, polices, tailles, couleurs, surlignage, listes (dont cases à cocher), tableaux, liens, alignement, exposant/indice ; outils rares dans le menu « … ». |
| **Blocs spéciaux** | **Encadré post-it** (bloc coloré), **cases enchaînées** (étapes reliées par des flèches), **schéma** (boîtes déplaçables et reliables à la souris). |
| **Citer un élément du projet** | `$$` + lettres propose tout le projet ; `$c$` personnages, `$l$` lieux, `$s$` découpage, `$w$` univers, `$n$` notes, `$i$` images (aussi `$p$`, `$d$`, `$u$`). Un clic sur le lien ouvre la fiche. Fonctionne aussi dans le texte des scènes de roman. |
| **Dossiers et épinglage** | Ranger les notes par glisser-déposer ; épingler les plus importantes. |
| **Mur de post-it** | Idées en vrac, déplaçables par leur bandeau et redimensionnables par leur coin. |
| **Notes système** | (Activable) Dossier où la description et les notes de l'auteur de chaque personnage/lieu et le résumé de chaque élément du découpage se lisent et se modifient comme des notes, synchronisés avec les fiches. |
| **Versions** | Historique des états de chaque note. |
| **Couleurs des post-it** | Jaune, rose, vert, bleu, violet, orange. |
| **Correcteur orthographique** | Mots soulignés, suggestions au clic droit, « Ajouter au dictionnaire » ou « Ignorer ». |

## 16. Documents et fichiers

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Ajouter des fichiers** | Sur la fiche d'un élément du découpage : pages de manga, PDF, Word, images, sons… (bouton ou glisser-déposer). Stockés dans le projet, chiffrés si privé, inclus dans le .ganix. |
| **Ordonner** | Réordonner les documents (Alt+↑/↓), les déplacer. |
| **Visionneuse intégrée** | Lire un document dans GANIS, avec zoom et largeur de lecture ; « Lire les pages » enchaîne les images d'un chapitre. |
| **Modifier dans l'application** | Ouvrir dans Word, Acrobat, Clip Studio… : chaque enregistrement est repris automatiquement, l'ancien contenu reste dans les versions ; « Terminer » supprime la copie de travail non chiffrée. |
| **Versions de documents** | Retrouver les contenus précédents. |
| **Documents reçus** | Avertissement de sécurité à l'ouverture d'un document venu d'un projet importé (ouverture en mode protégé, macros bloquées). |

## 17. Lecture complète (▶)

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Bouton ▶ / F5** | « Lance » le projet : toute l'histoire compilée dans l'ordre du découpage, en plein écran. Second appui (ou ■) pour revenir à l'édition. |
| **Rendu selon le type** | Roman : manuscrit continu. Manga : chapitre par chapitre (résumé + pages). Film : scénario au format standard. Série, jeu, JdR, personnalisé : chaque élément avec résumé, texte, documents ou événements de la trame. |
| **Mise à jour en direct** | Déplacer une scène dans le plan la déplace dans la lecture. |
| **Sommaire** | Double-clic dans le sommaire pour ouvrir la fiche. |
| **Export** | Word, PDF ou texte. |

## 18. Recherche et palette

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Recherche globale (loupe / Ctrl+F)** | Fouille tout le projet : personnages, lieux, fiches du monde, découpage, documents, trame, notes (contenu compris), post-it. Insensible aux accents et majuscules ; plusieurs mots = tous requis. |
| **Palette de commandes (Ctrl+K)** | Aller à une page, un élément ou lancer une action en tapant son nom. |

## 19. Enregistrement, versions, historique, corbeille

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Enregistrement manuel (Ctrl+S) / Tout enregistrer** | Enregistrer l'onglet ou tout le projet. |
| **Enregistrement automatique** | Activable, avec délai réglable après la dernière modification. |
| **Indicateur ●** | Point sur un onglet non enregistré ; question avant de fermer (enregistrer, ne pas enregistrer, annuler). |
| **État fiable** | « Dernier enregistrement en échec » reste affiché jusqu'au prochain succès. |
| **Versions** | Version automatique au début de chaque séance de modification ; versions nommées (« Avant réécriture ») ; comparaison avec l'état actuel (supprimé en rouge, ajouté en vert) et restauration (l'état actuel est sauvegardé d'abord). |
| **Annuler une suppression** | Bouton « Annuler » quelques secondes ou Ctrl+Z hors d'un champ. |
| **Corbeille (30 jours)** | Restauration complète, y compris images, relations et sous-éléments disparus avec l'élément. |
| **Historique (90 jours)** | Journal de toutes les actions du projet. |

## 20. Import / export de projets (.ganix)

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Exporter (.ganix)** | Copie complète du projet (documents compris) pour sauvegarde ou transfert vers un autre ordinateur. ⚠️ Fichier non chiffré. |
| **Importer (.ganix)** | Ajouter le projet à son espace privé, ou remplacer un projet existant (l'ancien va d'abord dans la corbeille des projets, chiffré, 30 jours). Progression affichée par étape. |
| **Exporter des modèles .ganixpkg** | Projet › Exporter des modèles. Ne contient **aucun contenu** (ni personnage, ni lieu, ni texte, ni image) : seulement ce qui se réutilise d'un projet à l'autre. On coche les parties voulues : découpage du récit, modèles de fiches de chaque module (niveau de détail, listes personnalisées, types et catégories ajoutés, carte « Pouvoirs », affichage des fiches, module activé), mots du glossaire (un par un, sans leurs liens vers les fiches), contrôles de cohérence désactivés, limites de mots du manga. Nom, description et auteur facultatifs. ⚠️ Fichier non chiffré, fait pour être partagé. |
| **Exporter des données .ganixpkg** | Projet › Exporter des données : reprendre des fiches dans un autre projet (manga vers série, par exemple) sans les ressaisir ni dupliquer le projet. On coche les fiches voulues (personnages, lieux, objets, faune et flore, factions, peuples, magie), avec recherche ; GANIS signale les fiches liées qui ne sont pas cochées. Sont copiés : tous les champs, l'image et la galerie avec leur cadrage, les types ajoutés, et les liens entre les fiches cochées (relations, lieux, liens du monde, rangement). Restent dans le projet : scènes, trame, trajectoires, notes, bornes « depuis / jusqu'à », et liens vers des fiches non cochées. ⚠️ Fichier non chiffré, même si le projet est privé. |
| **Importer un paquet : données** | Projet › Importer un paquet, ou double-clic sur le `.ganixpkg`. On coche les fiches à ajouter au projet ouvert. Rien n'est remplacé : une fiche dont le nom existe déjà est signalée et décochée ; recochée, elle s'ajoute à côté. Les fiches ajoutées sont indépendantes du projet d'origine. Un module désactivé est activé s'il reçoit des fiches. Tout est ajouté, ou rien en cas d'erreur. |
| **Importer un paquet : modèles** | Projet › Importer un paquet, ou double-clic sur un `.ganixpkg` (il s'affiche dans le projet ouvert) : GANIS reconnaît seul les modèles et les données. Aperçu du paquet, puis choix des parties : les listes, types, catégories, mots et contrôles **s'ajoutent** à l'existant ; le découpage, les niveaux de détail et l'affichage **remplacent** ceux du projet. Rien n'est jamais supprimé ; une partie refusée (niveau du découpage encore utilisé…) n'empêche pas les autres. |

## 21. Paramètres du projet

| Section | À quoi ça sert |
|---|---|
| **Informations** | Nom, description, type, logo. |
| **Statut et organisation** | Statut d'avancement, visibilité publique/privée ; pour un roman, **objectif de mots** (suivi dans « Suivi de rédaction »). |
| **Personnages** | Niveau de détail des fiches, listes (rôles, statuts…), carte « Pouvoirs ». |
| **Lieux** | Types et statuts personnalisés. |
| **Découpage** | Nom, numérotation et couleur de chaque niveau, numérotation automatique. |
| **Trame** | Couleurs des trames, précision des dates (année, mois, jour, heure) et nom des années de la frise. |
| **Notes** | Activation des notes système. |
| **Mise en page des exports** | Présentation « Livre » ou « Soumission » (Times 12, double interligne, en-tête auteur / titre / page), ou réglages à la main : police, taille, interligne, justification, alinéa, page de titre, chapitre en nouvelle page, séparateur de scènes. Appliquée aux exports Word, PDF, texte et EPUB du roman. |
| **Objets, Faune et flore, Factions, Peuples, Magie** | Activer le module et choisir ses catégories. |
| **Sections des fiches** | Afficher/masquer « Trame » et « Récit » sur chaque sorte de fiche ; panneau du milieu en arborescence ou liste alphabétique. |
| **Zone de danger** | Actions irréversibles sur le projet (suppression…). |

## 22. Paramètres généraux

| Section | À quoi ça sert |
|---|---|
| **Compte** | Profil d'auteur, e-mail, mot de passe, clé de récupération, récupération par e-mail, clé de secours de l'ordinateur, verrouillage automatique, suppression du compte. |
| **Apparence** | Thème clair/sombre/système, taille du texte (petite/normale/grande), thème de couleurs, taille des images du panneau, menu clic droit, onglets d'aperçu, cadre des photos de profil, ordre des modules dans la barre de gauche, aperçu des fiches. |
| **Enregistrement** | Enregistrement automatique et délai. |
| **Langue** | Français ou anglais (noms des touches adaptés : Maj/Shift, Échap/Esc…). |
| **Développeur** | Activer / quitter le mode développeur (voir ci-dessous). |

## 23. Packages, thèmes et mode développeur

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Packages** | Thèmes de couleurs pour toute l'application : intégrés (Classique, Parchemin, Forêt, Crépuscule, Contraste) ou importés. |
| **Mode développeur** | Ajoute les outils de création de packages au compte. |
| **Éditeur de thème** | Créer un plugin de thème : couleurs clair et sombre, couleurs des types de relations, arrondis, contrôle du contraste, aperçu en direct ; utilisable immédiatement. |
| **Mes créations** | Gérer ses thèmes. *(Prévus : packs d'icônes, listes, modèles de fiches, extensions avec code, partage communautaire.)* |

## 24. Rythme de travail

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Calendrier de travail** | Temps d'écriture estimé jour par jour. |
| **Statistiques** | Temps cumulé, jours travaillés, série en cours, plus longue série, temps moyen par jour travaillé. |
| **Rythme détecté** | Ponctuel / régulier / intense ; jours par semaine, semaine la plus chargée, journée record, jour préféré, plus longue pause, tendance sur 30 jours. |

## 25. Aide, tutoriels et support

| Fonctionnalité | À quoi ça sert |
|---|---|
| **Guide de démarrage** | Visite guidée de tout GANIS en quelques étapes. |
| **Tutoriels** | Un tutoriel par type de projet (roman, manga, film, histoire) et par module (personnages, lieux, objets…), via le bouton « ? » ou Aide › Tutoriel. |
| **Aide de GANIS (F1)** | Aide par rubrique, ouverte sur la rubrique de l'onglet affiché, avec recherche et FAQ. |
| **Raccourcis clavier (Ctrl+/)** | Liste complète des raccourcis. |
| **Nouveautés** | Changements de chaque version. |
| **Signaler un problème** | Prépare un rapport technique à copier (version, système, réglages, dernières erreurs — sans contenu de projet ni nom de compte). |
| **À propos / Mises à jour** | Version, crédits ; vérification des mises à jour (manuelle ou au démarrage, une fois par jour max) — seule connexion de GANIS, qui ne lit que le numéro de version. |

## 26. Raccourcis clavier

| Raccourci | Action |
|---|---|
| Ctrl+N | Créer (selon le module) |
| Ctrl+S / Tout enregistrer | Enregistrer l'onglet / tout |
| Ctrl+W | Fermer l'onglet |
| Ctrl+Tab / Ctrl+Maj+Tab | Onglet suivant / précédent |
| Ctrl+K | Palette |
| Ctrl+F | Recherche dans le projet |
| Ctrl+/ | Raccourcis clavier |
| F1 | Aide de GANIS |
| F5 | Lire toute l'histoire / quitter la lecture |
| Ctrl+Z (hors champ) | Annuler la dernière suppression |
| Échap | Fermer une fenêtre ou un menu |
| Alt / F10 | Barre de menus au clavier |
| Éditeur | Gras, italique, souligné, barré, surligné, code, titres 1-3, listes, citation, alignements, retrait |

## 27. Divers et outils techniques

| Fonctionnalité | À quoi ça sert |
|---|---|
| **100 % hors ligne** | Aucune dépendance à un service en ligne (hors récupération par e-mail et vérification de mise à jour, facultatives). |
| **Chiffrement** | Projets privés chiffrés avec le mot de passe ; données locales liées à l'ordinateur ; trousseau système (keyring). |
| **Bilingue** | Interface FR / EN, pluriels gérés correctement. |
| **Correction orthographique** | Dictionnaires Hunspell français et anglais. |
| **Double-clic partout** | Sur une ligne du plan, de l'avancement, de l'historique ou du sommaire de lecture : ouvre la fiche. |
| **Projets de démo** | Scripts `seed:roman`, `seed:manga`, `seed:film`, `seed:serie`, `seed:webtoon`, `seed:all` pour générer des projets d'exemple. |
| **Diagnostics et journalisation** | Collecte des erreurs récentes pour le rapport de problème. |

---

## 28. Points forts de GANIS face aux autres logiciels

> Comparaison avec les logiciels d'écriture les plus connus : Scrivener, Campfire, World Anvil, Plottr, Aeon Timeline, Final Draft, Celtx, WriterDuet, Highland, Clip Studio et les outils généralistes comme Notion, Obsidian ou Word. Elle s'appuie sur les fonctions habituelles de ces logiciels. Leurs offres évoluent : à vérifier avant toute communication publique.

### 28.1 Tout-en-un, du monde à la page

| GANIS | Ailleurs |
|---|---|
| Un seul logiciel réunit **univers** (personnages, lieux, objets, faune et flore, factions, peuples, magie), **plan**, **trame**, **frise chronologique**, **écriture** et **production**. | Il faut souvent combiner plusieurs outils : Scrivener pour écrire, Plottr pour la trame, Aeon Timeline pour la chronologie, World Anvil ou Campfire pour l'univers, Final Draft pour le scénario. |
| Tout est **relié** : renommer un personnage, déplacer une scène ou lier un objet se répercute partout (fiches, trame, lecture, recherche, continuité). | Entre outils séparés, il faut copier et synchroniser à la main, avec un risque d'incohérences. |
| **Citations `$$`** : on peut citer n'importe quel élément du projet dans une note ou une scène ; le lien ouvre sa fiche. | Les outils généralistes (Word, Notion) ne connaissent pas les personnages ni les lieux de l'histoire. |

### 28.2 Un seul outil pour tous les formats

| GANIS | Ailleurs |
|---|---|
| **Roman, manga/BD, film, série, jeu vidéo, jeu de rôle, projet personnalisé** dans la même application, avec des outils dédiés à chacun. | La plupart des logiciels visent un seul format : le roman pour Scrivener, le scénario pour Final Draft ou Highland, l'univers pour World Anvil. |
| **Manga/BD de premier plan** : scénario case par case (cadrage, rythme, bulles), chemin de fer avec vis-à-vis et alerte au tourné de page, pages hors récit, suivi de fabrication (du storyboard au lettrage), lecture des planches. | Très peu d'outils traitent le scénario de manga ; Clip Studio sert au dessin, pas à l'écriture ni au suivi éditorial. |
| **Film et série au niveau professionnel** : format standard, révisions en couleur et numéros verrouillés (12A), extraits pour les comédiens, dépouillement, plan de travail, tableau de liège, import et export Fountain/FDX, bible de série. | On trouve ces fonctions dans Final Draft ou Movie Magic, souvent payantes et séparées de la construction de l'univers. |
| **Passage facile d'un format à l'autre** (d'un roman à une série, par exemple) : le même univers sert de base. | Il faut d'habitude tout ressaisir dans un autre logiciel. |

### 28.3 Construction d'univers poussée

| GANIS | Ailleurs |
|---|---|
| Fiches **adaptées au type** : une arme n'a pas les champs d'un vaisseau, une religion pas ceux d'une armée. Environ 50 types de lieux et 70 types d'objets intégrés, plus vos propres types. | Les outils généralistes proposent des pages vides à remplir soi-même. |
| **Fiches emboîtées** : continent › royaume › ville › pièce, ordre › branche, panthéon › divinité, système › école › sort. | Souvent une simple liste à plat, ou des dossiers sans lien de sens. |
| **Animal-personnage** : un animal précis peut avoir aussi une fiche de personnage, et les deux restent liées. | Cas rarement prévu. |
| **Liens datés** (« depuis », « jusqu'à ») : un objet change de main, un personnage déménage. | Les liens sont en général fixes. |
| **Modules facultatifs** : on n'active que ce qui sert, l'interface reste légère. | Les outils de création d'univers très complets peuvent sembler lourds pour un projet simple. |

### 28.4 Outils de construction du récit

| GANIS | Ailleurs |
|---|---|
| **Arcs de personnage notés** : à chaque étape, reliée à un chapitre, un état intérieur de −5 à +5. Une **courbe** les trace et permet de comparer les personnages. | Rarement proposé, ou seulement en texte libre. |
| **Plateau des trames, liens de cause à effet** (impact, influence, croisement) et **courbe de tension**. | Plottr propose des intrigues en colonnes, mais sans ces liens par type ni courbe de tension. |
| **Mystères** : indices placés, révélation, statut, avec une alerte en cas d'oubli. | Fonction rare, très utile pour le polar et le suspense. |
| **11 modèles de structure** (dont Save the Cat, Kishōtenketsu, Fichte, polar, romance) et modèles personnels. | Souvent un petit nombre de modèles, parfois payants. |
| **Repères automatiques** : trame isolée, lien qui remonte le temps, mystère sans indice, incohérence de dates… sans jamais rien corriger à votre place. | Peu d'outils analysent la structure du récit. |
| **Frise chronologique** précise jusqu'à l'heure, avec époques, noms d'années personnalisés et **âge des personnages** à chaque événement. | Il faut d'habitude un outil à part (Aeon Timeline). |
| **Continuité** : où se trouve chaque personnage et dans quel état, scène par scène ou case par case. | Généralement suivie à la main dans un tableur. |
| **Arbre généalogique automatique** tiré des relations, avec les membres « non mentionnés » en fantômes. | Souvent dessiné à la main ou réservé à des outils spécialisés. |

### 28.5 Confidentialité et maîtrise de ses données

| GANIS | Ailleurs |
|---|---|
| **100 % hors ligne** : pas de compte en ligne obligatoire, pas de serveur, rien n'est envoyé. | World Anvil, Campfire (web), Notion, WriterDuet… gardent vos textes sur leurs serveurs, et beaucoup demandent une connexion. |
| **Projets privés chiffrés** avec votre mot de passe, **verrouillage automatique**, clé de récupération et clé de secours de l'ordinateur. | Le chiffrement local du contenu est rare dans les logiciels d'écriture. |
| **Aucune analyse de vos textes, aucun usage pour l'IA** : la seule connexion, facultative, vérifie le numéro de version. | Chaque service en ligne a ses propres conditions d'utilisation des données. |
| **Format .ganix** : une copie complète et transportable du projet, documents compris. | Certains outils en ligne rendent difficile la récupération complète de ses données. |

### 28.6 Sécurité de l'écriture : rien ne se perd

| GANIS | Ailleurs |
|---|---|
| **Versions automatiques** à chaque séance, versions nommées, **comparaison visuelle** (rouge/vert) et restauration, pour les notes, les fiches, le synopsis, les scènes et les documents. | Souvent réservé à certains éléments (les « instantanés » de Scrivener) ou à une offre payante. |
| **Corbeille de 30 jours** qui restaure aussi ce qui dépendait de l'élément (images, relations, sous-éléments), **historique de 90 jours**, « Annuler » immédiat. | Une suppression est souvent définitive, ou restaurée sans ses liens. |
| **Remplacer dans tout le roman**, avec une version par scène et une annulation globale. | Un remplacement global est souvent irréversible. |
| **Documents externes suivis** : un fichier modifié dans Word ou Clip Studio est repris automatiquement et versionné. | Il faut réimporter les fichiers à la main. |

### 28.7 Prise en main et confort

| GANIS | Ailleurs |
|---|---|
| **Interface en français**, pensée d'abord pour les auteurs francophones (scénario au format français : « (À SUIVRE) », « (SUITE) »). | Beaucoup de logiciels de référence n'existent qu'en anglais ou sont mal traduits. |
| **Trois niveaux de détail** des fiches : on commence simple, on approfondit ensuite. | Des fiches très complètes peuvent intimider au départ. |
| **Guide, tutoriels par type et par module, aide contextuelle** (F1 ouvre la rubrique de l'onglet affiché). | Scrivener, notamment, a la réputation d'être long à prendre en main. |
| **Interface moderne** : onglets façon VS Code, palette Ctrl+K, recherche insensible aux accents, glisser-déposer partout, thèmes et packages. | Interfaces parfois anciennes ou chargées. |
| **Lecture complète ▶** : toute l'histoire assemblée et exportable en un clic, mise à jour en direct. | La « compilation » de Scrivener demande de nombreux réglages. |
| **Rythme de travail et objectifs** : mots par jour, séries, rythme détecté, tendance. | Fonctions souvent absentes ou très simples. |

### 28.8 Import et export ouverts

- **Import** : Word (.docx), Markdown, texte, Fountain, Final Draft (.fdx), avec découpage automatique et annulation possible.
- **Export** : Word, PDF (format standard pour les scénarios), texte, Fountain, dossier éditorial, dossier de film, bible de série, scénario de manga pour le dessinateur, .ganix.

### 28.9 En résumé

GANIS remplace **à lui seul** un logiciel d'écriture, un outil de trame, une frise chronologique, un outil de création d'univers, un logiciel de scénario et un suivi de fabrication de manga. Il fonctionne **sans connexion** : les **données chiffrées** restent chez l'auteur, et tous les éléments de l'histoire restent **liés entre eux**.
