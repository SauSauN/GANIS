import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronsRight,
  Clapperboard,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Redo2,
  Save,
  StickyNote,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { Button } from "@/components/ui/button";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { fullName } from "@/lib/characters";
import { moveItem } from "@/lib/manga";
import {
  formatMinutes,
  linesToMinutes,
  newBlock,
  nextBlockAfter,
  sceneHeadingText,
  sceneLines,
  withKind,
  type DraftBlock,
  type SceneDraft,
} from "@/lib/series";
import { completions, PARENTHETICALS } from "@/lib/screenplayTyping";
import { cn } from "@/lib/utils";
import { SCENE_PLACES, SCENE_TIMES, SCREENPLAY_KINDS, type Character, type Location, type ScreenplayKind } from "@/types";
import { Skeleton, SkeletonLine, SkeletonStatus } from "@/components/ui/skeleton";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";
import { fieldClass as sharedField } from "@/components/ui/field";

/** Icône de chaque type d'élément (barre d'ajout, comme celle des notes). */
const KIND_ICONS: Record<ScreenplayKind, LucideIcon> = {
  action: AlignLeft,
  dialogue: MessageSquare,
  transition: ChevronsRight,
  shot: Camera,
  note: StickyNote,
};

const select = sharedField("sm", "w-auto pr-7");
/** Zone de texte qui grandit avec son contenu (police du scénario). */
const area =
  "block w-full resize-none bg-transparent font-mono text-sm leading-6 outline-none [field-sizing:content] min-h-6 placeholder:text-muted-foreground/60";

interface SceneScriptCardProps {
  draft: SceneDraft | null;
  failed: boolean;
  onChange: (update: (draft: SceneDraft) => SceneDraft) => void;
  characters: Character[];
  locations: Location[];
  /** Le scénario a des changements non enregistrés. */
  dirty?: boolean;
  /** Enregistre le scénario (bouton de la barre, comme Ctrl+S). */
  onSave?: () => Promise<boolean>;
}

/**
 * Scénario d'une scène de série, au format du scénario : en-tête
 * (INT. LIEU — MOMENT), puis actions, répliques, transitions, plans et
 * notes. Tout est enregistré avec la fiche (Ctrl+S, enregistrement
 * automatique, question avant de fermer).
 *
 * Clavier : Ctrl+Entrée ajoute l'élément suivant (après une réplique,
 * l'autre personnage répond) ; Tab sur un élément vide change son type ;
 * Retour arrière sur un élément vide le retire ; Alt+↑ / Alt+↓ le déplacent.
 */
