import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, GitMerge, Repeat2, Unlink, Waypoints, X } from "lucide-react";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInspectorSave } from "@/components/ui/inspectorSlot";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import {
  attachToNode,
  eventOf,
  eventsOfNode,
  eventsRetoldIn,
  laneOf,
  momentNumber,
  moveInScene,
  planOrder,
  STATUS_COLORS,
  visibleLanes,
  type PlotEvent,
} from "@/lib/plot";
import { cn } from "@/lib/utils";
import { usePlotStore, useProjectPlot } from "@/stores/plotStore";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";
import { readStored, writeStored } from "@/lib/storage";

interface SceneEventsCardProps {
  projectId: string;
  nodeId: string;
  /** Nom de l'élément (« Chapitre 3 — Le départ »). */
  name: string;
  onOpenFeature: (featureId: string) => void;
}

/**
 * « Dans la trame » sur la fiche d'un élément du découpage : la scène
 * contient ses événements. On les voit dans l'ordre de la scène (celui de
 * la lecture), on les réordonne, on relie un événement existant, et l'on
 * voit ceux qui y sont racontés à nouveau. Un événement se crée dans la
 * trame (plateau), pas ici : une seule façon de créer, à un seul endroit.
 */
/** Conseil « reliez plutôt aux scènes » fermé une fois pour toutes. */
const PREFER_SCENES_KEY = "ganis.sheet.plot.preferScenesClosed";

