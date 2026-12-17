import { NumberStepper } from "@/components/common/NumberStepper";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Film, Tv } from "lucide-react";
import { SheetReading } from "@/components/common/SheetReading";
import { useInspectorSlot } from "@/components/ui/inspectorSlot";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { goalPercent } from "@/lib/novel";
import { episodeFieldsOf, episodeStatusOf, formatMinutes, isOverdue } from "@/lib/series";
import { cn } from "@/lib/utils";
import { useStructureStore } from "@/stores/structureStore";
import { EPISODE_STATUSES, type EpisodeFields, type StructureNode } from "@/types";
import { fieldClass as sharedField } from "@/components/ui/field";

const input = sharedField("md");

interface EpisodeCardProps {
  projectId: string;
  node: StructureNode;
  /** Scènes de l'épisode, celles qui sont écrites, et la durée estimée (minutes). */
  scenes: number;
  writtenScenes: number;
  minutes: number;
  /**
   * Séquence d'un film : seuls le statut, les scènes écrites et la durée
   * estimée s'y suivent (logline, durée visée et scénariste sont ceux du
   * film entier, dans le Suivi du film).
   */
  film?: boolean;
}

/**
 * Fiche d'un épisode de série : logline, durée visée, statut d'écriture et
 * scénariste ; pour la séquence d'un film, son statut et sa durée estimée.
 * Chaque changement est enregistré aussitôt.
 */
