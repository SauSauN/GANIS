# Audit — moteur de cohérence narrative

*28 novembre 2026, branche `nauS` (commit `b6ae09d`).*

Objectif visé : un moteur qui analyse les relations entre personnages, événements, lieux, objets, pouvoirs et règles de l'univers, et qui signale les incohérences. Cet audit fait le point sur ce que GANIS sait déjà, sur ce qui manque, puis propose une architecture et un ordre de travail.

> **Avancement (28 novembre 2026)** : les phases 0 à 3 sont faites. Le moteur est dans `src/lib/coherence/`, l'écran dans Trame › Cohérence, et une carte « Cohérence » s'affiche sur les fiches.
>
> Trois choix s'écartent de ce qui est proposé plus bas :
> - L'instantané est construit depuis les stores déjà chargés, sans commande Rust dédiée.
> - Les repères datés (naissance, mort, statut daté, objet unique) et les règles de l'univers sont rangés dans le document de cohérence du projet (table `coherence_settings`). Les catalogues de champs des fiches restent intacts.
> - Les pouvoirs passent par les liens du monde « maîtrise » et « enseigne », qui existaient déjà.
>
> La phase 4 (qui sait quoi, repérage des noms dans le manuscrit) reste à décider.

---

## 1. En bref

- **Le graphe existe déjà, et il est riche.** Personnages, lieux, objets, espèces, factions, peuples et magie sont reliés par des liens typés, parfois bornés dans le temps (`since_node` / `until_node`). La trame relie les événements aux personnages, au point de vue, au lieu, aux fiches du monde et aux scènes.
- **Il n'y a pas de moteur.** Les seuls contrôles narratifs sont 8 règles dans `computeIssues` ([plot.ts:1242](../src/lib/plot.ts)), et **aucun écran ne les affiche** : la fonction n'est appelée que dans les tests. Les « Repères automatiques » décrits dans [FONCTIONNALITES.md:302](../FONCTIONNALITES.md) n'existent donc pas pour l'utilisateur.
- **Le premier obstacle est le temps.** Trois axes coexistent sans correspondance entre eux : l'ordre de lecture (le découpage), les moments de la trame et la chronologie (années de la frise). Les liens bornés dans le temps se calent sur l'ordre de lecture, ce qui fausse les déductions dès qu'il y a un flash-back.
- **Le second obstacle, c'est le texte libre.** Naissance, âge, pouvoirs, limites des pouvoirs, règles et coûts de la magie, qui peut l'utiliser, tabous : tout cela est saisi en texte libre. Une règle déterministe ne peut pas s'en servir.
- **La contrainte à respecter :** GANIS promet « aucune analyse de vos textes, aucun usage pour l'IA » ([FONCTIONNALITES.md:515](../FONCTIONNALITES.md)). Le moteur doit être **local, déterministe et explicable**, sans service distant.

---

## 2. Ce que les données permettent déjà

### 2.1 Entités

| Entité | Table / source | Champs utiles au moteur | Limites |
|---|---|---|---|
| Personnage | `characters` (004, 005, 006) | `role`, `status` (`alive`, `dead`, `missing`, `transformed`, `newIdentity`, `unknown`), `fields.origin` → id de lieu | `birthDate` et `age` en texte libre, aucun moment de mort, `secret` et `plannedArc` en texte libre |
| Pouvoirs du personnage | `fields.powers`, `fields.powerLimits` (028) | — | Deux zones de texte libre, aucun lien vers une fiche de magie |
| Lieu | `locations` (008, 021) | hiérarchie `parent_id` (les cycles sont refusés : [location_service.rs:471](../src-tauri/src/services/location_service.rs)), `status` | Aucune distance ni durée de trajet |
| Objet | `items` (026) | `type`, `status` (`intact`…), hiérarchie | Créateur et origine en texte libre |
| Espèce / individu | `species` (026) | `nature`, `character_id` (un individu peut être un personnage) | — |
| Faction, peuple | `factions` (027), `peoples` (029) | hiérarchie, `status` | — |
| Magie | `magic_systems` (029) | `rules`, `cost`, `limits`, `whoCanUse`, `taboos`, `requirements`, `duration`, `range`, `risks`… | **Tous en texte libre** : c'est justement là que se trouvent les « règles de l'univers » |
| Glossaire | `glossary` (032) | termes et alias | — |

