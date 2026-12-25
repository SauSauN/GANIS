# 0002 — Copies de sécurité locales, chiffrées et vérifiées

- État : acceptée (décembre 2026)
- Code : `src-tauri/src/services/backup_service.rs`

## Contexte

Chaque projet est une base SQLCipher (`projets/<id>/project.db`). Une base
abîmée (arrêt brutal, disque plein, bogue) faisait perdre le projet ; les
anciens exports `.ganix` du dossier `sauvegardes` étaient en clair.

## Décision

- Une copie est une base complète écrite par `sqlcipher_export`, **chiffrée
  avec la clé du projet** : `copies-de-securite/<id>/<date>.db`.
- Elle n'est gardée qu'après **vérification** : réouverture avec la clé,
  `PRAGMA integrity_check`, table `_sqlx_migrations` lisible. Une copie en
  cours porte le suffixe `.partial` ; les restes sont supprimés au démarrage.
- Copies faites : régulièrement pour les projets ouverts qui ont changé, à la
  déconnexion, avant chaque migration (ADR 0003), avant une restauration.
- Seules les plus récentes sont gardées ; la suppression définitive d'un
  projet efface ses copies.
- **Restaurer n'exige pas que la base actuelle soit lisible.** Si elle est
  abîmée ou absente (contrôle d'intégrité), elle ne peut pas être copiée :
  elle est renommée `project.db.illisible-<date>`, jamais effacée, et la
  copie prend sa place. Si elle est saine mais que la copie préalable échoue
  (disque plein…), la restauration est refusée et rien n'est touché.

## Conséquences

- Une copie ne s'ouvre qu'avec la clé du projet **telle qu'elle est sur cet
  ordinateur** : elle protège contre une base abîmée ou une erreur de
  manipulation, pas contre la perte du disque. Pour cela : copies externes (ADR 0008).
- Un changement de visibilité (changement de clé) rend les copies
  précédentes non restaurables ; la restauration le détecte (ADR 0006).

## Options écartées

- Copies distantes : demandent un serveur, hors du périmètre actuel.
- Copie de fichier brute (`project.db`) : risquée pendant une écriture
  (WAL) ; `sqlcipher_export` donne une base cohérente.
- Copie vers un dossier externe : sans les clés du compte (dans `app.db`,
  protégée par la clé de l'appareil), le fichier n'est pas utilisable
  ailleurs ; c'était une fausse sécurité. L'ADR 0008 la remplace par des
  `.ganix` complets, protégés par un mot de passe.
