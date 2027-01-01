import { useTranslation } from "react-i18next";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CircleHelp,
  Drama,
  EyeOff,
  Flag,
  Info,
  Link2,
  ListTree,
  MapPinned,
  Network,
  Package,
  PawPrint,
  Undo2,
  UserRound,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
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
import { readStored, writeStored } from "@/lib/storage";
import { loose } from "@/i18n/loose";

type Analysis = ReturnType<typeof useCoherenceAnalysis>;

export const SEVERITY_STYLE: Record<CoherenceSeverity, { icon: LucideIcon; className: string }> = {
  error: { icon: AlertOctagon, className: "text-destructive" },
  warning: { icon: AlertTriangle, className: "text-warning" },
  info: { icon: Info, className: "text-muted-foreground" },
};

/** Icône de chaque sorte d'élément concerné (lien « Éléments concernés »). */
const TARGET_ICONS: Partial<Record<CoherenceTarget["kind"], LucideIcon>> = {
  character: UserRound,
  location: MapPinned,
  item: Package,
  species: PawPrint,
  faction: Flag,
  people: Drama,
  magic: Zap,
  node: ListTree,
  event: CalendarDays,
  lane: Waypoints,
  plotLink: Link2,
  mystery: CircleHelp,
};

/** Ouvre l'élément montré par un signalement (fiche, scène, plateau, relations). */
export function useOpenTarget(onOpenFeature: (featureId: string) => void) {
  const requestFocus = usePlotStore((s) => s.requestFocus);
  const requestLane = usePlotStore((s) => s.requestLane);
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
        requestLane(target.id);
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
    if (readStored(TRASH_NOTICE_KEY) === "1") return;
    writeStored(TRASH_NOTICE_KEY, "1");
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

/**
 * Un signalement, en carte : gravité et « Ignorer » en haut, le nom de la
 * règle en titre, l'explication, puis (sous un trait) les éléments concernés,
 * chacun un lien qui l'ouvre.
 */
export function IssueItem({ issue, dismissed, analysis, onOpenFeature, self, compact }: IssueItemProps) {
  const { t, i18n } = useTranslation("coherence");
  const { t: tPlot } = useTranslation("plot");
  // Clés composées à l'exécution (règle, repère de la trame) : hors du typage des clés.
  const tAny = loose(t);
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
  // Titre : le nom de la règle (« Magie que personne ne maîtrise »), s'il existe.
  const title = [issue.message.endsWith(".message") ? issue.message.replace(/\.message$/, ".name") : "", `coherence:rules.${issue.family}.${issue.rule}.name`]
    .filter((key) => key && i18n.exists(key))
    .map((key) => tAny(key))[0];
  const link =
    "inline-flex max-w-full items-center gap-1.5 rounded-sm text-sm hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

  return (
    <li className={cn("rounded-xl border bg-card", compact ? "px-4 py-3" : "px-5 py-4", dismissed && "opacity-70")}>
      {/* En haut : la gravité à gauche, « Ignorer » (ou « Signaler à nouveau ») à droite. */}
      <div className="flex items-center gap-3">
        <p className={cn("flex min-w-0 flex-1 items-center gap-1.5 text-xs font-medium", style.className)} title={t(`severityHint.${issue.severity}`)}>
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          {t(`severity.${issue.severity}`)}
        </p>
        {dismissed ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="-my-1 shrink-0 text-muted-foreground"
            onClick={() => analysis.change((s) => restore(s, issue.id))}
          >
            <Undo2 aria-hidden="true" />
            {t("actions.restore")}
          </Button>
        ) : (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="-my-1 shrink-0 text-muted-foreground"
            title={t("actions.dismissHint")}
            onClick={() => {
              analysis.change((s) => dismiss(s, issue.id));
              noticeTrashOnce(t("trash.firstNotice"), t("trash.open"), () => onOpenFeature("trash"));
            }}
          >
            <EyeOff aria-hidden="true" />
            {t("actions.dismiss")}
          </Button>
        )}
      </div>

      {/* Le nom de la règle en titre, puis l'explication. */}
      <div className={cn("space-y-1", compact ? "mt-2" : "mt-3")}>
        {title && <p className="font-semibold">{title}</p>}
        <p className="text-sm leading-6 text-muted-foreground">{tAny(issue.message, issue.params)}</p>
        {note && <p className="text-xs text-muted-foreground italic">{note}</p>}
      </div>

      {/* Sous un trait : les éléments concernés, chacun un lien qui l'ouvre. */}
      {(chips.length > 0 || relation || plotOnly) && (
        <div className={cn("border-t", compact ? "mt-3 pt-2.5" : "mt-4 pt-3")}>
          <p className="text-xs text-muted-foreground">{t("targets")}</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
            {chips.map(({ target, label }) => {
              const KindIcon = TARGET_ICONS[target.kind] ?? Info;
              return (
                <button key={`${target.kind}:${target.id}`} type="button" onClick={() => open(target)} title={t("actions.open")} className={link}>
                  <KindIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                  <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              );
            })}
            {relation && (
              <button type="button" onClick={() => open(relation)} className={link}>
                <Network className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {t("actions.openRelations")}
                <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
            {plotOnly && (
              <button type="button" onClick={() => onOpenFeature("plot.board")} className={link}>
                <Waypoints className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {t("actions.openPlot")}
                <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