### 2.2 Liens

| Lien | Source | Bornes dans le temps | Remarques |
|---|---|---|---|
| Relation entre personnages | `character_relations` (007, 030, 031) | `since_node` / `until_node` | type (12 valeurs), sentiment, intensité, sens, `family_link` (parent, partenaire, fratrie, grand-parent, oncle/tante, cousin) |
| Personnage ↔ lieu | `character_locations` (009) | `since_node` / `until_node` | type (habite, travaille…) |
| Liens du monde | `world_links` (026, 027, 029) | `since_node` / `until_node` | Catalogue typé avec les sortes autorisées à chaque bout ([worldLinkCatalog.json](../src/lib/worldLinkCatalog.json)) : `owns`, `uses`, `made`, `locatedIn`, `memberOf`, `leads`, `enemyOf`, `controls`, `masters`, `teaches`, `sourceOf`, `grants`, **`forbids`**, `protects`… |
| Scène ↔ personnage | `structure_node_characters` (012, 039) | la scène elle-même | `role` et **`state`** (blessure, déguisement…) |
| Scène ↔ lieu, scène ↔ fiche du monde | `structure_node_locations`, `structure_node_entries` (012, 036) | la scène elle-même | — |
| Série / film | `series_scene_blocks.character_id`, `structure_nodes.scene_location_id`, `scene_time` (038) | la scène | Répliques attribuées, lieu de l'en-tête |
| Manga | cases : personnages, lieu, moment, texte `continuity` | la case | — |

### 2.3 Trame et arcs (JSON stockés en blob, normalisés en TypeScript)

- **Trame** (`plot.data`, [plot.ts](../src/lib/plot.ts)) : chaque événement a une trame, un moment (`row`, négatif pour le passé), `characterIds`, `povId`, `locationId`, `entries` (fiches du monde), `nodeId` et `alsoNodeIds` (scènes où il est raconté), une date (`year`, `yearEnd`, mois/jour/heure), un statut et des étiquettes. S'y ajoutent les liens de cause à effet (`impact`, `influence`, `meeting`), les mystères, les indices et les époques.
- **Arcs** (`character_arcs.data`, [arcs.ts](../src/lib/arcs.ts)) : étapes rattachées aux scènes, avec une valeur de −5 à +5.

> Conséquence technique : la trame et les arcs ne sont lisibles qu'en TypeScript. Un moteur écrit en Rust devrait les re-parser et dupliquer `normalizePlot`.

---

## 3. Contrôles existants

| Contrôle | Où | État |
|---|---|---|
| 8 repères de trame : événement sans titre, trou dans la trame principale, trame isolée, trame qui n'atteint jamais la principale, lien qui remonte le temps, passé daté après l'histoire, mystère sans indice, mystère résolu sans réponse, aucun pivot | [plot.ts:1242](../src/lib/plot.ts) | **Testé mais pas branché** : aucun composant ne l'appelle, alors que les textes sont traduits (`plot:issues.*`) |
| Changement d'état d'un personnage d'une scène à l'autre | [continuity.ts](../src/lib/continuity.ts), `ContinuityView`, `CharacterStatesCard` | Affiché, mais seulement comme marque visuelle ; aucun raisonnement sur le contenu |
| Âge d'un personnage à un événement | [PlotTimelineView.tsx:1074](../src/components/plot/PlotTimelineView.tsx) | Affichage seul. L'année est extraite de `birthDate` en texte libre avec `yearInText` (heuristique) |
| Intégrité des données | CHECK `source_id <> target_id`, clés étrangères, cycles de hiérarchie refusés (lieux, fiches du monde), sortes autorisées pour les liens du monde | Solide, mais c'est de l'intégrité, pas de la cohérence narrative |
| Références disparues dans la trame | `dropMissing` ([plot.ts:1380](../src/lib/plot.ts)) | Les éléments supprimés sont ignorés en silence |

