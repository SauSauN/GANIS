# Audit — faisabilité d'un serveur MCP pour GANIS

*18 décembre 2026, branche `nauS` (commit `70d88b0`).*

Objectif visé : permettre à une IA choisie par l'auteur (Claude Desktop, Claude Code ou un autre client) de lire un projet GANIS, puis éventuellement de le modifier, grâce au **Model Context Protocol** (MCP). Aujourd'hui, GANIS n'a aucun serveur MCP. Cet audit dit ce que l'architecture permet, ce qui bloque, et propose une voie.

*Méthode : un agent IA a cartographié le code en lecture seule (stockage, commandes, concurrence, réseau, sécurité). Les points décisifs ont ensuite été revérifiés à la main.*

---

## 1. En bref

- **C'est faisable, mais seulement à l'intérieur de l'application ouverte.** Un programme séparé qui ouvrirait directement `project.db` est à écarter : les bases sont chiffrées, l'interface ne verrait pas les changements, et l'historique serait contourné.
- **La logique métier est déjà réutilisable.** Les services Rust ne dépendent pas de Tauri et prennent un `&SqlitePool`. La crate est déjà une bibliothèque (`ganis_lib`, `rlib`).
- **Trois chantiers sont nécessaires avant d'autoriser l'écriture :**
  1. sortir le journal et les versions de la couche commande ;
  2. prévenir l'interface quand les données changent ;
  3. détecter les conflits d'écriture.
- **La lecture seule est un bon premier pas.** Elle est peu risquée et utile tout de suite : résumer, vérifier la cohérence, répondre à des questions sur le projet.
- **Il y a une question de produit à trancher d'abord.** GANIS promet « aucune analyse de vos textes, aucun usage pour l'IA » ([FONCTIONNALITES.md:524](../FONCTIONNALITES.md)). Un MCP désactivé par défaut et qui ne transmet rien lui-même reste compatible avec l'esprit de cette promesse, mais pas avec sa lettre. Il faut la reformuler.

---

## 2. Ce que l'architecture permet

| Atout | Où | Pourquoi c'est utile |
|---|---|---|
| Services séparés de Tauri | `src-tauri/src/services/*.rs` (aucun `tauri::` dans `services/`, `db/`, `security/`, `models/`) | Un serveur MCP peut appeler la même logique que l'interface |
| Crate en bibliothèque | `Cargo.toml` : `[lib] name = "ganis_lib"`, `crate-type` avec `rlib` | Un binaire `[[bin]]` peut la réutiliser |
| Point d'entrée unique pour ouvrir un projet | `project_storage::pool_for_request` ([project_storage.rs:259](../src-tauri/src/services/project_storage.rs)) | Le contrôle d'accès (propriétaire, clé de compte) est déjà centralisé |
| Corbeille générique dans les services | `trash_service.rs` | Une suppression faite par l'IA serait récupérable |
| Transactions, limites de taille, contraintes SQL | services, migrations | Une partie des garde-fous est déjà côté Rust |
| Recherche dans le projet | `search_project`, `find_in_manuscript` | Ce sont déjà des outils naturels pour une IA |
| Pas de synchronisation dans le cloud | Supabase ne sert qu'à la récupération du mot de passe | Le MCP n'a qu'une seule source de vérité, locale |

---

## 3. Ce qui bloque

### 3.1 Chiffrement : un processus externe ne peut pas lire un projet privé

- Chaque `project.db` est chiffré avec SQLCipher, avec sa propre clé de projet.
- Cette clé est enfermée par la clé du compte. La clé du compte n'existe qu'en mémoire, pendant la session, et elle est déverrouillée par le mot de passe (Argon2id).
- Un serveur MCP séparé devrait donc **demander le mot de passe** ou **garder la clé** sur la durée. Dans les deux cas, il contournerait le verrouillage automatique après 15 minutes d'inactivité ([state.rs:89](../src-tauri/src/state.rs)).

**Conséquence : le MCP doit vivre dans l'application, et suivre son verrouillage.** Application fermée ou session verrouillée, l'IA n'accède à rien. C'est le comportement attendu.

### 3.2 L'interface ne voit pas les écritures venues d'ailleurs

- Le front garde les données dans plus de 30 stores zustand, chargés une seule fois par projet.
- Le back n'émet **aucun événement de changement de données**. Ses seuls `emit` concernent l'ouverture d'un `.ganix` et la progression ([ganix.rs:52](../src-tauri/src/commands/ganix.rs)).
- Les mises à jour ordinaires remplacent l'élément entier. Seul `replace_in_manuscript` contrôle que les données n'ont pas changé entre-temps (`novel.replaceStale`).

