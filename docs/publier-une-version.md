# Publier une version de GANIS

## Une seule fois : la clé des mises à jour

GANIS n'installe une mise à jour que si elle est signée avec **ta** clé secrète.

1. Crée la clé, hors du dossier du projet. La commande demande un mot de passe :

   ```powershell
   npx tauri signer generate -w "$HOME\ganis-mises-a-jour.key"
   ```

2. Garde `ganis-mises-a-jour.key` et son mot de passe en deux endroits sûrs. **S'ils sont perdus, les GANIS déjà installés ne pourront plus se mettre à jour seuls.** Ne les envoie à personne et ne les ajoute jamais au dépôt.
3. Copie le contenu de `ganis-mises-a-jour.key.pub` (la clé **publique**, sans danger) dans `src-tauri/tauri.conf.json`, à `plugins.updater.pubkey`.
4. Sur GitHub, dans « Settings › Secrets and variables › Actions », ajoute :
   - `TAURI_SIGNING_PRIVATE_KEY` : le contenu de `ganis-mises-a-jour.key` ;
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : son mot de passe.

Tant que la clé publique est vide, GANIS propose seulement la page de téléchargement.

## À chaque version

1. Mets le même numéro dans `package.json`, `src-tauri/Cargo.toml` et `src-tauri/tauri.conf.json`, et ajoute les nouveautés (`src/lib/releaseNotes.ts`).
2. Attends que les tests réussissent, puis envoie une étiquette avec ce numéro, par exemple `v1.1.0`.
3. GitHub prépare un **brouillon** : les deux installateurs et `latest.json`. Rien n'est encore proposé.
4. Essaie l'installateur du brouillon, puis clique sur « Publish release ». Les GANIS installés voient alors la nouvelle version.

GANIS 1.0.0 n'a pas la mise à jour intégrée : il faut l'y remplacer une fois à la main.
