import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ListChecks, Scale, ShieldCheck, type LucideIcon } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { LoadingDots } from "@/components/common/LoadingDots";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { PageShell } from "@/components/workspace/views/PageShell";
import { runRules } from "@/lib/coherence/engine";
import { pruneDismissed } from "@/lib/coherence/settings";
import { COHERENCE_FAMILIES, SEVERITIES, type CoherenceFamily, type CoherenceSeverity } from "@/lib/coherence/types";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";
import { IssueItem } from "./IssueItem";
import { RuleSettings, RulesToggle } from "./RuleSettings";
import { UniverseRulesCard } from "./UniverseRulesCard";
import { useCoherenceAnalysis } from "./useCoherenceAnalysis";

interface CoherenceViewProps {
  project: Project;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

type Tab = "issues" | "universe" | "settings";
type LooseT = (key: string, options?: Record<string, unknown>) => string;

const TABS: Array<{ id: Tab; icon: LucideIcon }> = [
  { id: "issues", icon: ShieldCheck },
  { id: "universe", icon: Scale },
  { id: "settings", icon: ListChecks },
];

const select = "h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";

/**
 * Cohérence : les contradictions entre les fiches, leurs liens, le découpage
 * et la trame (voir `lib/coherence/`), et les règles de l'univers posées par
 * l'auteur. L'analyse tourne ici, sur les données déjà chargées, et se refait
 * dès qu'elles changent.
 *
 * Trois onglets :
 * - Signalements : filtres par gravité et par famille, puis les signalements
 *   rangés par famille ; chacun ouvre les éléments en cause et peut être ignoré ;
 * - Règles de l'univers : les lois du monde ;
 * - Réglages : les règles du moteur à appliquer ou non.
 */
export function CoherenceView({ project, feature, onOpenFeature }: CoherenceViewProps) {
  const { t } = useTranslation("coherence");
  const tAny = t as unknown as LooseT;
  const analysis = useCoherenceAnalysis(project.id);
  const { loading, failed, result, snapshot, settings, change } = analysis;

  // Signalements ignorés qui ne correspondent plus à rien : retirés du
  // document, une fois tout chargé (jamais sur des données incomplètes).
  // Toutes les règles comptent, même désactivées : réactivée, une règle
  // retrouve ce que l'auteur avait ignoré.
  const hasDismissed = settings.dismissed.length > 0;
  useEffect(() => {
    if (loading || failed || !hasDismissed) return;
    const live = new Set(runRules(snapshot).map((issue) => issue.id));
    change((s) => pruneDismissed(s, live));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, failed, hasDismissed, snapshot]);

  const [tab, setTab] = useState<Tab>("issues");
  const [severity, setSeverity] = useState<CoherenceSeverity | "">("");
  const [family, setFamily] = useState<CoherenceFamily | "">("");

  const active = result?.active ?? [];
  const visible = active.filter((i) => (!severity || i.severity === severity) && (!family || i.family === family));
  const byFamily = COHERENCE_FAMILIES.map((f) => ({ family: f, issues: visible.filter((i) => i.family === f) })).filter((g) => g.issues.length);

  return (
    <PageShell
      title={feature.label}
      toolbar={
        <>
          <div className={SEGMENTED_GROUP} role="tablist" aria-label={feature.label}>
            {TABS.map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`coherence-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="coherence-panel"
                onClick={() => setTab(id)}
                className={cn(SEGMENTED_ITEM, tab === id && SEGMENTED_ON)}
              >
                <Icon aria-hidden="true" />
                {t(`tabs.${id}`)}
              </button>
            ))}
          </div>
          {!loading && tab === "issues" && (
            <>
              <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">{t("filters.severity")}</span>
                <select value={severity} onChange={(e) => setSeverity(e.target.value as CoherenceSeverity | "")} className={cn(select, "w-40")}>
                  <option value="">{t("filters.all")}</option>
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {t(`severity.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">{t("filters.family")}</span>
                <select value={family} onChange={(e) => setFamily(e.target.value as CoherenceFamily | "")} className={cn(select, "w-44")}>
                  <option value="">{t("filters.all")}</option>
                  {COHERENCE_FAMILIES.map((f) => (
                    <option key={f} value={f}>
                      {tAny(`family.${f}`)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {!loading && tab === "settings" && <RulesToggle analysis={analysis} />}
        </>
      }
    >
      <div id="coherence-panel" role="tabpanel" aria-labelledby={`coherence-tab-${tab}`} className="space-y-6">
        {failed && <p className="rounded-lg border border-warning/40 px-4 py-3 text-sm text-warning">{t("loadFailed")}</p>}

        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoadingDots className="size-4" aria-hidden="true" />
            {t("analysing")}
          </p>
        ) : tab === "universe" ? (
          <UniverseRulesCard analysis={analysis} />
        ) : tab === "settings" ? (
          <RuleSettings analysis={analysis} />
        ) : (
          <>

            {/* L'explication de l'onglet, derrière un « i », au-dessus des signalements. */}
            <InfoTip className="-mt-[27px] size-7">{t("hint")}</InfoTip>

            {byFamily.length === 0 ? (
              <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                {active.length ? t("noneFiltered") : t("none")}
              </p>
            ) : (
              byFamily.map((group) => (
                <section key={group.family} className="space-y-2">
                  <h2 className="text-sm font-semibold">
                    {tAny(`family.${group.family}`)} <span className="font-normal text-muted-foreground tabular-nums">({group.issues.length})</span>
                  </h2>
                  <ul className="space-y-2">
                    {group.issues.map((issue) => (
                      <IssueItem key={issue.id} issue={issue} dismissed={false} analysis={analysis} onOpenFeature={onOpenFeature} />
                    ))}
                  </ul>
                </section>
              ))
            )}

          </>
        )}
      </div>
    </PageShell>
  );
}