**Scénario d'échec :** l'IA modifie la fiche de Léa. L'auteur, qui a cette fiche ouverte, tape un mot. L'enregistrement automatique renvoie la fiche entière telle que l'interface la connaît, et la modification de l'IA disparaît sans aucun message. Pour la trame, c'est pire : tout le blob JSON est réécrit d'un coup.

### 3.3 L'historique est écrit dans la couche commande

Le journal d'activité et les versions sont enregistrés dans `commands/`, pas dans les services. Exemple : [characters.rs:43-46](../src-tauri/src/commands/characters.rs) appelle `history::capture_before` puis `history::record` autour de `character_service::update_character`.

Un MCP qui appellerait directement les services produirait des modifications **sans trace dans le journal et sans version restaurable**. C'est inacceptable pour des changements faits par une IA.

### 3.4 Une partie de la validation n'existe qu'en TypeScript

- **Trame et arcs :** blobs JSON normalisés seulement par [plot.ts](../src/lib/plot.ts) et [arcs.ts](../src/lib/arcs.ts). Côté Rust, la seule vérification est « objet JSON de 20 Mo au plus ».
- **Manuscrit :** du HTML stocké dans `structure_nodes.content`. Il n'est nettoyé qu'à l'affichage (`sanitizeHtml.ts`).
- **Moteur de cohérence :** il est entièrement en TypeScript (`src/lib/coherence/`), et son instantané est assemblé à partir des stores du front.

Une IA qui écrirait la trame ou du HTML passerait donc sous ces protections. Pour la cohérence, il n'existe aucun moyen de l'exécuter sans l'interface.

### 3.5 Aucun schéma exploitable pour décrire les outils

- ts-rs n'exporte que 13 types (comptes, projets, thèmes), et aucun type du contenu narratif.
- `schemars` est absent. Les schémas d'entrée des outils MCP seraient à écrire ou à générer.
- Aucun SDK MCP n'est installé, et tokio n'a pas la feature `io-std` (indispensable pour un transport stdio).

---

## 4. Architectures possibles

| Option | Principe | Verdict |
|---|---|---|
| **A. Binaire séparé qui ouvre la base** | `ganis-mcp.exe` réutilise `ganis_lib` et ouvre `project.db` lui-même | **À écarter.** Il faut le mot de passe, l'interface n'est pas prévenue (§3.2), les migrations risquent de diverger, et deux processus écrivent dans la même base |
| **B. Serveur dans l'application, avec un relais stdio** | L'application ouverte expose un canal local (named pipe sous Windows, socket Unix ailleurs). Un petit exécutable `ganis-mcp` traduit le stdio du client IA vers ce canal | **Recommandé.** Il réutilise la session, le contrôle d'accès, l'historique et les événements du front. Claude Desktop et Claude Code se branchent sur un exécutable stdio |
| **C. Serveur HTTP local dans l'application** | Transport MCP « streamable HTTP » sur `127.0.0.1`, protégé par un jeton | Possible, mais la surface d'attaque est plus grande (n'importe quel processus local peut s'y connecter, et il faut gérer le jeton). À garder pour plus tard |
| **D. Lecture d'un export** | Le MCP lit un export figé du projet (Markdown ou JSON) | Le plus simple et sans aucun risque, mais en lecture seule et pas à jour. Utile comme prototype |

### Schéma de l'option B

```
Client IA (Claude Desktop…) ──stdio──▶ ganis-mcp.exe ──named pipe──▶ GANIS (ouvert, déverrouillé)
                                                                      │
                                                    même couche que les commandes Tauri :
                                                    contrôle d'accès → service → historique → événement au front
```

---

## 5. Outils à exposer

### Phase 1 : lecture seule

| Outil | S'appuie sur | Remarque |
|---|---|---|
| `list_projects` | `projects.rs` | Seulement les projets dont l'accès IA a été activé (§6) |
| `get_outline` | `get_structure` | Arborescence parties, chapitres, scènes, avec le nombre de mots |
| `read_scene` | `get_structure_node_content` | HTML converti en texte ou en Markdown, **paginé** (une scène peut faire 2 millions de caractères) |
| `search_project` | `search_project`, `find_in_manuscript` | |
| `list_characters`, `get_character` | `character_service` | Avec les relations et les lieux liés |
| `list_locations`, `get_world_entry` | `location_service`, `world` | |
| `get_plot` | `get_plot` | Renvoyer une vue simplifiée, pas le blob brut |
| `get_glossary`, `list_notes` | `glossary.rs`, `notes.rs` | |

On peut aussi exposer chaque scène et chaque fiche comme **ressource MCP** (`ganis://projet/<id>/scene/<id>`), pour que l'auteur l'attache lui-même à une conversation.