**Absent :**
- aucun contrôle de l'ordre des bornes (`since_node` placé après `until_node`) : `clean_node` vérifie seulement que la scène existe ;
- aucune détection de cycle dans la généalogie (A parent de B, B parent de A) ;
- aucun contrôle croisé entre modules (trame ↔ découpage ↔ fiches).

---

## 4. Problèmes de fond à régler avant les règles

### 4.1 Trois axes temporels non réconciliés  ⚠️ bloquant

| Axe | Porté par | Sert à |
|---|---|---|
| **Lecture** : ordre des scènes dans le découpage | `structure_nodes` (`parent_id`, `position`) | `since_node` / `until_node` de **tous** les liens, états des personnages, arcs |
| **Moment de la trame** (`row`) | événements de la trame | causalité, actes, tension |
| **Chronologie** (`year` + mois/jour/heure) | événements de la trame | frise, âges, époques |

Un flash-back au chapitre 10 qui raconte la mort du père, vingt ans avant l'histoire, casse toute déduction fondée sur l'ordre de lecture : une relation bornée « jusqu'au chapitre 10 » serait encore active dans les chapitres 1 à 9, qui se passent pourtant après.

**Il faut un résolveur de temps.** Il donne à chaque scène, à chaque événement et à chaque borne de lien une position sur l'axe de l'histoire, quand on peut la déduire (événement daté, scène reliée à un événement daté, moment de la trame), et sinon la position de lecture, en le signalant. Le moteur raisonne ensuite sur des intervalles, avec un niveau de confiance (`exact`, `déduit`, `lecture seule`).

### 4.2 Données sémantiques en texte libre

| Donnée | Aujourd'hui | Ce qu'il faudrait |
|---|---|---|
| Naissance | `birthDate` en texte libre | Une année, et si besoin une date détaillée, sur le calendrier de la trame (le texte libre reste à côté) |
| Mort, disparition | `status` sans date | Un événement de la trame ou une scène de mort (`deathEventId` / `deathNodeId`) |
| Pouvoirs | 2 zones de texte | Des liens `masters` vers une fiche de magie (le type de lien existe déjà) et éventuellement un niveau ou rang |
| Règles de la magie | `whoCanUse`, `taboos`, `requirements`, `cost`… en texte | Des **règles structurées** (voir 4.3), le texte restant comme explication |

### 4.3 Il n'existe aucune notion de « règle de l'univers »

Une partie de ces règles s'exprime déjà par les liens du monde : `forbids` (faction ou peuple → magie), `grants`, `sourceOf`, `masters`. Pour le reste, il manque une entité **Règle** avec une grammaire volontairement limitée, que l'auteur remplit avec des listes et pas avec du code :

- *Seuls* [personnages / membres de faction / peuple / espèce] *peuvent* [utiliser magie / posséder objet / entrer dans lieu].
- [Magie] *est impossible* dans [lieu] / pendant [époque].
- [Magie] *coûte* [objet / état] : l'état doit être noté dans la scène.
- [Objet] est *unique* : il ne peut avoir qu'un possesseur à la fois.
- [Personnage] *ne peut pas* se trouver dans [lieu] avant [événement].

### 4.4 Le moteur ne verra pas tout le projet d'un coup

Les stores se chargent module par module (`plotStore.load`, `worldLinkStore`…). Le moteur a besoin d'un **instantané complet** (toutes les fiches et tous les liens). Il faut donc soit une commande Rust qui renvoie le graphe en une fois, soit un chargeur qui attend tous les stores.

---

## 5. Catalogue de règles candidates

Légende de faisabilité : ✅ données disponibles aujourd'hui · 🟡 il faut un petit champ structuré · 🔴 il faut un nouveau modèle.

