import { useTranslation } from "react-i18next";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { restore } from "@/lib/coherence/settings";
import { useCoherenceAnalysis } from "./useCoherenceAnalysis";

type LooseT = (key: string, options?: Record<string, unknown>) => string;

/**
 * Signalements de cohérence ignorés, dans la Corbeille du projet : même
 * liste que les éléments supprimés, avec « Restaurer » pour les faire
 * revenir dans l'écran Cohérence. Ce ne sont pas des données supprimées :
 * rien à supprimer définitivement, et vider la corbeille ne les touche pas.
 */
export function CoherenceTrashSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation("coherence");
  const tAny = t as unknown as LooseT;
  const analysis = useCoherenceAnalysis(projectId);
  const dismissed = analysis.result?.dismissed ?? [];

  if (analysis.loading || dismissed.length === 0) return null;

  return (
    <section className="mt-8 space-y-3" aria-labelledby="coherence-trash-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="coherence-trash-title" className="text-sm font-semibold">
            {t("trash.title")} <span className="font-normal text-muted-foreground tabular-nums">({dismissed.length})</span>
          </h2>
          <p className="text-xs text-muted-foreground">{t("trash.hint")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => analysis.change((s) => ({ ...s, dismissed: [] }))}>
          <RotateCcw className="mr-1.5 size-3.5" />
          {t("trash.restoreAll")}
        </Button>
      </div>
      <ul className="divide-y rounded-xl border bg-card shadow-sm">
        {dismissed.map((issue) => (
          <li key={issue.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-medium">{tAny(issue.message, issue.params)}</p>
              <p className="text-xs text-muted-foreground">
                {t("trash.kind")} · {tAny(`family.${issue.family}`)} · {t(`severity.${issue.severity}`)}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => analysis.change((s) => restore(s, issue.id))}>
              <RotateCcw className="mr-1.5 size-3.5" />
              {t("trash.restore")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
