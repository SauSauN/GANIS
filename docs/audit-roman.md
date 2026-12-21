# Audit du type « Roman »

> 19 décembre 2026, branche `nauS`, commit `62a9439`.
> Méthode : lecture du code et de `FONCTIONNALITES.md`, exécution du code d'export sur des textes d'essai, recherche en ligne sur les logiciels d'écriture. L'application n'a pas été parcourue à l'écran.
> « Absent » veut dire : aucune trace trouvée dans `src/` ni `src-tauri/`.

## Bilan

La préparation (univers, trame, cohérence, continuité) et la rédaction suivie (objectifs, versions, remplacement global) sont solides. Les manques se concentrent sur la fin du parcours : **réviser, faire relire, publier**, et sur les **romans en plusieurs tomes**.

## 1. Défauts à corriger d'abord

| # | Défaut | Preuve | Effet |
|---|---|---|---|
| D1 | **Espaces insécables perdues à l'export** | `htmlToBlocks` (`src/lib/novelExport.ts`) remplace `\s+` par une espace simple, ce qui inclut U+00A0 et U+202F. Vérifié en exécutant le code. `toWinAnsi` les retire aussi pour le PDF. | Un « ! » ou un « » » peut se retrouver seul en début de ligne, en Word, PDF, EPUB et texte. |
| D2 | **Sommaire EPUB sans les chapitres** | `splitChapters` (`src/lib/epubExport.ts`) ne coupe qu'au titre le plus haut. Vérifié : 2 parties et 3 chapitres donnent un sommaire « Partie 1, Partie 2 ». | Avec le découpage par défaut (parties › chapitres › scènes), on ne peut pas aller à un chapitre depuis la liseuse, et les chapitres ne commencent pas sur une nouvelle page. |
| D3 | **Mise en forme perdue à l'export** | Vérifié : centrage, puces, citation, barré et exposant deviennent du texte simple. | Une lettre, un poème ou un message inséré dans le récit perd sa présentation. |
| D4 | **Nom de plume ignoré** | `ManuscriptView.tsx` prend `user.username` ; `profile.penName` n'est utilisé que dans les paramètres. En espace public, aucun auteur. | Page de titre, en-tête et EPUB portent l'identifiant du compte. |
| D5 | **Langue du livre = langue de l'interface** | `i18n.language` sert à l'EPUB (`ManuscriptView.tsx`) et au correcteur (`NoteEditor.tsx`). | Un roman français écrit avec l'interface en anglais est corrigé et publié comme un texte anglais. |

## 2. Manques

### P1 : essentiel

| Manque | Aujourd'hui | Proposition |
|---|---|---|
| **Série de romans** | Possible en partie : on peut ajouter un niveau « Tome » au-dessus des parties (5 niveaux au plus), et chaque tome peut avoir son objectif de mots. Mais le manuscrit, l'export, le titre, le dossier éditorial et l'objectif du roman restent communs à tout le projet. La numérotation des chapitres est continue sur tout le projet ou reprend à chaque partie, pas à chaque tome. Deux projets séparés ne partagent pas leurs fiches. | Traiter le tome comme un livre : manuscrit et export par tome, titre et dossier éditorial propres, numérotation qui reprend à chaque tome. |
| **Typographie française** | Aucune aide à la frappe : ni « », ni —, ni insécables. | Conversion automatique réglable, et un bouton « Nettoyer la typographie » avec aperçu. Dépend de D1. |
| **Écrire en continu** | Le manuscrit est en lecture seule ; on modifie une scène à la fois dans sa fiche. Scrivener permet de modifier plusieurs scènes comme un seul texte. | Rendre le manuscrit modifiable, chaque scène restant enregistrée à part. |
| **Échange avec un relecteur** | Commentaires internes seulement, absents de tous les exports ; ceux d'un Word importé ne sont pas repris. Pas de suivi des modifications. | Exporter les commentaires dans le Word, puis relire un Word annoté et proposer ses changements scène par scène. |

### P2 : important

