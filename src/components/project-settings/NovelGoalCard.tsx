import { useTranslation } from "react-i18next";
import { NumberStepper } from "@/components/common/NumberStepper";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { useStructureStore } from "@/stores/structureStore";

interface NovelGoalCardProps {
  projectId: string;
  cardClass: string;
  cardHeaderClass: string;
}

/**
 * Objectif du roman, en mots : réglé ici, suivi dans « Suivi de rédaction »
 * (Manuscrit). Vide ou 0 : aucun objectif.
 */
export function NovelGoalCard({ projectId, cardClass, cardHeaderClass }: NovelGoalCardProps) {
  const { t } = useTranslation("projectSettings");
  const { structure } = useProjectStructure(projectId);
  const setManuscriptGoal = useStructureStore((s) => s.setManuscriptGoal);
  const goal = structure?.manuscriptGoal ?? null;

  async function commit(value: number | null) {
    const next = value === null ? null : Math.max(0, Math.round(value)) || null;
    if (next === goal) return;
    try {
      await setManuscriptGoal(projectId, next);
    } catch (e) {
      notifyError(errorText(e), "projectSettings:novelGoal");
    }
  }

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("novelGoal.description")}>{t("novelGoal.title")}</TitleWithInfo>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3 px-6 py-6">
        <NumberStepper
          value={goal}
          min={0}
          step={1000}
          allowEmpty
          disabled={!structure}
          placeholder={t("novelGoal.none")}
          aria-label={t("novelGoal.title")}
          onChange={(value) => void commit(value)}
          valueClassName="w-28"
        />
        <span className="text-sm text-muted-foreground">{t("novelGoal.unit")}</span>
      </CardContent>
    </Card>
  );
}
