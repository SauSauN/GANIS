# 0005 — Types TypeScript générés depuis Rust (ts-rs)

- État : acceptée (décembre 2026)
- Code : `src/types/generated/`, `npm run types`, `src-tauri/.cargo/config.toml`

## Contexte

Les types échangés entre le moteur Rust et l'interface étaient écrits deux
fois. Un champ renommé d'un côté cassait l'autre sans erreur de compilation.

## Décision

- `ts-rs` en dépendance de **développement** seulement :
  `#[cfg_attr(test, derive(ts_rs::TS), ts(export))]`. Le binaire livré n'en
  dépend pas.
- `cargo test` écrit les fichiers dans `src/types/generated/` (chemin fixé par
  `TS_RS_EXPORT_DIR`), mis en forme par Prettier ; `src/types/index.ts` les
  réexporte.
- La CI échoue si les fichiers générés diffèrent de ceux du dépôt.
- Les entiers `u64` sont exportés en `number` (`ts(type = "number")`) : JSON
  les transmet ainsi, pas en `bigint`.

## Conséquences

- Après un changement d'un type exporté : `npm run types`, et commiter le
  résultat.
- La migration est progressive : les types non encore annotés restent écrits
  à la main dans `src/types/index.ts`.

## Options écartées

- `specta` / `tauri-specta` : génère aussi les commandes, mais impose une
  refonte de l'enregistrement des commandes.
- Schéma JSON intermédiaire : une étape de plus sans gain.