| Manque | Proposition |
|---|---|
| **Analyse du style** : répétitions, phrases longues, adverbes, verbes ternes | Analyse locale et indicative, sans correction. Antidote en fait une fonction centrale. |
| **Pages du livre** : dédicace, épigraphe, mentions légales, remerciements, du même auteur | Liste de pages avant et après le récit, sans les compter dans les mots. |
| **EPUB complet** : couverture, ISBN, éditeur, description, métadonnées d'accessibilité | Fenêtre « Informations du livre », partagée avec les autres exports. |
| **PDF pour l'impression** : A4 et marges fixes aujourd'hui | Formats de livre, marges intérieures et extérieures, pages paires et impaires, polices incorporées. |
| **Export partiel** | Choisir les parties et les chapitres (par exemple les trois premiers pour un agent). |
| **Scène hors manuscrit** | Interrupteur « Ne pas inclure » : scène coupée gardée, mais ni comptée ni exportée. |
| **Couper ou fusionner des scènes** | « Couper ici » et « Fusionner avec la suivante ». |
| **Signes et feuillets** | Afficher signes espaces comprises et feuillets à côté des mots. |
| **Date de fin visée** | Échéance et mots par jour recalculés. L'échéance existe déjà pour les épisodes de série. |
| **Tableau de liège** | Existe pour le film et la série (`FilmBoardView.tsx`) : l'adapter au roman, coloré par point de vue ou par état. |
| **Deux onglets côte à côte** | Voir une fiche ou une autre scène pendant l'écriture. |

### P3 : confort

- Notes de bas de page, images dans le texte.
- Surlignage des dialogues ; part de dialogue par personnage.
- Mode agrandi plus calme : cacher la barre d'outils, garder la ligne active au centre.
- Minuteur de séance, lecture à voix haute hors ligne, synonymes, générateur de noms.
- Suivi des envois aux éditeurs : maison, date, réponse, relance.
- Import `.odt`, `.rtf` et Scrivener.
- État de rédaction par scène (il se règle aujourd'hui au niveau du chapitre).

## 3. Hors du type Roman, mais gênant pour un romancier

- Les copies de sécurité restent dans le dossier de données de l'ordinateur ; le `.ganix` n'est pas chiffré.
- Pas de synchronisation ni de mobile : c'est un choix cohérent avec le principe hors ligne.

## 4. Ordre conseillé

1. D1 à D5.
2. Typographie française, signes et feuillets, export partiel, scène hors manuscrit.
3. Informations du livre, pages du livre, EPUB complet.
4. Manuscrit modifiable, puis couper et fusionner.
5. Aller-retour Word avec un relecteur.
6. Séries de romans : à concevoir avant de coder, car cela touche la base de données.
7. Analyse du style, tableau de liège, PDF d'impression.

## 5. Sources et limites

- Scrivener : [fonctions](https://literatureandlatte.com/scrivener/features), [surlignage des dialogues](https://www.literatureandlatte.com/blog/scrivener-3-linguistic-focus)
- Plottr : [fonctions](https://plottr.com/features/), [bible de série](https://plottr.com/series-bible-software/)
- Atticus : [mise en page](https://intercom.help/atticus-5877e36564df/en/articles/12581876-how-to-format-your-book-with-atticus), [test par Lulu](https://blog.lulu.com/atticus-review/)
- Antidote : [volet Style](https://www.antidote.info/en/documentation/user-guide/the-corrector/the-correction-prism/style-view/repetition)
- Suivi des modifications absent de Scrivener : [Reedsy](https://reedsy.com/studio/resources/scrivener-alternatives) (concurrent, à lire avec prudence)
- Amazon KDP, livre broché : [aide](https://kdp.amazon.com/en_US/help/topic/G201834260)
- Typographie : [guillemets et tirets](https://www.edithetnous.com/blog/les-10-regles-de-typographie-a-connaitre), [tiret cadratin](https://quillbot.com/fr/blog/ponctuation/tiret-cadratin/)
- Accessibilité des EPUB dans l'Union européenne : [W3C](https://www.w3.org/TR/2025/NOTE-epub-a11y-eaa-mapping-20250627/)

Ces sources ont été consultées par les résumés du moteur de recherche, pas lues en entier. Aucune règle officielle n'a été trouvée sur le feuillet de 1 500 signes pour un roman, ni sur les obligations d'accessibilité d'un auteur auto-édité : à vérifier avant d'en faire une règle dans GANIS.
