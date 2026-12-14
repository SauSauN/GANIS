import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { GripHorizontal, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { MAX_STICKY_TEXT, STICKY_COLORS, isStickyColor, STICKY_MAX_SIZE, STICKY_MIN_HEIGHT, STICKY_MIN_WIDTH, STICKY_STYLES } from "@/lib/notes";
import { useNoteStore, useProjectStickies } from "@/stores/noteStore";
import type { StickyColor, StickyNote } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { InfoTip } from "@/components/common/InfoTip";
import { ColorMenu } from "@/components/common/ColorMenu";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { TabLoading } from "@/components/common/TabLoading";

interface StickyWallViewProps {
  projectId: string;
  feature: WorkspaceFeature;
}

/** Délai avant l'enregistrement du texte d'un post-it (ms). */
const TEXT_DELAY = 600;

/**
 * Au-delà de ce nombre de post-it, seuls ceux proches de la partie visible
 * du mur sont créés ; les autres le sont en défilant.
 */
const CULL_FROM = 150;

/** Marge autour de la partie visible, et pas de suivi du défilement (px). */
const CULL_MARGIN = 800;
const CULL_STEP = 200;

interface WallView {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type Gesture =
  | { kind: "move"; startX: number; startY: number; originX: number; originY: number }
  | { kind: "resize"; startX: number; startY: number; originW: number; originH: number };

/** Un post-it du mur : se déplace par son bandeau, s'agrandit par son coin. */
function StickyCard({
  sticky,
  onChange,
  onRaise,
  onDelete,
  onError,
}: {
  sticky: StickyNote;
  onChange: (input: Partial<StickyNote>) => Promise<void>;
  onRaise: () => void;
  onDelete: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation("notes");
  const [text, setText] = useState(sticky.text);
  /** Position et taille pendant un geste (sinon celles enregistrées). */
  const [live, setLive] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const timer = useRef<number | null>(null);
  const pending = useRef<string | null>(null);

  // Texte modifié ailleurs (annulation après refus) : relu s'il n'y a rien en attente.
  useEffect(() => {
    if (pending.current === null) setText(sticky.text);
  }, [sticky.text]);

  function flush() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const value = pending.current;
    if (value === null) return;
    pending.current = null;
    onChange({ text: value }).catch((error) => onError(errorText(error)));
  }

  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function onText(value: string) {
    setText(value);
    pending.current = value;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, TEXT_DELAY);
  }

  function start(event: ReactPointerEvent<HTMLElement>, kind: Gesture["kind"]) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onRaise();
    gesture.current =
      kind === "move"
        ? { kind, startX: event.clientX, startY: event.clientY, originX: sticky.x, originY: sticky.y }
        : { kind, startX: event.clientX, startY: event.clientY, originW: sticky.width, originH: sticky.height };
    setLive({ x: sticky.x, y: sticky.y, width: sticky.width, height: sticky.height });
  }

  function move(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    setLive((current) => {
      if (!current) return current;
      return g.kind === "move"
        ? { ...current, x: Math.max(0, Math.round(g.originX + dx)), y: Math.max(0, Math.round(g.originY + dy)) }
        : {
            ...current,
            width: clamp(Math.round(g.originW + dx), STICKY_MIN_WIDTH, STICKY_MAX_SIZE),
            height: clamp(Math.round(g.originH + dy), STICKY_MIN_HEIGHT, STICKY_MAX_SIZE),
          };
    });
  }

  function end(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const result = live;
    setLive(null);
    if (!g || !result) return;

    const changed = g.kind === "move" ? result.x !== sticky.x || result.y !== sticky.y : result.width !== sticky.width || result.height !== sticky.height;
    if (!changed) return;

    const input = g.kind === "move" ? { x: result.x, y: result.y } : { width: result.width, height: result.height };
    onChange(input).catch((error) => onError(errorText(error)));
  }

  const box = live ?? sticky;
  const style = STICKY_STYLES[sticky.color];

  return (
    <div
      className="group/sticky absolute flex flex-col rounded-sm shadow-md transition-shadow hover:shadow-lg"
      style={{
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        zIndex: sticky.z,
        background: style.paper,
        color: "#1f2937",
        boxShadow: live ? "0 12px 28px rgb(0 0 0 / 0.25)" : undefined,
      }}
      onPointerDown={onRaise}
    >
      {/* Bandeau : poignée de déplacement, couleurs, suppression. */}
      <div
        className="flex h-7 shrink-0 cursor-grab touch-none items-center gap-1 rounded-t-sm px-1.5 active:cursor-grabbing"
        style={{ background: style.border }}
        onPointerDown={(event) => start(event, "move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <GripHorizontal className="size-3.5 opacity-50" />
        <div className="ml-1 flex items-center opacity-0 transition-opacity group-hover/sticky:opacity-100 group-focus-within/sticky:opacity-100">
          <ColorMenu
            label={t("colorLabel")}
            size="xs"
            options={STICKY_COLORS.map((item) => ({ value: item, swatch: STICKY_STYLES[item].swatch, label: t(`colors.${item}`) }))}
            value={sticky.color}
            onSelect={(color) => {
              if (color && isStickyColor(color)) onChange({ color }).catch((error) => onError(errorText(error)));
            }}
          />
        </div>
        <button
          type="button"
          title={t("wall.delete")}
          aria-label={t("wall.delete")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onDelete}
          className="ml-auto flex size-6 items-center justify-center rounded-md opacity-0 group-hover/sticky:opacity-70 group-focus-within/sticky:opacity-70 hover:!opacity-100 hover:bg-black/10 focus-visible:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <textarea
        value={text}
        maxLength={MAX_STICKY_TEXT}
        placeholder={t("wall.placeholder")}
        aria-label={t("wall.placeholder")}
        onChange={(event) => onText(event.target.value)}
        onBlur={flush}
        className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2 text-sm leading-relaxed outline-none placeholder:text-black/35"
        style={{ fontFamily: "Comic Sans MS, Comic Neue, Segoe Print, cursive" }}
      />

      {/* Coin : redimensionnement. */}
      <div
        role="separator"
        aria-label={t("wall.resize")}
        title={t("wall.resize")}
        className="absolute right-0 bottom-0 size-4 cursor-nwse-resize touch-none"
        style={{
          background: `linear-gradient(135deg, transparent 50%, ${style.border} 50%)`,
        }}
        onPointerDown={(event) => start(event, "resize")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
    </div>
  );
}

/**
 * Mur de post-it du projet : des notes rapides que l'on place librement.
 * Chaque post-it garde sa position, sa taille, sa couleur et son ordre
 * d'empilement.
 */
export function StickyWallView({ projectId, feature }: StickyWallViewProps) {
  const { t } = useTranslation("notes");
  const { stickies, loaded, error, reload } = useProjectStickies(projectId);
  const createSticky = useNoteStore((state) => state.createSticky);
  const updateSticky = useNoteStore((state) => state.updateSticky);
  const raiseSticky = useNoteStore((state) => state.raiseSticky);
  const deleteSticky = useNoteStore((state) => state.deleteSticky);
  /** Post-it dont on demande la suppression (fenêtre de confirmation). */
  const [deleting, setDeleting] = useState<StickyNote | null>(null);

  // Erreurs d'action en notification : le mur ne bouge pas.
  const setMessage = (text: string | null) => {
    if (text) notifyError(text, "stickies");
  };
  const wallRef = useRef<HTMLDivElement>(null);

  // Mur très chargé : seuls les post-it proches de la partie visible sont créés.
  const cull = stickies.length > CULL_FROM;
  const [view, setView] = useState<WallView | null>(null);
  /** Post-it touché en dernier : toujours affiché (geste, saisie en cours). */
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const wall = wallRef.current;
    if (!cull || !wall) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Par paliers : le mur ne se redessine pas à chaque pixel de défilement.
      const next = {
        left: Math.floor(wall.scrollLeft / CULL_STEP) * CULL_STEP,
        top: Math.floor(wall.scrollTop / CULL_STEP) * CULL_STEP,
        width: Math.ceil(wall.clientWidth / CULL_STEP) * CULL_STEP,
        height: Math.ceil(wall.clientHeight / CULL_STEP) * CULL_STEP,
      };
      setView((current) =>
        current && current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    wall.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(wall);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      wall.removeEventListener("scroll", schedule);
      observer.disconnect();
    };
  }, [cull]);

  const shown = useMemo(() => {
    if (!cull || !view) return stickies;
    const left = view.left - CULL_MARGIN;
    const top = view.top - CULL_MARGIN;
    const right = view.left + view.width + CULL_MARGIN;
    const bottom = view.top + view.height + CULL_MARGIN;
    return stickies.filter((s) => s.id === active || (s.x < right && s.x + s.width > left && s.y < bottom && s.y + s.height > top));
  }, [cull, view, stickies, active]);

  const report = (cause: unknown) => setMessage(errorText(cause));

  async function add(color: StickyColor) {
    setMessage(null);
    const wall = wallRef.current;
    // Dans la partie visible du mur, légèrement décalé à chaque ajout.
    const offset = (stickies.length % 8) * 24;
    const x = Math.round((wall?.scrollLeft ?? 0) + 32 + offset);
    const y = Math.round((wall?.scrollTop ?? 0) + 32 + offset);
    try {
      await createSticky(projectId, color, x, y);
    } catch (cause) {
      report(cause);
    }
  }

  const { width, height } = useMemo(() => {
    let right = 0;
    let bottom = 0;
    for (const s of stickies) {
      right = Math.max(right, s.x + s.width);
      bottom = Math.max(bottom, s.y + s.height);
    }
    return { width: right + 240, height: bottom + 240 };
  }, [stickies]);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{feature.label}</h1>

      <div className="flex flex-wrap items-center gap-3 border-b bg-card/60 px-3 py-2">
        {/* Mode d'emploi du mur derrière un « i », puis le nombre de post-it ; l'ajout à droite. */}
        <InfoTip>{t("wall.hint")}</InfoTip>
        {loaded && <span className="text-xs text-muted-foreground">{t("wall.count", { count: stickies.length })}</span>}
        {/* Un seul bouton : il propose la couleur, puis ajoute le post-it. */}
        <div className="ml-auto">
          <ColorMenu
            label={t("wall.add")}
            options={STICKY_COLORS.map((item) => ({ value: item, swatch: STICKY_STYLES[item].swatch, label: t(`colors.${item}`) }))}
            value={null}
            onSelect={(color) => {
              if (color && isStickyColor(color)) void add(color);
            }}
            trigger={
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80">
                <Plus className="size-4" aria-hidden="true" />
                {t("wall.add")}
              </span>
            }
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-3 border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">
          <span className="flex-1">{error}</span>
          {error && !loaded && (
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              <RefreshCw className="mr-1.5 size-3.5" />
              {t("wall.retry")}
            </Button>
          )}
        </div>
      )}

      <div
        ref={wallRef}
        className="screen-scroll relative isolate min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable]"
        style={{
          // Même fond que la zone de « Lecture de l'histoire » : la barre ressort pareil.
          backgroundColor: "var(--background)",
          backgroundImage: "radial-gradient(color-mix(in oklab, var(--foreground) 14%, transparent) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      >
        {!loaded && !error && <TabLoading label={t("wall.loading")} />}

        {loaded && stickies.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <p className="rounded-lg bg-background/80 px-4 py-3 text-sm text-muted-foreground shadow-sm">{t("wall.empty")}</p>
          </div>
        )}

        <div className="relative" style={{ width, height, minWidth: "100%", minHeight: "100%" }}>
          {shown.map((sticky) => (
            <StickyCard
              key={sticky.id}
              sticky={sticky}
              onChange={(input) => updateSticky(projectId, sticky.id, input)}
              onRaise={() => {
                setActive(sticky.id);
                void raiseSticky(projectId, sticky.id).catch(report);
              }}
              onDelete={() => setDeleting(sticky)}
              onError={setMessage}
            />
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title={t("wall.deleteTitle")}
        description={deleting?.text.trim() ? t("wall.deleteDescription", { text: deleting.text.trim().slice(0, 80) }) : t("wall.deleteDescriptionEmpty")}
        confirmLabel={t("wall.deleteConfirm")}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await deleteSticky(projectId, deleting.id);
          setDeleting(null);
        }}
      />
    </main>
  );
}