export function SceneEventsCard({ projectId, nodeId, name, onOpenFeature }: SceneEventsCardProps) {
  const { t } = useTranslation(["plot", "common"]);
  const [open, setOpen] = useCollapsible("ganis.sheet.plot.node.collapsed");
  const { data } = useProjectPlot(projectId);
  const { structure } = useProjectStructure(projectId);
  const mutate = usePlotStore((s) => s.mutate);
  const requestFocus = usePlotStore((s) => s.requestFocus);
  const [mode, setMode] = useState<"link" | null>(null);
  /** Événements cochés à relier. */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [retold, setRetold] = useState(false);
  /** Conseil « reliez plutôt aux scènes » fermé par sa croix : il ne revient plus. */
  const [tipClosed, setTipClosed] = useState(() => {
    try {
      return readStored(PREFER_SCENES_KEY) === "1";
    } catch {
      return false;
    }
  });
  function closeTip() {
    setTipClosed(true);
    try {
      writeStored(PREFER_SCENES_KEY, "1");
    } catch {
      // Stockage indisponible : fermé pour cette fois seulement.
    }
  }
  // Dans l'inspecteur : « Enregistrer » de la fiche relie les événements cochés (pas de boutons ici).
  const inPanel = useInspectorSave(mode === "link", () => linkHere(), false);

  // Déplacement d'un événement : on le suit des yeux (voir useMoveAnimation).
  const { ref: listRef, capture } = useMoveAnimation<HTMLOListElement>(
    data
      ? eventsOfNode(data, nodeId)
          .map((e) => e.id)
          .join("|")
      : "",
  );

  if (!data) return null;

  const events = eventsOfNode(data, nodeId);
  const again = eventsRetoldIn(data, nodeId);
  const hasChildren = (structure?.nodes ?? []).some((n) => n.parentId === nodeId);
  const lanes = visibleLanes(data);
  const others = planOrder(data).filter((e) => e.nodeId !== nodeId && !e.alsoNodeIds.includes(nodeId));

  const show = (id: string, feature: "plot.board" | "plot.reading") => {
    requestFocus(id);
    onOpenFeature(feature);
  };

  function linkHere() {
    if (checked.size === 0) return;
    mutate(projectId, (d) => {
      for (const id of checked) {
        if (retold) {
          const e = eventOf(d, id);
          if (e && e.nodeId !== nodeId && !e.alsoNodeIds.includes(nodeId)) e.alsoNodeIds = [...e.alsoNodeIds, nodeId];
        } else {
          attachToNode(d, id, nodeId);
        }
      }
    });
    setChecked(new Set());
    setMode(null);
  }

  function toggle(id: string) {
    const next = new Set(checked);
    if (!next.delete(id)) next.add(id);
    setChecked(next);
  }

  const row = (event: PlotEvent, index: number, kind: "main" | "again") => {
    const lane = laneOf(data, event.laneId);
    return (
      <li key={event.id} {...(kind === "main" ? moveKey(event.id) : {})} className="group/ev flex items-stretch gap-1.5 rounded-lg">
        <button
          type="button"
          onClick={() => show(event.id, "plot.board")}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
          title={t("scene.showOnBoard")}
        >
          <span className="w-6 shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
            {kind === "main" ? String(index + 1).padStart(2, "0") : <Repeat2 className="size-3.5" aria-label={t("scene.retold")} />}
          </span>
          {/* Titre, puis la trame (pastille et nom), puis la note sur sa propre ligne. */}
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block truncate text-sm font-semibold">{event.title || t("untitled")}</span>
            {lane && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: lane.color }} aria-hidden="true" />
                <span className="truncate">{lane.name}</span>
              </span>
            )}
            {event.note && <span className="block pt-0.5 text-sm text-foreground/85">{event.note}</span>}
          </span>
          <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: STATUS_COLORS[event.status] }} title={t(`status.${event.status}`)} />
        </button>
        <span className="flex shrink-0 items-center gap-0.5 opacity-60 group-hover/ev:opacity-100 focus-within:opacity-100">
          {kind === "main" && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={index === 0}
                onClick={() => {
                  capture(event.id);
                  mutate(projectId, (d) => moveInScene(d, nodeId, event.id, -1));
                }}
                aria-label={t("scene.up", { title: event.title })}
                title={t("scene.upHint")}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={index === events.length - 1}
                onClick={() => {
                  capture(event.id);
                  mutate(projectId, (d) => moveInScene(d, nodeId, event.id, 1));
                }}
                aria-label={t("scene.down", { title: event.title })}
                title={t("scene.downHint")}
              >
                <ArrowDown />
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() =>
              mutate(projectId, (d) => {
                if (kind === "main") attachToNode(d, event.id, null);
                else {
                  const e = eventOf(d, event.id);
                  if (e) e.alsoNodeIds = e.alsoNodeIds.filter((x) => x !== nodeId);
                }
              })
            }
            aria-label={t("scene.unlink", { title: event.title })}
            title={t("scene.unlinkHint")}
          >
            <Unlink />
          </Button>
        </span>
      </li>
    );
  };

  const empty = events.length === 0 && again.length === 0;
  const addButtons = (className?: string) => (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <Button variant="outline" onClick={() => setMode("link")} disabled={!others.length}>
        <GitMerge />
        {t("scene.linkExisting")}
      </Button>
    </div>
  );

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Waypoints}
      title={t("inStory.title")}
      description={t("inStory.description.node", { name })}
      count={events.length}
      // Boutons au-dessus, à droite : lire, et relier un événement existant.
      actions={
        <>
          {events.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => show(events[0].id, "plot.reading")}>
              {t("inStory.read")}
            </Button>
          )}
          {addButtons()}
        </>
      }
    >
      {hasChildren && !tipClosed && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 py-2 pr-1.5 pl-3 text-xs leading-5">
          <p className="flex-1">{t("scene.preferScenes")}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="-my-0.5 shrink-0"
            onClick={closeTip}
            aria-label={t("common:actions.close")}
            title={t("common:actions.close")}
          >
            <X />
          </Button>
        </div>
      )}

      {empty ? (
        // Rien de relié : le même cadre vide que partout sur les fiches.
        <SheetTabEmpty icon={Waypoints} text={t("inStory.empty.node")} />
      ) : (
        <ol ref={listRef} className="space-y-1.5">
          {events.map((e, i) => row(e, i, "main"))}
        </ol>
      )}

      {again.length > 0 && (
        <>
          <p className="mt-4 mb-1.5 text-xs font-semibold text-muted-foreground">{t("scene.retoldTitle")}</p>
          <ul className="space-y-1.5">{again.map((e, i) => row(e, i, "again"))}</ul>
        </>
      )}

      {/* Relier : dans l'inspecteur (second affichage), sinon en fenêtre. */}
      <Dialog
        inspector
        open={mode === "link"}
        onOpenChange={(value) => {
          if (!value) {
            setMode(null);
            setChecked(new Set());
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("scene.linkExisting")}</DialogTitle>
        </DialogHeader>
        <div className="mt-4 space-y-3">
          {/* Liste à cocher, par trame : on peut en relier plusieurs d'un coup. */}
          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {lanes.map((l) => {
              const inLane = others.filter((e) => e.laneId === l.id);
              if (inLane.length === 0) return null;
              return (
                <fieldset key={l.id} className="space-y-1">
                  <legend className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
                    {l.name}
                  </legend>
                  {inLane.map((e) => (
                    <label key={e.id} className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/60">
                      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={checked.has(e.id)} onChange={() => toggle(e.id)} />
                      <span className="min-w-0">
                        <span className="tabular-nums text-muted-foreground">{momentNumber(e.row)}.</span> {e.title || t("untitled")}
                      </span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
          </div>
          {/* Trait entre la liste et l'option, de la couleur du trait au-dessus des boutons du bas. */}
          <label className="flex items-start gap-2 border-t pt-3 text-xs">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={retold} onChange={(e) => setRetold(e.target.checked)} />
            <span>
              {t("scene.asRetold")}
              <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{t("scene.asRetoldHint")}</span>
            </span>
          </label>
        </div>
        {!inPanel && (
          <DialogFooter className="mt-5 gap-2">
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
              {t("dialogs.cancel")}
            </Button>
            <Button size="sm" onClick={linkHere} disabled={checked.size === 0}>
              {t("scene.link")}
            </Button>
          </DialogFooter>
        )}
      </Dialog>
    </CollapsibleCard>
  );
}