### Temps et chronologie
| Règle | Faisab. | Gravité |
|---|---|---|
| Lien borné avec `since` placé après `until` | ✅ | erreur |
| Cause postérieure à son effet (lien `impact` / `influence`), sur la chronologie et pas seulement sur le moment | ✅ (déjà partiel) | avertissement |
| Événement daté hors des bornes de son époque | ✅ | info |
| Date de fin avant la date de début | ✅ | erreur |
| Scène dont l'ordre de lecture contredit la chronologie sans être marquée flash-back | ✅ | info |

### Personnages
| Règle | Faisab. | Gravité |
|---|---|---|
| Personnage présent ou qui parle dans une scène ou un événement **après sa mort** | 🟡 moment de la mort | erreur |
| Personnage présent **avant sa naissance** | 🟡 année de naissance | erreur |
| Âge saisi incompatible avec la date de naissance et la date de l'événement | 🟡 | avertissement |
| Point de vue tenu par un personnage absent de l'événement | ✅ | avertissement |
| Personnage principal absent d'un long passage (seuil réglable) | ✅ | info |
| Statut « mort » sans aucun événement de mort | ✅ | info |

### Relations et famille
| Règle | Faisab. | Gravité |
|---|---|---|
| Cycle généalogique (A ancêtre de A) | ✅ | erreur |
| Parent plus jeune que l'enfant, ou parent né après la naissance de l'enfant | 🟡 | erreur |
| Lien familial réciproque incohérent (A parent de B et B parent de A, ou fratrie sans parent commun alors que les parents sont connus) | ✅ | avertissement |
| Relation encore active après la mort d'un des deux personnages | 🟡 | info |
| Deux relations opposées sur la même période (amour et haine, alliance et inimitié) sans retournement | ✅ | info (ressort dramatique possible) |
| Membres de factions ennemies (`enemyOf`) alliés sans explication | ✅ | info |

### Lieux et présences
| Règle | Faisab. | Gravité |
|---|---|---|
| Personnage dans **deux lieux au même moment** (même instant, ou deux événements qui se chevauchent) | ✅ | erreur |
| Scène dont le lieu ne se rattache à aucun lieu de l'événement correspondant | ✅ | avertissement |
| Lieu au statut « détruit » utilisé après sa destruction | 🟡 moment du changement de statut | avertissement |
| Trajet impossible entre deux lieux en trop peu de temps | 🔴 distances | info |

### Objets
| Règle | Faisab. | Gravité |
|---|---|---|
| Objet unique possédé par deux personnages sur des périodes qui se chevauchent (`owns` borné) | ✅ (règle « unique » 🟡) | avertissement |
| Personnage qui utilise un objet dans un événement sans le posséder ni en avoir l'usage à ce moment | ✅ | info |
| Objet détruit ou perdu qui réapparaît | 🟡 | erreur |
| Objet dans un lieu (`locatedIn`) et en même temps porté par un personnage situé ailleurs | ✅ | avertissement |

### Pouvoirs et règles de l'univers
| Règle | Faisab. | Gravité |
|---|---|---|
| Magie utilisée dans un événement par un personnage qui ne la maîtrise pas (`masters`) | ✅ si l'événement cite la magie | avertissement |
| Personnage membre d'une faction ou d'un peuple qui interdit (`forbids`) la magie qu'il pratique | ✅ | info |
| Usage d'une magie dans un lieu ou une époque où elle est impossible | 🔴 règles | erreur |
| Coût d'une magie non payé (aucun état noté dans la scène) | 🔴 règles | info |
| Règle « seuls X peuvent… » enfreinte | 🔴 règles | erreur |

### Intrigue (les règles existantes, à brancher)
Mystère sans indice, indice planté après la révélation (✅, **nouvelle**), mystère résolu sans réponse, question ouverte jamais résolue en fin de récit (✅), trame isolée, absence de pivot, événement sans titre.

---

## 6. Architecture proposée