export function SceneScriptCard({ draft, failed, onChange: apply, characters, locations, dirty = false, onSave }: SceneScriptCardProps) {
  const { t } = useTranslation("series");
  const history = useDraftHistory(draft, apply);
  const onChange = history.change;
  const [saving, setSaving] = useState(false);
  // Mode agrandi (comme le texte d'un roman) : la page du scénario occupe la
  // fenêtre, centrée ; Échap ou « Réduire » pour revenir.
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Échap ferme d'abord une liste ou un menu ouvert (didascalies…).
      if (event.key !== "Escape" || document.querySelector('[role="menu"], [role="listbox"], [role="dialog"][aria-modal="true"]:not([data-scene-script])'))
        return;
      setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  async function save() {
    if (!onSave || saving) return;
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  }
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.seriesScene.collapsed");
  // Élément à focaliser après un ajout ou une suppression.
  const focusKey = useRef<string | null>(null);
  // Élément en cours de frappe : ses suggestions s'affichent dessous.
  const [active, setActive] = useState<string | null>(null);
  const names = useMemo(
    () => ({ characters: characters.map((c) => fullName(c)).filter(Boolean), locations: locations.map((l) => l.name) }),
    [characters, locations],
  );
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  useEffect(() => {
    if (!focusKey.current) return;
    const element = refs.current.get(focusKey.current);
    focusKey.current = null;
    if (element) {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }
  });

  const locationName = (id: string) => locations.find((l) => l.id === id)?.name ?? null;
  const heading = draft
    ? sceneHeadingText({ scenePlace: draft.place, sceneLocationId: draft.locationId, sceneTime: draft.time }, locationName, {
        place: (v) => t(`place.${v}`),
        time: (v) => t(`time.${v}`),
      })
    : "";
  const minutes = draft ? linesToMinutes(sceneLines(draft.blocks)) : 0;
  const duration = formatMinutes(minutes, {
    lessThanOne: t("duration.lessThanOne"),
    minutes: (n) => t("duration.minutes", { count: n }),
    hours: (h, m) => t("duration.hours", { hours: h, minutes: m }),
  });

  /** `typing` : frappe dans un champ (regroupée en une seule étape d'annulation). */
  const update = (index: number, change: (block: DraftBlock) => DraftBlock, typing?: string) =>
    onChange(
      (d) => ({ ...d, blocks: d.blocks.map((b, i) => (i === index ? change(b) : b)) }),
      typing && draft ? `${draft.blocks[index]?.key}:${typing}` : undefined,
    );
  const insert = (index: number, block: DraftBlock) => {
    focusKey.current = block.key;
    onChange((d) => ({ ...d, blocks: [...d.blocks.slice(0, index), block, ...d.blocks.slice(index)] }));
  };
  const remove = (index: number) =>
    onChange((d) => {
      const previous = d.blocks[index - 1] ?? d.blocks[index + 1];
      focusKey.current = previous?.key ?? null;
      return { ...d, blocks: d.blocks.filter((_, i) => i !== index) };
    });
  const { ref: listRef, capture } = useMoveAnimation<HTMLOListElement>(draft?.blocks.map((b) => b.key).join("|") ?? "");
  const move = (index: number, to: number) => {
    if (!draft || to < 0 || to >= draft.blocks.length) return;
    focusKey.current = draft.blocks[index]?.key ?? null;
    capture(draft.blocks[index].key);
    onChange((d) => ({ ...d, blocks: moveItem(d.blocks, index, to) }));
  };

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    if (!draft) return;
    const block = draft.blocks[index];
    // Annuler / rétablir : l'historique du scénario (pas celui du seul champ).
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (ctrl && !event.altKey && (key === "z" || key === "y")) {
      event.preventDefault();
      if (key === "y" || event.shiftKey) history.redo();
      else history.undo();
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      insert(index + 1, nextBlockAfter(block, draft.blocks));
    } else if (event.key === "Tab" && !event.shiftKey && !block.content) {
      event.preventDefault();
      const next = SCREENPLAY_KINDS[(SCREENPLAY_KINDS.indexOf(block.kind) + 1) % SCREENPLAY_KINDS.length];
      update(index, (b) => withKind(b, next));
    } else if (event.key === "Backspace" && !block.content && !block.parenthetical && draft.blocks.length > 0) {
      event.preventDefault();
      remove(index);
    } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      move(index, index + (event.key === "ArrowUp" ? -1 : 1));
    }
  }

  // Dernier personnage qui a parlé : proposé pour une nouvelle réplique.
  const lastSpeaker = draft ? ([...draft.blocks].reverse().find((b) => b.kind === "dialogue" && b.characterId)?.characterId ?? null) : null;

  /** Barre d'ajout : après l'élément en cours, sinon à la fin. */
  function addKind(kind: ScreenplayKind) {
    if (!draft) return;
    const at = active ? draft.blocks.findIndex((b) => b.key === active) : -1;
    const index = at >= 0 ? at + 1 : draft.blocks.length;
    const speaker = [...draft.blocks.slice(0, index)].reverse().find((b) => b.kind === "dialogue" && b.characterId)?.characterId ?? lastSpeaker;
    insert(index, newBlock(kind, kind === "dialogue" ? speaker : null));
  }

  return (
    <CollapsibleCard open={open} onOpenChange={setOpen} icon={Clapperboard} title={t("scene.title")} description={t("scene.description")}>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t("scene.failed")}
        </p>
      ) : !draft ? (
        // Même bloc que le script : lieu, décor, moment, durée, puis la page (barre d’ajout, en-tête, blocs).
        <SkeletonStatus label={t("scene.loading")} className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            {["w-32", "min-w-40 flex-1 sm:max-w-sm", "w-36"].map((width, index) => (
              <div key={index} className={cn("space-y-1", width)}>
                <SkeletonLine className="text-xs" width="w-12" />
                <Skeleton className="h-8 rounded-lg" />
              </div>
            ))}
            <div className="ml-auto space-y-1">
              <SkeletonLine className="text-xs" width="w-12" />
              <SkeletonLine className="h-8 text-sm" width="w-10" />
            </div>
          </div>
          <div className="rounded-xl border bg-muted/20">
            <div className="flex flex-wrap items-center gap-1.5 rounded-t-xl border-b bg-card/95 px-2 py-2">
              {[0, 1, 2, 3, 4].map((slot) => (
                <Skeleton key={slot} className="h-7 w-20 rounded-md" />
              ))}
              <Skeleton className="ml-auto size-7 rounded-md" />
            </div>
            <div className="mx-auto max-w-[46rem] px-4 py-5 font-mono text-sm leading-6 sm:px-8">
              <SkeletonLine className="mb-4 font-bold" width="w-1/2" />
              <SkeletonLine width="w-full" />
              <SkeletonLine width="w-2/3" />
              <div className="mx-auto mt-3 max-w-[22rem]">
                <SkeletonLine className="justify-center" width="w-24" />
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-1/2" />
              </div>
            </div>
          </div>
        </SkeletonStatus>
      ) : (
        <div className="space-y-4">
          {/* En-tête de la scène */}
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">{t("scene.place")}</span>
              <select
                aria-label={t("scene.place")}
                value={draft.place ?? ""}
                onChange={(e) => onChange((d) => ({ ...d, place: (e.target.value || null) as SceneDraft["place"] }))}
                className={cn(select, "w-32")}
              >
                <option value="">—</option>
                {SCENE_PLACES.map((p) => (
                  <option key={p} value={p}>
                    {t(`place.${p}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-40 flex-1 space-y-1 sm:max-w-sm">
              <span className="block text-xs font-medium text-muted-foreground">{t("scene.location")}</span>
              <select
                aria-label={t("scene.location")}
                value={draft.locationId && locationName(draft.locationId) !== null ? draft.locationId : ""}
                onChange={(e) => onChange((d) => ({ ...d, locationId: e.target.value || null }))}
                className={cn(select, "w-full")}
              >
                <option value="">{locations.length ? "—" : t("scene.noLocations")}</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">{t("scene.time")}</span>
              <select
                aria-label={t("scene.time")}
                value={draft.time ?? ""}
                onChange={(e) => onChange((d) => ({ ...d, time: (e.target.value || null) as SceneDraft["time"] }))}
                className={cn(select, "w-36")}
              >
                <option value="">—</option>
                {SCENE_TIMES.map((v) => (
                  <option key={v} value={v}>
                    {t(`time.${v}`)}
                  </option>
                ))}
              </select>
            </label>
            {/* Durée à l'écran, estimée à une page de scénario par minute */}
            <div className="ml-auto space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">{t("scene.duration")}</span>
              <p className="flex h-8 items-center text-sm tabular-nums" title={t("scene.durationHint")}>
                {t("scene.estimate", { duration })}
              </p>
            </div>
          </div>

          {/* La page du scénario, avec sa barre d'ajout en haut (comme les notes) */}
          <div
            className={cn(expanded ? "fixed inset-0 z-40 flex flex-col bg-background" : "rounded-xl border bg-muted/20")}
            role={expanded ? "dialog" : undefined}
            aria-modal={expanded || undefined}
            aria-label={expanded ? t("scene.title") : undefined}
            data-scene-script=""
          >
            <div
              role="toolbar"
              aria-label={t("scene.addBar")}
              className={cn(
                "sticky top-0 z-20 flex flex-wrap items-center gap-0.5 border-b bg-card/95 px-2 py-2 backdrop-blur",
                expanded ? "shrink-0 px-4" : "rounded-t-xl",
              )}
            >
              {SCREENPLAY_KINDS.map((kind) => {
                const Icon = KIND_ICONS[kind];
                const label = t("scene.add", { kind: t(`kind.${kind}`) });
                return (
                  <button
                    key={kind}
                    type="button"
                    title={label}
                    aria-label={label}
                    // Garder l'élément en cours : le nouveau s'ajoute juste après lui.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => addKind(kind)}
                    className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-foreground/80 hover:bg-accent hover:text-foreground"
                  >
                    <Icon className="size-4" />
                    {t(`kind.${kind}`)}
                  </button>
                );
              })}
              <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />
              <InfoTip>{t("scene.keyboard")}</InfoTip>
              <div className="ml-auto flex items-center gap-0.5" role="group" aria-label={t("scene.history")}>
                {(
                  [
                    ["undo", Undo2, history.canUndo, history.undo, "Ctrl+Z"],
                    ["redo", Redo2, history.canRedo, history.redo, "Ctrl+Y"],
                  ] as const
                ).map(([id, Icon, enabled, run, keys]) => (
                  <button
                    key={id}
                    type="button"
                    title={`${t(`scene.${id}`)} (${keys})`}
                    aria-label={t(`scene.${id}`)}
                    disabled={!enabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={run}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-foreground/80 hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                  >
                    <Icon className="size-4" />
                  </button>
                ))}
                {onSave && (
                  <>
                    <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />
                    <button
                      type="button"
                      title={`${t("scene.save")} (Ctrl+S)`}
                      aria-label={t("scene.save")}
                      disabled={!dirty || saving}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void save()}
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-accent disabled:pointer-events-none disabled:opacity-40",
                        dirty ? "text-primary" : "text-foreground/80",
                      )}
                    >
                      {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    </button>
                  </>
                )}
                <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />
                {expanded ? (
                  <Button variant="outline" size="sm" className="ml-1" onClick={() => setExpanded(false)}>
                    <Minimize2 />
                    {t("scene.collapse")}
                  </Button>
                ) : (
                  <button
                    type="button"
                    title={t("scene.expand")}
                    aria-label={t("scene.expand")}
                    onClick={() => setExpanded(true)}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-foreground/80 hover:bg-accent hover:text-foreground"
                  >
                    <Maximize2 className="size-4" />
                  </button>
                )}
              </div>
            </div>
            {/* Mêmes éléments dans les deux modes : rien n'est recréé, le curseur reste. */}
            <div className={cn(expanded && "min-h-0 flex-1 overflow-y-auto px-4 [scrollbar-gutter:stable]")}>
              <div className={cn("mx-auto max-w-[46rem] px-4 py-5 sm:px-8", expanded && "my-6 rounded-xl border bg-muted/20")}>
                <p className="mb-4 font-mono text-sm font-bold tracking-wide" data-testid="scene-heading">
                  {heading || <span className="font-normal text-muted-foreground">{t("scene.headingPlaceholder")}</span>}
                </p>

                {draft.blocks.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">{t("scene.empty")}</p>}

                <ol ref={listRef} className="space-y-3">
                  {draft.blocks.map((block, index) => (
                    <li key={block.key} {...moveKey(block.key)} className="group relative rounded-lg" data-kind={block.kind}>
                      <BlockTools
                        kind={block.kind}
                        first={index === 0}
                        last={index === draft.blocks.length - 1}
                        onKind={(kind) => update(index, (b) => withKind(kind === "dialogue" && !b.characterId ? { ...b, characterId: lastSpeaker } : b, kind))}
                        onMove={(to) => move(index, index + to)}
                        onDelete={() => remove(index)}
                      />
                      {block.kind === "dialogue" ? (
                        // Retraits du scénario : personnage, puis didascalie, puis réplique (colonne étroite).
                        <div className="space-y-0.5">
                          <div className="pl-[30%] sm:pl-[36%]">
                            <select
                              aria-label={t("scene.character")}
                              value={block.characterId && characters.some((c) => c.id === block.characterId) ? block.characterId : ""}
                              onChange={(e) => update(index, (b) => ({ ...b, characterId: e.target.value || null }))}
                              className="screenplay-character -ml-1 h-7 max-w-full rounded-lg border-transparent bg-transparent px-1 font-mono text-sm font-bold uppercase outline-none hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                            >
                              <option value="">{t("scene.chooseCharacter")}</option>
                              {characters.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {fullName(c)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <ParentheticalField
                            className="pl-[22%] pr-[20%] sm:pl-[27%]"
                            value={block.parenthetical}
                            onChange={(value, typing) => update(index, (b) => ({ ...b, parenthetical: value }), typing ? "parenthetical" : undefined)}
                          />
                          <textarea
                            ref={(el) => void (el ? refs.current.set(block.key, el) : refs.current.delete(block.key))}
                            aria-label={t("kind.dialogue")}
                            rows={1}
                            value={block.content}
                            placeholder={t("placeholder.dialogue")}
                            onChange={(e) => update(index, (b) => ({ ...b, content: e.target.value }), "content")}
                            onKeyDown={(e) => onKeyDown(e, index)}
                            onFocus={() => setActive(block.key)}
                            onBlur={() => setActive((k) => (k === block.key ? null : k))}
                            className={cn(area, "ml-[12%] w-[76%] sm:ml-[17%] sm:w-[62%]")}
                          />
                          {active === block.key && (
                            <Suggestions
                              items={completions("dialogue", block.content, names)}
                              onPick={(value) => update(index, (b) => ({ ...b, content: value }))}
                            />
                          )}
                        </div>
                      ) : (
                        <textarea
                          ref={(el) => void (el ? refs.current.set(block.key, el) : refs.current.delete(block.key))}
                          aria-label={t(`kind.${block.kind}`)}
                          rows={1}
                          value={block.content}
                          placeholder={t(`placeholder.${block.kind}`)}
                          onChange={(e) => update(index, (b) => ({ ...b, content: e.target.value }), "content")}
                          onKeyDown={(e) => onKeyDown(e, index)}
                          onFocus={() => setActive(block.key)}
                          onBlur={() => setActive((k) => (k === block.key ? null : k))}
                          className={cn(
                            area,
                            block.kind === "transition" && "text-right font-bold uppercase",
                            block.kind === "shot" && "font-bold uppercase",
                            block.kind === "note" &&
                              "rounded bg-amber-100/60 px-2 py-1 font-sans italic text-amber-900 dark:bg-amber-400/10 dark:text-amber-200",
                          )}
                        />
                      )}
                      {active === block.key && block.kind !== "dialogue" && (
                        <Suggestions
                          align={block.kind === "transition" ? "right" : "left"}
                          items={completions(block.kind, block.content, names)}
                          onPick={(value) => update(index, (b) => ({ ...b, content: value }))}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}
    </CollapsibleCard>
  );
}

interface BlockToolsProps {
  kind: ScreenplayKind;
  first: boolean;
  last: boolean;
  onKind: (kind: ScreenplayKind) => void;
  onMove: (offset: -1 | 1) => void;
  onDelete: () => void;
}

/** Outils d'un élément (type, déplacer, retirer), visibles au survol. */
function BlockTools({ kind, first, last, onKind, onMove, onDelete }: BlockToolsProps) {
  const { t } = useTranslation("series");
  return (
    <div className="absolute -top-3 right-0 z-10 flex items-center gap-0.5 rounded-md border bg-background px-1 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover:opacity-100">
      <select
        aria-label={t("scene.kind")}
        value={kind}
        onChange={(e) => onKind(e.target.value as ScreenplayKind)}
        className="h-6 rounded bg-transparent pr-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {SCREENPLAY_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`kind.${k}`)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="rounded-md p-0.5 hover:bg-muted disabled:opacity-30"
        disabled={first}
        aria-label={t("scene.moveUp")}
        onClick={() => onMove(-1)}
      >
        <ArrowUp className="size-3.5" />
      </button>
      <button
        type="button"
        className="rounded-md p-0.5 hover:bg-muted disabled:opacity-30"
        disabled={last}
        aria-label={t("scene.moveDown")}
        onClick={() => onMove(1)}
      >
        <ArrowDown className="size-3.5" />
      </button>
      <button type="button" className="rounded-md p-0.5 text-destructive hover:bg-muted" aria-label={t("scene.remove")} onClick={onDelete}>
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

/** Suggestions sous l'élément en cours de frappe ; un clic les écrit (la frappe garde le focus). */
function Suggestions({
  items,
  onPick,
  align = "left",
}: {
  items: Array<{ label: string; value: string }>;
  onPick: (value: string) => void;
  align?: "left" | "right";
}) {
  const { t } = useTranslation("series");
  if (!items.length) return null;
  return (
    <div className={cn("mt-1 flex flex-wrap gap-1", align === "right" && "justify-end")} role="listbox" aria-label={t("typing.suggestions")}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="option"
          aria-selected={false}
          // Avant la perte du focus : la suggestion s'applique, la frappe continue.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(item.value);
          }}
          className="rounded-full border bg-background px-2 py-0.5 font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** Didascalies courantes qui contiennent ce qui est tapé (toutes si le champ est vide). */
function parentheticalsFor(typed: string): string[] {
  const needle = typed
    .trim()
    .replace(/^\(|\)$/g, "")
    .toLocaleLowerCase();
  return PARENTHETICALS.filter((p) => p.toLocaleLowerCase() !== needle && p.toLocaleLowerCase().includes(needle));
}

/**
 * Champ de la didascalie, avec la liste déroulante des didascalies
 * courantes (aux couleurs de GANIS, pas la liste blanche du navigateur) :
 * elle s'ouvre au clic dans le champ et se filtre pendant la frappe.
 * Clavier : ↑ / ↓ pour choisir, Entrée pour écrire, Échap pour fermer.
 */
function ParentheticalField({ value, onChange, className }: { value: string; onChange: (value: string, typing: boolean) => void; className?: string }) {
  const { t } = useTranslation("series");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const items = open ? parentheticalsFor(value) : [];
  const listId = useId();

  function pick(item: string) {
    onChange(item, false);
    setOpen(false);
    setHighlight(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      const count = parentheticalsFor(value).length;
      if (!count) return;
      setHighlight((h) => (event.key === "ArrowDown" ? (h + 1) % count : (h - 1 + count) % count));
    } else if (event.key === "Enter" && open && items[highlight]) {
      event.preventDefault();
      pick(items[highlight]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <input
        aria-label={t("scene.parenthetical")}
        role="combobox"
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        value={value}
        placeholder={t("scene.parentheticalPlaceholder")}
        onChange={(e) => {
          onChange(e.target.value, true);
          setOpen(true);
          setHighlight(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="block w-full bg-transparent font-mono text-sm italic outline-none placeholder:text-muted-foreground/50"
      />
      {items.length > 0 && (
        <div
          id={listId}
          role="listbox"
          aria-label={t("scene.parenthetical")}
          className="absolute top-full left-0 z-30 mt-1 max-h-60 w-56 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {items.map((item, i) => (
            <div
              key={item}
              role="option"
              aria-selected={i === highlight}
              // Avant la perte du focus : la didascalie s'écrit, la liste se ferme.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(item);
              }}
              onMouseEnter={() => setHighlight(i)}
              className={cn("flex min-h-8 cursor-pointer items-center rounded-md px-2 text-sm", i === highlight && "bg-accent text-accent-foreground")}
            >
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const HISTORY_LIMIT = 200;
/** Frappe continue dans le même champ : une seule étape d'annulation. */
const TYPING_PAUSE_MS = 1000;

/**
 * Annuler / rétablir dans le scénario d'une scène : chaque changement du
 * brouillon (ajout, retrait, déplacement, type, personnage, en-tête) est
 * une étape ; la frappe continue dans un même champ n'en fait qu'une.
 * L'historique repart de zéro quand une autre scène se charge.
 */
function useDraftHistory(draft: SceneDraft | null, apply: (update: (draft: SceneDraft) => SceneDraft) => void) {
  const past = useRef<SceneDraft[]>([]);
  const future = useRef<SceneDraft[]>([]);
  const last = useRef<{ group: string; at: number } | null>(null);
  const [, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  // Nouvelle scène (ou rechargement) : historique vide.
  useEffect(() => {
    if (draft) return;
    past.current = [];
    future.current = [];
    last.current = null;
  }, [draft]);

  /** Les identifiants donnés par l'enregistrement sont gardés (même clé locale). */
  const withIds = (target: SceneDraft, current: SceneDraft): SceneDraft => {
    const ids = new Map(current.blocks.filter((b) => b.id).map((b) => [b.key, b.id]));
    return { ...target, blocks: target.blocks.map((b) => (b.id ? b : { ...b, id: ids.get(b.key) })) };
  };

  function change(update: (draft: SceneDraft) => SceneDraft, group?: string) {
    if (draft) {
      const now = Date.now();
      const same = group && last.current?.group === group && now - last.current.at < TYPING_PAUSE_MS;
      if (!same) {
        past.current = [...past.current, draft].slice(-HISTORY_LIMIT);
        future.current = [];
        refresh();
      }
      last.current = group ? { group, at: now } : null;
    }
    apply(update);
  }

  function step(from: { current: SceneDraft[] }, to: { current: SceneDraft[] }) {
    const target = from.current[from.current.length - 1];
    if (!draft || !target) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, draft];
    last.current = null;
    refresh();
    apply((current) => withIds(target, current));
  }

  return {
    change,
    undo: () => step(past, future),
    redo: () => step(future, past),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
