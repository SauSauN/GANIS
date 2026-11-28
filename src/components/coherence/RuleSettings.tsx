import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { RULES } from "@/lib/coherence/rules";
import { setRuleEnabled } from "@/lib/coherence/settings";
import { COHERENCE_FAMILIES, type CoherenceIssue } from "@/lib/coherence/types";
import { cn } from "@/lib/utils";
import type { useCoherenceAnalysis } from "./useCoherenceAnalysis";

type Analysis = ReturnType<typeof useCoherenceAnalysis>;
type LooseT = (key: string, options?: Record<string, unknown>) => string;

const KNOWN = new Set(RULES.map((rule) => rule.id));

/**
 * Règle du moteur d'un signalement : les repères du plateau (`plot.*`)
 * viennent tous de « Repères de la trame », chaque infraction à une règle de
 * l'univers (`universe.*`) de « Règles de l'univers ».
 */
function ruleOf(issue: CoherenceIssue): string {
  if (KNOWN.has(issue.rule)) return issue.rule;
  if (issue.rule.startsWith("universe.")) return "universe.rules";
  return issue.rule.startsWith("plot.") ? "plot.board" : issue.rule;
}

/**
 * Bouton de la barre du haut de l'onglet Réglages : « Tout activer » dès
 * qu'une règle est décochée, sinon « Tout désactiver ».
 */
export function RulesToggle({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation("coherence");
  const { settings, change } = analysis;
  const someOff = settings.disabledRules.length > 0;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="ml-auto shrink-0"
      onClick={() => change((s) => ({ ...s, disabledRules: someOff ? [] : RULES.map((rule) => rule.id) }))}
    >
      {someOff ? t("settings.enableAll") : t("settings.disableAll")}
    </Button>
  );
}

/**
 * Réglages des règles : chaque règle du moteur, rangée par famille, avec le
 * nombre de signalements qu'elle donne en ce moment. Décochée, elle ne
 * s'applique plus au projet.
 */
export function RuleSettings({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation("coherence");
  const tAny = t as unknown as LooseT;
  const { settings, change, result } = analysis;
  const disabled = new Set(settings.disabledRules);

  const counts = new Map<string, number>();
  for (const issue of result?.active ?? []) counts.set(ruleOf(issue), (counts.get(ruleOf(issue)) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t("actions.rulesHint")}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {COHERENCE_FAMILIES.map((family) => {
          const rules = RULES.filter((rule) => rule.family === family);
          if (!rules.length) return null;
          return (
            <section key={family} className="rounded-xl border bg-card px-4 py-3" aria-label={tAny(`family.${family}`)}>
              <h3 className="mb-2 text-sm font-semibold">{tAny(`family.${family}`)}</h3>
              <ul className="space-y-1">
                {rules.map((rule) => {
                  const on = !disabled.has(rule.id);
                  const count = counts.get(rule.id) ?? 0;
                  return (
                    <li key={rule.id}>
                      <label className={cn("flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/40", !on && "text-muted-foreground")}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => change((s) => setRuleEnabled(s, rule.id, e.target.checked))}
                          className="size-4 accent-primary"
                        />
                        <span className="min-w-0 flex-1">{tAny(`rules.${rule.id}.name`)}</span>
                        {on && count > 0 && (
                          <span
                            className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground"
                            title={t("settings.current", { count })}
                          >
                            {count}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
