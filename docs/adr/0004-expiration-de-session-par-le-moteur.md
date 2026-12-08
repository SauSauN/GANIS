# 0004 — Fermeture de la session inactive par le moteur

- État : acceptée (décembre 2026)
- Code : `state::IdleClock`, `auth_service::expire_idle_session`,
  `commands::auth::session_touch`, `components/layout/IdleLock.tsx`

## Contexte

Le verrouillage après inactivité n'existait que dans l'interface. Une
interface figée, plantée ou modifiée laissait la clé du compte en mémoire
dans le moteur indéfiniment.

## Décision

- L'interface signale l'activité (`session_touch`, limité en fréquence) et
  règle le délai (`set_session_idle_limit`, 0 = jamais, 24 h au plus).
- Le moteur vérifie toutes les 20 s : au-delà du délai **plus une marge
  d'une minute**, il ferme la session (clé effacée, connexions aux projets
  fermées, copie des projets ouverts) et émet un évènement.
- La marge laisse l'interface verrouiller d'abord, en enregistrant les
  modifications en attente.

## Conséquences

- Le moteur reste sûr même si l'interface ne coopère pas.
- Une modification non enregistrée peut être perdue si l'interface est
  bloquée au-delà du délai et de la marge : c'est voulu.

## Options écartées

- Expiration côté interface seulement : ne protège pas la clé.
- Jeton de session à durée fixe : coupe un utilisateur actif.
