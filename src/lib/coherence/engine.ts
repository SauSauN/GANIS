import { buildContext } from "./context";
import { RULES } from "./rules";
import { SEVERITIES, COHERENCE_FAMILIES, type CoherenceIssue, type CoherenceRule, type CoherenceSettings, type CoherenceSnapshot } from "./types";

export type { CoherenceSettings } from "./types";

/*
 * Exécution du moteur : chaque règle active passe sur l'instantané, les
 * signalements reçoivent une clé stable, les doublons sont retirés, puis ils
 * sont rangés (gravité, famille, règle).
 */

export const EMPTY_SETTINGS: CoherenceSettings = { version: 1, dismissed: [], disabledRules: [], facts: {}, universeRules: [] };

/** Clé stable d'un signalement : la règle et les éléments en cause (dans un ordre fixe). */
export function issueKey(rule: string, targets: CoherenceIssue["targets"]): string {
  return `${rule}|${targets
    .map((t) => `${t.kind}:${t.id}`)
    .sort()
    .join(",")}`;
}

export function runRules(snapshot: CoherenceSnapshot, rules: CoherenceRule[] = RULES, disabled: ReadonlySet<string> = new Set()): CoherenceIssue[] {
  const ctx = buildContext(snapshot);
  const seen = new Set<string>();
  const issues: CoherenceIssue[] = [];

  for (const rule of rules) {
    if (disabled.has(rule.id)) continue;
    for (const draft of rule.check(ctx)) {
      const id = issueKey(draft.rule ?? rule.id, draft.targets);
      if (seen.has(id)) continue;
      seen.add(id);
      issues.push({
        id,
        rule: draft.rule ?? rule.id,
        family: rule.family,
        severity: draft.severity ?? rule.severity,
        message: draft.message ?? `coherence:rules.${rule.id}.message`,
        params: draft.params ?? {},
        targets: draft.targets,
      });
    }
  }

  const rank = <T>(list: readonly T[], value: T) => list.indexOf(value);
  return issues.sort(
    (a, b) =>
      rank(SEVERITIES, a.severity) - rank(SEVERITIES, b.severity) ||
      rank(COHERENCE_FAMILIES, a.family) - rank(COHERENCE_FAMILIES, b.family) ||
      a.rule.localeCompare(b.rule),
  );
}

/** Analyse complète : signalements à montrer et signalements ignorés par l'auteur. */
export function runCoherence(snapshot: CoherenceSnapshot, settings: CoherenceSettings = EMPTY_SETTINGS) {
  const issues = runRules(snapshot, RULES, new Set(settings.disabledRules));
  const dismissed = new Set(settings.dismissed);
  return {
    active: issues.filter((issue) => !dismissed.has(issue.id)),
    dismissed: issues.filter((issue) => dismissed.has(issue.id)),
  };
}