### Phase 2 : écriture contrôlée

- Mise à jour d'une fiche (personnage, lieu, élément de l'univers), création d'une note, ajout d'un lien entre fiches.
- Écriture dans le manuscrit par **remplacement ciblé**, en réutilisant `replace_in_manuscript`, qui détecte déjà les conflits.
- **Pas de suppression** ni de réécriture de la trame entière dans un premier temps.

### Phase 3 : cohérence

Lancer le moteur de cohérence pour l'IA. Deux possibilités :
- le porter en Rust ;
- faire exécuter le TypeScript par la fenêtre ouverte, à la demande du back.

La seconde est plus rapide à faire, mais elle lie l'outil à l'interface.

---

## 6. Sécurité et confiance

| Risque | Mesure proposée |
|---|---|
| Un autre logiciel local se fait passer pour un client IA | Named pipe dont l'accès est limité à l'utilisateur Windows courant. Jeton à usage unique transmis au relais |
| L'IA lit plus que ce que l'auteur voulait | **Désactivé par défaut.** Activation projet par projet, avec un niveau « lecture » ou « lecture et écriture » |
| Projet laissé ouvert à l'IA | Le MCP s'arrête au verrouillage de la session et à la fermeture du projet |
| Modification non voulue | Chaque écriture apparaît dans le journal sous l'auteur « IA ». Une version est prise avant chaque lot. La corbeille reste valable |
| Écrasement silencieux (§3.2) | Numéro de révision par élément, refus si la révision a changé. Événement envoyé au front pour qu'il recharge le store concerné |
| Injection d'instructions par le texte | Le manuscrit peut contenir des phrases que l'IA prendrait pour des ordres. Les outils d'écriture doivent rester limités, et une confirmation dans GANIS est à prévoir pour les gros changements |
| HTML dangereux écrit par l'IA | Nettoyer le HTML **côté Rust** à l'écriture, pas seulement à l'affichage |
| Volume | Pagination et plafonds de taille dans chaque réponse |

**Ce qui part sur le réseau :** GANIS lui-même n'envoie rien. C'est le client IA choisi par l'auteur qui transmet les textes à son fournisseur. L'activation doit le dire clairement, avec un lien vers les conditions du fournisseur.

---

## 7. Travaux préalables (indépendants du MCP)

Ces chantiers sont utiles même sans MCP : ils protègent déjà contre deux fenêtres ou deux onglets ouverts sur le même projet.

1. **Déplacer `history::record` et `capture_before` dans les services**, ou les mettre dans une couche « opérations » que Tauri et le MCP appellent tous les deux.
2. **Émettre un événement `data-changed`** (projet, type, id) après chaque écriture, et faire recharger le store concerné par le front.
3. **Contrôle optimiste généralisé** : une colonne `updated_at` ou `revision` vérifiée à l'enregistrement.
4. **Nettoyage du HTML en Rust** dans `novel_service::write_content`.
5. Ajouter `schemars` sur les structures `*Input` pour générer les schémas des outils.

---

## 8. Ordre de travail proposé

| Étape | Contenu | Taille |
|---|---|---|
| 0 | Trancher la promesse « aucun usage pour l'IA » et le texte de l'activation | Décision |
| 1 | Travaux préalables 1 à 3 (§7) | Moyenne |
| 2 | Canal local dans l'application, relais `ganis-mcp`, réglage d'activation par projet | Moyenne |
| 3 | Outils de lecture (phase 1) et ressources | Petite |
| 4 | Outils d'écriture contrôlée, journal « IA », nettoyage HTML en Rust | Moyenne |
| 5 | Cohérence exposée à l'IA | Moyenne à grande |

---

## 9. Questions à trancher

1. **La promesse publique.** Proposition de reformulation : « GANIS n'analyse pas vos textes et n'envoie rien à une IA. Si vous le décidez, vous pouvez brancher votre propre assistant sur un projet ; il est désactivé par défaut. »
2. **Lecture seule d'abord, ou écriture tout de suite ?** Recommandation : la lecture seule d'abord.
3. **Quels types de projets ?** Roman, manga, film, série, webtoon : le manga et la série ont des tables propres (cases, blocs). Il faut décider s'ils entrent dans la phase 1.

---

## 10. Écarts relevés dans la documentation existante

- [audit-moteur-coherence.md:24](audit-moteur-coherence.md) cite la promesse à la ligne 515 de FONCTIONNALITES.md. Elle est aujourd'hui à la ligne 524.
- La même promesse dit que « la seule connexion, facultative, vérifie le numéro de version ». Or la récupération du mot de passe par e-mail passe aussi par Supabase ([FONCTIONNALITES.md:50](../FONCTIONNALITES.md)).