export function EpisodeCard({ projectId, node, scenes, writtenScenes, minutes, film = false }: EpisodeCardProps) {
  const { t } = useTranslation(["series", "common"]);
  const [open, setOpen] = useCollapsible(film ? "ganis.nodeSheet.filmSequence.collapsed" : "ganis.nodeSheet.seriesEpisode.collapsed");
  const applyNode = useStructureStore((s) => s.applyNode);
  const [logline, setLogline] = useState(node.logline);
  const [writer, setWriter] = useState(node.writer);
  const [goal, setGoal] = useState(node.runtimeGoal ? String(node.runtimeGoal) : "");

  useEffect(() => setLogline(node.logline), [node.logline]);
  useEffect(() => setWriter(node.writer), [node.writer]);
  useEffect(() => setGoal(node.runtimeGoal ? String(node.runtimeGoal) : ""), [node.runtimeGoal]);

  const fields: EpisodeFields = episodeFieldsOf(node);

  async function save(changes: Partial<EpisodeFields>) {
    try {
      applyNode(
        projectId,
        await api.setSeriesEpisode(projectId, node.id, {
          ...fields,
          ...changes,
        }),
      );
    } catch (e) {
      notifyError(errorText(e), "series:episode");
    }
  }

  function commitGoal(text = goal) {
    const value = text.trim() === "" ? null : Number.parseInt(text, 10);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setGoal(node.runtimeGoal ? String(node.runtimeGoal) : "");
      return;
    }
    if ((value || null) !== node.runtimeGoal) void save({ runtimeGoal: value || null });
  }

  const status = episodeStatusOf(node);
  const percent = goalPercent(minutes, node.runtimeGoal);
  const duration = formatMinutes(minutes, {
    lessThanOne: t("duration.lessThanOne"),
    minutes: (n) => t("duration.minutes", { count: n }),
    hours: (h, m) => t("duration.hours", { hours: h, minutes: m }),
  });

  // Second affichage (fiche avec inspecteur) : le sous-onglet montre la lecture ;
  // « Modifier » ouvre les champs dans l'inspecteur (chaque choix s'enregistre aussitôt).
  const slot = useInspectorSlot();
  const inDock = slot !== null;
  const [editing, setEditing] = useState(false);
  const edit = () => {
    setEditing(true);
    slot?.open();
  };

  const form = (
    <div className="space-y-5">
      {film ? (
        !inDock && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t("episode.estimated")}</p>
            <p className="text-lg font-semibold tabular-nums">{duration}</p>
          </div>
        )
      ) : (
        <>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t("episode.logline")}</span>
            <textarea
              rows={2}
              value={logline}
              placeholder={t("episode.loglinePlaceholder")}
              onChange={(e) => setLogline(e.target.value)}
              onBlur={() => logline !== node.logline && void save({ logline })}
              className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>

          <div className={inDock ? "grid gap-4" : "grid gap-4 sm:grid-cols-3"}>
            {!inDock && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("episode.estimated")}</p>
                <p className="flex h-9 items-center text-lg font-semibold tabular-nums">
                  {node.runtimeGoal ? t("episode.ofGoal", { duration, goal: node.runtimeGoal }) : duration}
                </p>
                {percent !== null && <ProgressBar percent={percent} />}
              </div>
            )}
            <label className="space-y-1.5">
              <span className="block text-sm font-medium">{t("episode.runtimeGoal")}</span>
              <NumberStepper
                value={node.runtimeGoal ?? null}
                min={0}
                step={5}
                allowEmpty
                placeholder={t("episode.runtimeGoalPlaceholder")}
                aria-label={t("episode.runtimeGoal")}
                onChange={(value) => {
                  const text = value === null ? "" : String(Math.round(value));
                  setGoal(text);
                  commitGoal(text);
                }}
                valueClassName="w-16"
              />
            </label>
            <label className="space-y-1.5">
              <span className="block text-sm font-medium">{t("episode.writer")}</span>
              <input
                value={writer}
                maxLength={300}
                placeholder={t("episode.writerPlaceholder")}
                onChange={(e) => setWriter(e.target.value)}
                onBlur={() => writer.trim() !== node.writer && void save({ writer })}
                onKeyDown={(e) => e.key === "Enter" && writer.trim() !== node.writer && void save({ writer })}
                className={input}
              />
            </label>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-end gap-4">
        {!inDock && <p className="text-sm text-muted-foreground">{t("episode.scenes", { written: writtenScenes, count: scenes })}</p>}
        {!film && (
          <label className={inDock ? "w-full space-y-1.5" : "ml-auto space-y-1.5"}>
            <span className="block text-sm font-medium">{t("episode.dueDate")}</span>
            <input
              type="date"
              value={node.dueDate ?? ""}
              onChange={(e) => (e.target.value || null) !== (node.dueDate ?? null) && void save({ dueDate: e.target.value || null })}
              className={cn(input, !inDock && "w-44", isOverdue(node) && "border-destructive text-destructive")}
              aria-describedby={isOverdue(node) ? `due-${node.id}` : undefined}
            />
            {isOverdue(node) && (
              <span id={`due-${node.id}`} className="block text-xs text-destructive">
                {t("episode.overdue")}
              </span>
            )}
          </label>
        )}
      </div>

      <label className="block space-y-1.5">
        <span className="block text-sm font-medium">{t("episode.status")}</span>
        <select
          id={`episode-status-${node.id}`}
          value={status}
          onChange={(e) => e.target.value !== status && void save({ episodeStatus: e.target.value as EpisodeFields["episodeStatus"] })}
          className={input}
        >
          {EPISODE_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`status.${value}`)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  const reading = (
    <SheetReading
      rows={[
        {
          key: "estimated",
          label: t("episode.estimated"),
          value: node.runtimeGoal ? `${t("episode.ofGoal", { duration, goal: node.runtimeGoal })}${percent !== null ? ` (${percent} %)` : ""}` : duration,
        },
        { key: "scenes", label: t("progress.scenesWritten"), value: `${writtenScenes} / ${scenes}` },
        { key: "status", label: t("episode.status"), value: t(`status.${status}`) },
        ...(!film && node.writer ? [{ key: "writer", label: t("episode.writer"), value: node.writer }] : []),
        ...(!film && node.dueDate
          ? [
              {
                key: "due",
                label: t("episode.dueDate"),
                value: new Date(`${node.dueDate}T00:00`).toLocaleDateString() + (isOverdue(node) ? ` · ${t("episode.overdue")}` : ""),
              },
            ]
          : []),
        ...(!film && node.logline ? [{ key: "logline", label: t("episode.logline"), value: node.logline, kind: "long" as const }] : []),
      ]}
      onEdit={edit}
    />
  );

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={film ? Film : Tv}
      title={film ? t("sequence.title") : t("episode.title")}
      description={film ? t("sequence.description") : t("episode.description")}
    >
      {inDock ? reading : form}
      {inDock && editing && slot.element && createPortal(<div className="px-4 py-4">{form}</div>, slot.element)}
    </CollapsibleCard>
  );
}
