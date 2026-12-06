import { useTranslation } from "react-i18next";
import { AlertOctagon, AlertTriangle, Info, Network, Trash2, Undo2, Waypoints, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { characterTabId, fullName } from "@/lib/characters";
import { dismiss, restore } from "@/lib/coherence/settings";
import type { CoherenceIssue, CoherenceSeverity, CoherenceTarget } from "@/lib/coherence/types";
import { locationTabId } from "@/lib/locations";
import { structureNodeTabId } from "@/lib/structure";
import { worldTabId } from "@/lib/world";
import { cn } from "@/lib/utils";
import { usePlotStore } from "@/stores/plotStore";
import { toast } from "@/stores/toastStore";
import type { useCoherenceAnalysis } from "./useCoherenceAnalysis";

type Analysis = ReturnType<typeof useCoherenceAnalysis>;

export const SEVERITY_STYLE: Record<CoherenceSeverity, { icon: LucideIcon; className: string }> = {
  error: { icon: AlertOctagon, className: "text-destructive" },
  warning: { icon: AlertTriangle, className: "text-warning" },
  info: { icon: Info, className: "text-muted-foreground" },
};

/** Ouvre l'élément montré par un signalement (fiche, scène, plateau, relations). */
export function useOpenTarget(onOpenFeature: (featureId: string) => void) {
  const requestFocus = usePlotStore((s) => s.requestFocus);
  const select = usePlotStore((s) => s.select);
  return (target: CoherenceTarget) => {
    const plot = usePlotStore.getState().data;
    switch (target.kind) {
      case "character":
        return onOpenFeature(characterTabId(target.id));
      case "location":
        return onOpenFeature(locationTabId(target.id));
      case "item":
      case "species":
      case "faction":
      case "people":
      case "magic":
        return onOpenFeature(worldTabId(target.kind, target.id));
      case "node":
        return onOpenFeature(structureNodeTabId(target.id));
      case "event":
        requestFocus(target.id);
        return onOpenFeature("plot.board");
      case "lane":
        select({ type: "lane", id: target.id });
        return onOpenFeature("plot.board");
      case "plotLink":
        select({ type: "link", id: target.id });
        return onOpenFeature("plot.board");
      case "mystery": {
        // Pas d'écran propre aux mystères : l'événement de la révélation, sinon celui du premier indice.
        const mystery = plot?.mysteries.find((m) => m.id === target.id);
        const eventId = mystery?.payoffEventId ?? plot?.clues.find((c) => c.mysteryId === target.id && c.eventId)?.eventId ?? null;
        if (eventId && plot?.events.some((e) => e.id === eventId)) requestFocus(eventId);
        return onOpenFeature("plot.board");
      }
      case "relation":
        return onOpenFeature("characters.relations");
      case "universeRule":
        return onOpenFeature("plot.coherence");
      default:
        return onOpenFeature("plot.board");
    }
  };
}

/** Nom affiché d'un élément montré par un signalement (`null` : pas de bouton pour lui). */
export function targetLabel(analysis: Analysis, target: CoherenceTarget, untitled: string): string | null {
  switch (target.kind) {
    case "character": {
      const c = analysis.characters.find((x) => x.id === target.id);
      return c ? fullName(c) || untitled : null;
    }
    case "location":
      return analysis.locations.find((x) => x.id === target.id)?.name || null;
    case "item":
    case "species":
    case "faction":
    case "people":
    case "magic":
      return analysis.world[target.kind].find((x) => x.id === target.id)?.name || null;
    case "node":
      return analysis.snapshot.nodeLabel(target.id) || null;
    case "event":
      return analysis.plot?.events.find((e) => e.id === target.id)?.title.trim() || untitled;
    case "lane":
      return analysis.plot?.lanes.find((l) => l.id === target.id)?.name.trim() || null;
    case "mystery": {
      const mystery = analysis.plot?.mysteries.find((m) => m.id === target.id);
      return mystery ? mystery.question.trim() || untitled : null;
    }
    case "plotLink": {
      const plot = analysis.plot;
      const link = plot?.links.find((l) => l.id === target.id);
      if (!plot || !link) return null;
      const title = (id: string) => plot.events.find((e) => e.id === id)?.title.trim() || untitled;
      return link.label.trim() || `${title(link.from)} → ${title(link.to)}`;
    }
    default:
      return null;
  }
}

const TRASH_NOTICE_KEY = "ganis.coherence.trashNoticeSeen";

/**
 * La première fois qu'un signalement est ignoré, dire où il est parti (la
 * corbeille du projet). Retenu pour cet utilisateur sur cet ordinateur ;
 * sans stockage, le message revient simplement à la séance suivante.
 */
function noticeTrashOnce(message: string, openLabel: string, openTrash: () => void) {
  try {
    if (localStorage.getItem(TRASH_NOTICE_KEY) === "1") return;
    localStorage.setItem(TRASH_NOTICE_KEY, "1");
  } catch {
    // Pas de stockage : on prévient quand même.
  }
  toast({ message, action: { label: openLabel, run: openTrash } });
}

interface IssueItemProps {
  issue: CoherenceIssue;
  dismissed: boolean;
  analysis: Analysis;
  onOpenFeature: (featureId: string) => void;
  /** Élément à ne pas proposer d'ouvrir (la fiche où l'on se trouve). */
  self?: CoherenceTarget;
  compact?: boolean;
}

export function IssueItem({ issue, dismissed, analysis, onOpenFeature, self, compact }: IssueItemProps) {
  const { t } = useTranslation("coherence");
  const { t: tPlot } = useTranslation("plot");
  // Clés composées à l'exécution (règle, repère de la trame) : hors du typage des clés.
  const tAny = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const open = useOpenTarget(onOpenFeature);
  const untitled = tPlot("untitled");

  const style = SEVERITY_STYLE[issue.severity];
  const Icon = style.icon;
  const chips = issue.targets
    .filter((target) => !(self && target.kind === self.kind && target.id === self.id))
    .map((target) => ({ target, label: targetLabel(analysis, target, untitled) }))
    .filter((chip): chip is { target: CoherenceTarget; label: string } => chip.label !== null);
  const relation = issue.targets.find((target) => target.kind === "relation");
  const plotOnly = !chips.length && !relation && issue.family === "plot";
  const note = typeof issue.params.note === "string" ? issue.params.note : "";

  return (
    <li className={cn("flex gap-3 rounded-xl border bg-card", compact ? "px-3 py-2" : "px-4 py-3", dismissed && "opacity-70")}>
      <div className="min-w-0 flex-1 space-y-2">
        {/* L'icône et la gravité sur leur propre ligne, au-dessus du texte. */}
        <div className="space-y-0.5">
          <p className={cn("flex items-center gap-1.5 text-xs font-medium", style.className)} title={t(`severityHint.${issue.severity}`)}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {t(`severity.${issue.severity}`)}
          </p>
          <p className="text-sm leading-6">{tAny(issue.message, issue.params)}</p>
        </div>
        {note && <p className="text-xs italic text-muted-foreground">{note}</p>}
        {(chips.length > 0 || relation || plotOnly) && (
          <div className="flex flex-wrap gap-1.5">
            {chips.map(({ target, label }) => (
              <Button key={`${target.kind}:${target.id}`} type="button" size="xs" variant="outline" onClick={() => open(target)} title={t("actions.open")}>
                {label}
              </Button>
            ))}
            {relation && (
              <Button type="button" size="xs" variant="ghost" onClick={() => open(relation)}>
                <Network aria-hidden="true" />
                {t("actions.openRelations")}
              </Button>
            )}
            {plotOnly && (
              <Button type="button" size="xs" variant="ghost" onClick={() => onOpenFeature("plot.board")}>
                <Waypoints aria-hidden="true" />
                {t("actions.openPlot")}
              </Button>
            )}
          </div>
        )}
      </div>
      {dismissed ? (
        <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => analysis.change((s) => restore(s, issue.id))}>
          <Undo2 aria-hidden="true" />
          {t("actions.restore")}
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="shrink-0"
          title={t("actions.dismissHint")}
          onClick={() => {
            analysis.change((s) => dismiss(s, issue.id));
            noticeTrashOnce(t("trash.firstNotice"), t("trash.open"), () => onOpenFeature("trash"));
          }}
        >
          <Trash2 aria-hidden="true" />
          {t("actions.dismiss")}
        </Button>
      )}
    </li>
  );
}