```
src/lib/coherence/
  snapshot.ts      instantané normalisé : entités + arêtes typées (sources : SQLite + blobs trame/arcs)
  time.ts          résolveur de temps : lecture ↔ moment ↔ chronologie → intervalles + confiance
  issue.ts         type Issue (règle, gravité, cibles multiples, clé i18n, paramètres, preuves)
  rules/
    timeline.ts  characters.ts  family.ts  places.ts  items.ts  powers.ts  plot.ts
  engine.ts        exécute les règles actives, déduplique, applique les signalements ignorés
  *.test.ts        un jeu de tests par famille de règles (vitest, comme plot.test.ts)
```

**Choix recommandés :**

1. **TypeScript, en fonctions pures.** C'est le modèle de `plot.ts` (pur et testé). La trame et les arcs y sont déjà normalisés, et l'analyse reste entièrement locale. Rust ne sert qu'à une commande `coherence_snapshot` qui renvoie le graphe SQLite en un aller-retour, ce qui règle le point 4.4.
2. **Une règle = `{ id, famille, gravité par défaut, check(snapshot, temps) → Issue[] }`.** On peut la désactiver par projet. Chaque signalement porte ses **preuves** (les liens et événements qui se contredisent), pour que l'auteur comprenne sans deviner.
3. **Des signalements qu'on peut ignorer** : une clé stable (règle + cibles) enregistrée dans le projet (nouvelle petite table `coherence_dismissed`). Cela suit l'esprit actuel : « des invitations, pas des erreurs ».
4. **Interface :**
   - un écran « Cohérence », groupé par famille, avec un filtre par gravité et par fiche, où chaque signalement ouvre les éléments en cause ;
   - un badge sur les fiches et les scènes concernées ;
   - l'ancien panneau des repères de la trame devient une vue filtrée du moteur.
5. **Calcul** à la demande et après chaque enregistrement (avec un délai d'attente). Un instantané se compare en mémoire ; viser moins de 100 ms sur un projet de démo.

---

## 7. Feuille de route

| Phase | Contenu | Livrable visible |
|---|---|---|
| **0. Socle** | `snapshot`, `issue`, `engine`, commande Rust de l'instantané, écran Cohérence, signalements ignorés. Brancher les 8 règles existantes et ajouter celles qui sont ✅ sans le résolveur de temps (bornes inversées, cycle généalogique, point de vue absent, `forbids` contre `masters`) | Le moteur existe et des signalements apparaissent sur les projets de démo |
| **1. Temps** | Résolveur de temps. Champs structurés naissance et mort (migration et formulaire). Règles de présence avant la naissance ou après la mort, âge, ubiquité | Les contradictions temporelles sont détectées |
| **2. Objets et lieux** | Possession sur des périodes, objet unique, statuts datés (détruit, perdu), objet situé ailleurs | — |
| **3. Pouvoirs et règles** | Pouvoirs liés aux fiches de magie (remplacent ou complètent le texte libre), entité Règle avec sa grammaire limitée, règles de lieu, d'époque et de coût | Les « règles de l'univers » deviennent vérifiables |
| **4. Savoir et texte** (facultatif) | Qui sait quoi, et à partir de quand (secrets, révélations) ; repérage local des noms et alias dans le manuscrit (sans IA) | **À arbitrer** au regard de la promesse « aucune analyse de vos textes » |

---

## 8. Décisions à prendre

1. **Où tourne le moteur ?** Je recommande TypeScript pur, avec un instantané fourni par Rust (section 6).
2. **Accepter des champs structurés** (naissance, mort, pouvoirs reliés à la magie, entité Règle) à côté du texte libre ? Sans eux, les phases 1 et 3 restent très limitées.
3. **Analyse du manuscrit** (phase 4) : faut-il reformuler la promesse de [FONCTIONNALITES.md:515](../FONCTIONNALITES.md), qui vise sans doute les services distants et l'IA, pour autoriser un repérage local des noms ?
4. **Moment des contrôles** : en continu (badges) ou seulement sur demande ?
