# Décisions d'architecture (ADR)

Chaque fichier explique une décision qui ne se lit pas dans le code : le
contexte, ce qui a été choisi, ce qui a été écarté, et ce que cela implique.
Une décision remplacée n'est pas effacée : elle passe à « Remplacée par … ».

| N° | Décision | État |
| --- | --- | --- |
| [0001](0001-avis-de-securite-ignores.md) | Deux avis de sécurité Rust ignorés dans l'audit | Acceptée |
| [0002](0002-copies-de-securite-chiffrees-locales.md) | Copies de sécurité locales, chiffrées et vérifiées | Acceptée |
| [0003](0003-copie-avant-migration.md) | Copie de la base avant chaque migration | Acceptée |
| [0004](0004-expiration-de-session-par-le-moteur.md) | Fermeture de la session inactive par le moteur | Acceptée |
| [0005](0005-types-generes-ts-rs.md) | Types TypeScript générés depuis Rust (ts-rs) | Acceptée |
| [0006](0006-restauration-et-reglages-des-copies.md) | Restauration des copies et réglages par ordinateur | Acceptée |
| [0007](0007-copies-et-perte-d-app-db.md) | Copies d'`app.db` et alerte en cas de perte | Acceptée |
| [0008](0008-copies-externes-et-ganix-protege.md) | Copies externes et `.ganix` protégé par mot de passe | Acceptée |

Modèle : copier un fichier existant, garder les rubriques Contexte, Décision,
Conséquences, Options écartées.
