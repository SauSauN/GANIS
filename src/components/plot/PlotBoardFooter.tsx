import { useTranslation } from "react-i18next";
import { KindIcon } from "@/components/plot/KindIcon";
import type { PlotFilter } from "@/lib/plot";
import { cn } from "@/lib/utils";

interface PlotBoardFooterProps {
  /** Événements sans moment ni trame. */
  unplaced: number;
  filter: PlotFilter;
  onFilter: (filter: PlotFilter) => void;
  /** Événements écrits, sur `total`. */
  written: number;
  total: number;
}

/** Pied du plateau des trames : types de liens, événements à placer, avancement de l'écriture. */
export function PlotBoardFooter({ unplaced, filter, onFilter, written, total }: PlotBoardFooterProps) {
  const { t } = useTranslation("plot");
  return (
    <footer id="plot-board-info" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t bg-card/60 px-3 py-1.5 text-xs text-muted-foreground">
      {(["impact", "influence", "meeting"] as const).map((kind) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <KindIcon kind={kind} className="text-foreground" />
          {t(`kinds.${kind}.name`)}
        </span>
      ))}
      <span className="flex-1" />
      {unplaced > 0 && (
        <button
          type="button"
          aria-pressed={!!filter.unplaced}
          onClick={() => onFilter({ ...filter, unplaced: !filter.unplaced })}
          title={t("board.unplacedHint")}
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-full border px-2 hover:border-foreground/40",
            filter.unplaced ? "border-amber-500 bg-amber-500/15 text-foreground" : "border-amber-500/40",
          )}
        >
          <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
          {t("board.unplaced", { count: unplaced })}
        </button>
      )}
      <span className="inline-flex items-center gap-2" title={t("board.writtenHint")}>
        {t("board.written")}
        <span className="h-2 w-20 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-success" style={{ width: `${total ? Math.round((written / total) * 100) : 0}%` }} />
        </span>
        <span className="tabular-nums">
          {written} / {total}
        </span>
      </span>
    </footer>
  );
}
