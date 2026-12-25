# 0007 — Copies d'`app.db` et alerte en cas de perte

- État : acceptée (décembre 2026)
- Code : `services/app_backup_service.rs`, `db/app_db.rs`,
  `commands/device.rs`, `components/auth/DataLost.tsx`

## Contexte

`app.db` contient les comptes et les clés de tous les projets. Elle n'était
pas copiée. Disparue, elle était recréée vide : GANIS se présentait comme
neuf et aucun projet ne pouvait plus s'ouvrir.

## Décision

- Copies chiffrées avec la clé d'appareil et vérifiées, dans
  `copies-de-securite/application/` ; les 10 plus récentes sont gardées.
- Contrôle au démarrage, chaque minute et à la fermeture. Un compte, un
  projet ou une clé qui change est copié aussitôt ; le reste, une fois par
  heure. Une copie est aussi faite avant chaque migration ; si elle échoue,
  GANIS démarre quand même (chaque migration est annulée si elle échoue).
- **Clé retirée** (mot de passe changé, projet rendu privé, compte
  supprimé) : les copies qui la contiennent sont effacées, une fois la copie
  neuve vérifiée. Les clés sont comparées dans les copies elles-mêmes : un
  arrêt brutal ne fait donc rien oublier.
- Base absente, vide ou abîmée alors qu'il existe des projets ou des
  copies : rien n'est créé. L'interface propose les copies.
- SQLCipher donne la même erreur pour une mauvaise clé et un en-tête abîmé.
  Une copie qui s'ouvre avec la clé prouve que c'est la base qui est abîmée.
- La base remplacée est renommée `app.db.illisible-<date>`. « Repartir de
  zéro » met aussi les copies de côté et laisse les projets en place.

## Conséquences

- Les copies sont sur le même disque et demandent la clé d'appareil : panne
  du disque et réinstallation de Windows ne sont pas couvertes.
- Un compte ou un projet créé moins d'une minute avant un arrêt brutal qui
  abîme aussi la base n'est dans aucune copie.
- Une base mise de côté garde les clés qu'elle avait ; elle reste chiffrée
  avec la clé d'appareil.

## Options écartées

- Copier à chaque écriture : l'historique ne couvrirait que quelques minutes.
- Marquer les copies à effacer dans un fichier : inutile, elles se comparent.
