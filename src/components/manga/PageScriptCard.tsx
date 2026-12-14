import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronUp,
  Copy,
  LayoutPanelTop,
  Pencil,
  Plus,
  Trash2,
  X,
  MessageSquare,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { InfoTip } from "@/components/common/InfoTip";
import { ActionMenu, type MenuItem } from "@/components/documents/ActionMenu";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { fullName } from "@/lib/characters";
import {
  duplicatePanel,
  emptyPanel,
  moveItem,
  newText,
  pageStats,
  pageVolume,
  panelVolume,
  textStats,
  type DraftPanel,
  type DraftText,
  type PageDraft,
} from "@/lib/manga";
import { cn } from "@/lib/utils";
import { FRAMINGS, PANEL_TEXT_KINDS, RHYTHMS, type Character, type Location, type MangaSettings, type PanelTextKind } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { IconSwap } from "@/components/common/IconSwap";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";
import { useInspectorSlot } from "@/components/ui/inspectorSlot";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { CheckListSelect } from "@/components/common/CheckListSelect";
import { fieldClass as sharedField, textareaClass as sharedArea } from "@/components/ui/field";

const select = sharedField("sm", "pr-7");
const area = sharedArea("py-1.5");

interface PageScriptCardProps {
  draft: PageDraft | null;
  failed: boolean;
  onChange: (update: (draft: PageDraft) => PageDraft) => void;
  characters: Character[];
  locations: Location[];
  settings: MangaSettings | null;
  /** Autres pages, pour y déplacer une case. */
  otherPages: Array<{ id: string; label: string }>;
  /** Déplace la case `index` vers une autre page (la page est d'abord enregistrée). */
  onMovePanel: (index: number, pageId: string) => Promise<void>;
}

/**
 * Scénario d'une page de manga / BD, case par case. Tout est enregistré
 * avec la fiche (Ctrl+S, enregistrement automatique, question avant de
 * fermer) ; une case retirée va à la corbeille à l'enregistrement.
 */
export function PageScriptCard({ draft, failed, onChange, characters, locations, settings, otherPages, onMovePanel }: PageScriptCardProps) {
  const { t } = useTranslation("manga");
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.mangaPanels.collapsed");
  const [moving, setMoving] = useState<number | null>(null);
  // Cases dépliées : aucune par défaut (une case ajoutée reste repliée elle aussi) ; on ouvre celle qu'on veut.
  const [opened, setOpened] = useState(new Set<string>());
  const allClosed = !draft?.panels.some((p) => opened.has(p.key));
  // Second affichage (fiche avec inspecteur) : le sous-onglet ne fait qu'afficher les cases ;
  // celle qu'on choisit se modifie dans l'inspecteur, et s'enregistre avec la fiche.
  const slot = useInspectorSlot();
  const inDock = slot !== null;
  const [selected, setSelected] = useState<string | null>(null);
  const selectPanel = (key: string) => {
    setSelected(key);
    slot?.open();
  };

  // Déplacement d'une case : on la suit des yeux (voir useMoveAnimation).
  const { ref: listRef, capture } = useMoveAnimation<HTMLOListElement>(draft?.panels.map((p) => p.key).join("|") ?? "");
  const movePanel = (index: number, to: number, key: string) => {
    capture(key);
    onChange((d) => ({ ...d, panels: moveItem(d.panels, index, to) }));
  };

  const stats = draft ? pageStats(draft.panels) : null;
  const volume = stats ? pageVolume(stats, settings) : "ok";

  const updatePanel = (index: number, update: (panel: DraftPanel) => DraftPanel) =>
    onChange((d) => ({ ...d, panels: d.panels.map((p, i) => (i === index ? update(p) : p)) }));
  const insertPanel = (index: number, panel = emptyPanel()) => {
    onChange((d) => ({ ...d, panels: [...d.panels.slice(0, index), panel, ...d.panels.slice(index)] }));
    if (inDock) selectPanel(panel.key);
  };

  /** Ce qu'il faut à l'éditeur d'une case (dans la liste, ou dans l'inspecteur). */
  const editorProps = (panel: DraftPanel, index: number, panels: DraftPanel[]) => ({
    panel,
    number: index + 1,
    first: index === 0,
    last: index === panels.length - 1,
    characters,
    locations,
    settings,
    canMove: otherPages.length > 0,
    onChange: (update: (panel: DraftPanel) => DraftPanel) => updatePanel(index, update),
    onMove: (to: number) => movePanel(index, to, panel.key),
    onDuplicate: () => insertPanel(index + 1, duplicatePanel(panel)),
    onInsertAfter: () => insertPanel(index + 1),
    onDelete: () => onChange((d) => ({ ...d, panels: d.panels.filter((_, i) => i !== index) })),
    onMoveToPage: () => setMoving(index),
  });
  const selectedIndex = draft && selected ? draft.panels.findIndex((p) => p.key === selected) : -1;

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={LayoutPanelTop}
      title={t("page.title")}
      description={t("page.description")}
      actions={
        // Comme les autres sous-onglets : le nombre et les boutons en haut, à droite.
        draft &&
        stats && (
          <>
            <span className={cn("mr-1 text-xs tabular-nums text-muted-foreground", volume === "high" && "text-warning")}>
              {t("page.panels", { count: draft.panels.length })}
            </span>
            {!inDock && draft.panels.length > 1 && (
              <Button variant="ghost" onClick={() => setOpened(allClosed ? new Set(draft.panels.map((p) => p.key)) : new Set())}>
                <IconSwap state={allClosed}>{allClosed ? <ChevronsUpDown /> : <ChevronsDownUp />}</IconSwap>
                {allClosed ? t("page.expandAll") : t("page.collapseAll")}
              </Button>
            )}
            <Button onClick={() => insertPanel(draft.panels.length)}>
              <Plus />
              {t("page.add")}
            </Button>
          </>
        )
      }
    >
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t("page.failed")}
        </p>
      ) : !draft || !stats ? (
        // Mêmes cases repliées : cadre, flèche, « Case n », résumé, boutons.
        <SkeletonStatus label={t("page.loading")} className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center gap-2 rounded-xl border bg-card py-2 pr-2 pl-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1 text-sm">
                <Skeleton className="size-4 shrink-0 rounded" />
                <SkeletonLine className="shrink-0" width="w-12" />
                <SkeletonLine className="min-w-0 flex-1" width={widthAt(index)} />
              </div>
              <Skeleton className="size-7 shrink-0 rounded-md opacity-60" />
            </div>
          ))}
        </SkeletonStatus>
      ) : (
        <div className="space-y-4">
          {volume === "high" && settings?.pageWordsMax && (
            <p className="flex items-center gap-2 text-sm text-warning">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              {t("page.high", { words: stats.words, max: settings.pageWordsMax })}
            </p>
          )}

          {draft.panels.length === 0 && <SheetTabEmpty icon={LayoutPanelTop} text={t("page.empty")} />}

          {draft.panels.length > 0 && (
            <ol ref={listRef} className={inDock ? "space-y-10" : "space-y-3"}>
              {draft.panels.map((panel, index) => (
                <li key={panel.key}>
                  {inDock ? (
                    <PanelSummary
                      panel={panel}
                      number={index + 1}
                      selected={panel.key === selected}
                      onSelect={() => selectPanel(panel.key)}
                      characters={characters}
                      locations={locations}
                      settings={settings}
                    />
                  ) : (
                    <PanelEditor
                      {...editorProps(panel, index, draft.panels)}
                      open={opened.has(panel.key)}
                      onToggle={() => {
                        const next = new Set(opened);
                        if (!next.delete(panel.key)) next.add(panel.key);
                        setOpened(next);
                      }}
                    />
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Second affichage : la case choisie, à modifier dans l'inspecteur. */}
      {inDock &&
        slot.element &&
        draft &&
        selectedIndex >= 0 &&
        createPortal(
          <div className="px-4 py-4">
            <PanelEditor {...editorProps(draft.panels[selectedIndex], selectedIndex, draft.panels)} open inspector onToggle={() => setSelected(null)} />
          </div>,
          slot.element,
        )}

      <MovePanelDialog
        number={moving === null ? 0 : moving + 1}
        open={moving !== null}
        pages={otherPages}
        onClose={() => setMoving(null)}
        onConfirm={async (pageId) => {
          if (moving === null) return;
          await onMovePanel(moving, pageId);
          setMoving(null);
        }}
      />
    </CollapsibleCard>
  );
}

// ----------------------------------------------------------------------------
// Une case
// ----------------------------------------------------------------------------

interface PanelEditorProps {
  panel: DraftPanel;
  number: number;
  open: boolean;
  /** Dans l'inspecteur : tous les champs, sans cadre ni repli. */
  inspector?: boolean;
  onToggle: () => void;
  first: boolean;
  last: boolean;
  characters: Character[];
  locations: Location[];
  settings: MangaSettings | null;
  canMove: boolean;
  onChange: (update: (panel: DraftPanel) => DraftPanel) => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onInsertAfter: () => void;
  onDelete: () => void;
  onMoveToPage: () => void;
}

function PanelEditor(props: PanelEditorProps) {
  const { panel, number, open, characters, locations, settings, onChange } = props;
  const { t } = useTranslation("manga");
  const hasDetails = Boolean(panel.setting || panel.locationId || panel.moment || panel.artistNotes || panel.continuity);
  const { ref: textsRef, capture } = useMoveAnimation<HTMLDivElement>(panel.texts.map((x) => x.key).join("|"));
  const moveText = (index: number, to: number, key: string) => {
    capture(key);
    onChange((p) => ({ ...p, texts: moveItem(p.texts, index, to) }));
  };
  // Fermés par défaut ; le point bleu signale qu'ils sont remplis.
  const stats = textStats(panel.texts);
  const volume = panelVolume(stats, settings);
  const nameOf = (id: string | null) => {
    const c = id ? characters.find((x) => x.id === id) : undefined;
    return c ? fullName(c) || "—" : "—";
  };
  const set = <K extends keyof DraftPanel>(key: K, value: DraftPanel[K]) => onChange((p) => ({ ...p, [key]: value }));
  const setText = (key: string, update: (text: DraftText) => DraftText) =>
    onChange((p) => ({ ...p, texts: p.texts.map((x) => (x.key === key ? update(x) : x)) }));
  const present = new Set(panel.characters.map((c) => c.characterId));
  // Suppression : on demande d'abord ; l'élément va à la corbeille à l'enregistrement de la fiche.
  const [confirming, setConfirming] = useState<{ kind: "panel" } | { kind: "text"; key: string } | null>(null);
  // Locuteur proposé : le premier personnage de la case.
  const defaultSpeaker = panel.characters[0]?.characterId ?? null;

  const menu: MenuItem[] = [
    { id: "insert", label: t("panel.insertAfter"), icon: Plus, run: props.onInsertAfter },
    { id: "duplicate", label: t("panel.duplicate"), icon: Copy, run: props.onDuplicate },
    ...(props.canMove ? [{ id: "move", label: t("panel.moveTo"), icon: ArrowRightLeft, run: props.onMoveToPage }] : []),
    { id: "delete", label: t("panel.delete"), icon: Trash2, danger: true, separated: true, run: () => setConfirming({ kind: "panel" }) },
  ];

  const tools = (
    <>
      <span
        className={cn("flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground", volume === "high" && "font-medium text-warning")}
        title={volume === "high" && settings?.panelWordsMax ? t("panel.high", { words: stats.words, max: settings.panelWordsMax }) : undefined}
      >
        {volume === "high" && <AlertTriangle className="size-3.5" aria-hidden="true" />}
        {volume === "empty" ? t("panel.silent") : t("words", { count: stats.words, value: stats.words.toLocaleString() })}
      </span>
      <div className="flex shrink-0 items-center">
        <IconButton label={t("panel.moveUp")} disabled={props.first} onClick={() => props.onMove(number - 2)}>
          <ChevronUp />
        </IconButton>
        <IconButton label={t("panel.moveDown")} disabled={props.last} onClick={() => props.onMove(number)}>
          <ChevronDown />
        </IconButton>
        <ActionMenu label={t("panel.menu")} items={menu} className="size-7" />
      </div>
    </>
  );

  // Dans l'inspecteur (étroit) : un champ sous l'autre, tous alignés à gauche ; ailleurs, deux par ligne.
  const pairs = props.inspector ? "grid gap-3" : "grid gap-3 sm:grid-cols-2";

  const body = (
    <>
      {/* Ce que montre la case */}
      <div className="space-y-3">
        <Labeled label={t("panel.action")}>
          <textarea rows={2} value={panel.action} placeholder={t("panel.actionPlaceholder")} onChange={(e) => set("action", e.target.value)} className={area} />
        </Labeled>
        <div className={pairs}>
          <Labeled label={t("panel.framing")}>
            <select value={panel.framing} onChange={(e) => set("framing", e.target.value as DraftPanel["framing"])} className={select}>
              <option value="">—</option>
              {FRAMINGS.map((f) => (
                <option key={f} value={f}>
                  {t(`framing.${f}`)}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label={t("panel.rhythm")}>
            <select value={panel.rhythm ?? ""} onChange={(e) => set("rhythm", (e.target.value || null) as DraftPanel["rhythm"])} className={select}>
              <option value="">—</option>
              {RHYTHMS.map((r) => (
                <option key={r} value={r}>
                  {t(`rhythmShort.${r}`)}
                </option>
              ))}
            </select>
          </Labeled>
        </div>
      </div>

      {/* Personnages présents, avec leur état : repliés par défaut, comme « Détails ». */}
      <Fold
        title={t("panel.characters")}
        help={t("panel.charactersHelp")}
        actions={
          <CheckListSelect
            label={t("panel.addCharacter")}
            options={characters.map((c) => ({ value: c.id, label: fullName(c) || "—" }))}
            selected={[...present]}
            onToggle={(id, checked) =>
              onChange((p) => ({
                ...p,
                characters: checked ? [...p.characters, { characterId: id, state: "" }] : p.characters.filter((c) => c.characterId !== id),
              }))
            }
            className={cn(select, "w-full")}
          />
        }
      >
        {panel.characters.length === 0 && <FoldEmpty icon={UserRound} text={t("panel.noCharacters")} />}
        {panel.characters.map((c) => (
          <div key={c.characterId} className="flex items-center gap-2">
            <span className="w-32 shrink-0 truncate text-sm font-medium" title={nameOf(c.characterId)}>
              {nameOf(c.characterId)}
            </span>
            <input
              aria-label={`${t("panel.state")} : ${nameOf(c.characterId)}`}
              value={c.state}
              maxLength={300}
              placeholder={t("panel.statePlaceholder")}
              onChange={(e) =>
                onChange((p) => ({ ...p, characters: p.characters.map((x) => (x.characterId === c.characterId ? { ...x, state: e.target.value } : x)) }))
              }
              className={sharedField("sm", "flex-1")}
            />
            <IconButton
              label={t("panel.removeCharacter", { name: nameOf(c.characterId) })}
              onClick={() => onChange((p) => ({ ...p, characters: p.characters.filter((x) => x.characterId !== c.characterId) }))}
            >
              <X />
            </IconButton>
          </div>
        ))}
      </Fold>

      {/* Textes de la case : repliés par défaut. */}
      <Fold
        title={t("panel.texts")}
        help={t("panel.textsHelp")}
        actions={
          <ActionMenu
            label={t("panel.addText")}
            className={cn(buttonVariants(), "w-full hover:text-primary-foreground")}
            trigger={
              <>
                <Plus className="size-3.5" />
                {t("panel.addText")}
              </>
            }
            items={PANEL_TEXT_KINDS.map((k) => ({
              id: k,
              label: t(`kind.${k}`),
              run: () => onChange((p) => ({ ...p, texts: [...p.texts, newText(k, defaultSpeaker)] })),
            }))}
          />
        }
      >
        {panel.texts.length === 0 && <FoldEmpty icon={MessageSquare} text={t("panel.noTexts")} />}
        {panel.texts.length > 0 && (
          <div ref={textsRef} className="space-y-2.5">
            {panel.texts.map((text, i) => (
              // Un texte = un petit groupe de champs, à la manière de l'inspecteur : la sorte (et qui parle)
              // avec les boutons à droite, puis le texte dans un champ normal.
              <div key={text.key} {...moveKey(text.key)} className="space-y-2 rounded-lg border p-2.5">
                <div className="flex items-center gap-1">
                  <select
                    aria-label={t("panel.textKind")}
                    value={text.kind}
                    onChange={(e) => {
                      const kind = e.target.value as PanelTextKind;
                      setText(text.key, (x) => ({
                        ...x,
                        kind,
                        characterId: kind === "dialogue" || kind === "thought" ? (x.characterId ?? defaultSpeaker) : null,
                      }));
                    }}
                    className={cn(select, "min-w-0 flex-1")}
                  >
                    {PANEL_TEXT_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {t(`kind.${k}`)}
                      </option>
                    ))}
                  </select>
                  <div className="flex shrink-0">
                    <IconButton label={t("panel.textUp")} disabled={i === 0} onClick={() => moveText(i, i - 1, text.key)}>
                      <ChevronUp />
                    </IconButton>
                    <IconButton label={t("panel.textDown")} disabled={i === panel.texts.length - 1} onClick={() => moveText(i, i + 1, text.key)}>
                      <ChevronDown />
                    </IconButton>
                    <IconButton label={t("panel.textDelete")} danger onClick={() => setConfirming({ kind: "text", key: text.key })}>
                      <X />
                    </IconButton>
                  </div>
                </div>
                {(text.kind === "dialogue" || text.kind === "thought") && (
                  <select
                    aria-label={t("panel.speaker")}
                    value={text.characterId ?? ""}
                    onChange={(e) => setText(text.key, (x) => ({ ...x, characterId: e.target.value || null }))}
                    className={select}
                  >
                    <option value="">{t("panel.speaker")}</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {fullName(c) || "—"}
                      </option>
                    ))}
                  </select>
                )}
                <textarea
                  aria-label={t(`kind.${text.kind}`)}
                  rows={2}
                  value={text.content}
                  placeholder={t(`kindPlaceholder.${text.kind}`)}
                  onChange={(e) => setText(text.key, (x) => ({ ...x, content: e.target.value }))}
                  className={cn(area, "block min-h-16", text.kind === "thought" && "italic", text.kind === "sfx" && "font-semibold tracking-wide uppercase")}
                />
              </div>
            ))}
          </div>
        )}
      </Fold>

      {/* Détails : lieu, moment, décor, indications, continuité */}
      <Fold title={t("panel.more")} marked={hasDetails}>
        <div className={pairs}>
          <Labeled label={t("panel.location")}>
            <select value={panel.locationId ?? ""} onChange={(e) => set("locationId", e.target.value || null)} className={select}>
              <option value="">{t("panel.noLocation")}</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label={t("panel.moment")}>
            <input
              value={panel.moment}
              maxLength={300}
              placeholder={t("panel.momentPlaceholder")}
              onChange={(e) => set("moment", e.target.value)}
              className={sharedField("sm")}
            />
          </Labeled>
          <Labeled label={t("panel.setting")} help={t("panel.settingPlaceholder")}>
            <textarea
              rows={2}
              value={panel.setting}
              placeholder={t("panel.settingExample")}
              onChange={(e) => set("setting", e.target.value)}
              className={area}
            />
          </Labeled>
          <Labeled label={t("panel.notes")} help={t("panel.notesPlaceholder")}>
            <textarea
              rows={2}
              value={panel.artistNotes}
              placeholder={t("panel.notesExample")}
              onChange={(e) => set("artistNotes", e.target.value)}
              className={area}
            />
          </Labeled>
          <div className={props.inspector ? undefined : "sm:col-span-2"}>
            <Labeled label={t("panel.continuity")} help={t("panel.continuityPlaceholder")}>
              <textarea
                rows={2}
                value={panel.continuity}
                placeholder={t("panel.continuityExample")}
                onChange={(e) => set("continuity", e.target.value)}
                className={area}
              />
            </Labeled>
          </div>
        </div>
      </Fold>
    </>
  );

  const confirmDialog = (
    <ConfirmDialog
      open={confirming !== null}
      title={confirming?.kind === "panel" ? t("panel.deleteTitle", { number }) : t("panel.textDeleteTitle")}
      description={t("panel.deleteBody")}
      confirmLabel={t("panel.deleteConfirm")}
      onCancel={() => setConfirming(null)}
      onConfirm={async () => {
        const what = confirming;
        setConfirming(null);
        if (what?.kind === "panel") props.onDelete();
        else if (what?.kind === "text") onChange((p) => ({ ...p, texts: p.texts.filter((x) => x.key !== what.key) }));
      }}
    />
  );

  if (props.inspector)
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums">{t("panel.title", { number })}</span>
          {tools}
        </div>
        {body}
        {confirmDialog}
      </div>
    );

  return (
    // Chaque case dans son cadre, séparée des autres.
    <article {...moveKey(panel.key)} className={cn("overflow-hidden rounded-xl border bg-card", volume === "high" && "border-warning/60 bg-warning/5")}>
      {/* Le survol éclaire toute la ligne de titre, pas seulement son nom. */}
      <header className="flex items-center gap-2 py-2 pr-2 pl-3 transition-colors hover:bg-muted/50">
        <button
          type="button"
          aria-expanded={open}
          onClick={props.onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <IconSwap state={open}>
            {open ? (
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
          </IconSwap>
          <span className="shrink-0 text-sm font-semibold tabular-nums">{t("panel.title", { number })}</span>
        </button>
        {tools}
      </header>

      {open && <div className="space-y-5 border-t px-4 py-4">{body}</div>}
      {confirmDialog}
    </article>
  );
}

/** Couleur de la pastille de chaque type de texte. */
// ----------------------------------------------------------------------------
// Une case en lecture (second affichage : elle se modifie dans l'inspecteur)
// ----------------------------------------------------------------------------

function PanelSummary({
  panel,
  number,
  selected,
  onSelect,
  characters,
  locations,
  settings,
}: {
  panel: DraftPanel;
  number: number;
  selected: boolean;
  onSelect: () => void;
  characters: Character[];
  locations: Location[];
  settings: MangaSettings | null;
}) {
  const { t } = useTranslation("manga");
  const stats = textStats(panel.texts);
  const volume = panelVolume(stats, settings);
  const nameOf = (id: string | null) => {
    const c = id ? characters.find((x) => x.id === id) : undefined;
    return c ? fullName(c) || "—" : null;
  };
  const names = panel.characters.map((c) => nameOf(c.characterId)).filter((name): name is string => name !== null);
  const location = panel.locationId ? locations.find((l) => l.id === panel.locationId)?.name : undefined;

  const tc = useTranslation("characters").t;
  const keyInfo = [
    ...(panel.framing ? [{ key: "framing", label: t("panel.framing"), value: t(`framing.${panel.framing}`) }] : []),
    ...(panel.rhythm ? [{ key: "rhythm", label: t("panel.rhythm"), value: t(`rhythmShort.${panel.rhythm}`) }] : []),
    ...(location ? [{ key: "location", label: t("panel.location"), value: location }] : []),
    ...(names.length > 0 ? [{ key: "characters", label: t("panel.characters"), value: names.join(", ") }] : []),
  ];

  return (
    // Lecture épurée, comme « Informations » d'une fiche : le titre de la case et « Modifier »,
    // les informations clés en grille, l'action, puis les textes. « Modifier » ouvre la case
    // dans l'inspecteur.
    <section {...moveKey(panel.key)} className="space-y-4 rounded-lg">
      <div className="flex items-center gap-3 border-b pb-3">
        <h3 className={cn("text-lg font-semibold tabular-nums", selected && "text-primary")}>{t("panel.title", { number })}</h3>
        <span className={cn("flex items-center gap-1 text-xs text-muted-foreground tabular-nums", volume === "high" && "font-medium text-warning")}>
          {volume === "high" && <AlertTriangle className="size-3.5" aria-hidden="true" />}
          {volume === "empty" ? t("panel.silent") : t("words", { count: stats.words, value: stats.words.toLocaleString() })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSelect}
          aria-pressed={selected}
          title={t("panel.editInInspector")}
          className="-mr-2 ml-auto text-primary"
        >
          <Pencil />
          {tc("inspector.edit")}
        </Button>
      </div>

      {keyInfo.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 @2xl:grid-cols-4">
          {keyInfo.map((row) => (
            <div key={row.key} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{row.label}</dt>
              <dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {panel.action.trim() ? (
        <p className="rounded-r-lg border-l-2 border-primary/50 bg-muted/40 px-4 py-3 text-[0.95rem] leading-7 whitespace-pre-line [overflow-wrap:anywhere]">
          {panel.action}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground italic">{t("panel.noAction")}</p>
      )}

      {panel.texts.length > 0 && (
        <dl className="space-y-3">
          {panel.texts.map((text) => {
            const speaker = text.kind === "dialogue" || text.kind === "thought" ? nameOf(text.characterId) : null;
            return (
              <div key={text.key} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className={cn("size-2 shrink-0 rounded-full", kindTint(text.kind))} aria-hidden="true" />
                  {t(`kind.${text.kind}`)}
                  {speaker && <span className="font-medium text-foreground">· {speaker}</span>}
                </dt>
                <dd className="mt-0.5 pl-3.5 text-[0.95rem] leading-7 whitespace-pre-line [overflow-wrap:anywhere]">{text.content.trim() || "—"}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

function kindTint(kind: PanelTextKind): string {
  switch (kind) {
    case "dialogue":
      return "bg-sky-500";
    case "thought":
      return "bg-violet-500";
    case "narration":
      return "bg-amber-500";
    case "sfx":
      return "bg-rose-500";
    default:
      return "bg-emerald-500";
  }
}

/**
 * Groupe repliable d'une case (Personnages, Textes, Détails) : replié par
 * défaut ; le titre montre le nombre d'éléments (ou un point s'il y a
 * quelque chose) pour savoir s'il vaut la peine de l'ouvrir.
 */
function Fold({
  title,
  help,
  marked,
  actions,
  children,
}: {
  title: string;
  help?: string;
  marked?: boolean;
  /** Bouton pour ajouter : sous le titre, sur toute la ligne, quand le groupe est ouvert. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t pt-3">
      <div className="flex min-h-8 items-center gap-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <IconSwap state={open}>{open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</IconSwap>
          {title}
          {!open && marked && <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />}
        </button>
        {help && <InfoTip>{help}</InfoTip>}
      </div>
      {/* Bouton pour ajouter : sous le titre, sur toute la ligne. */}
      {open && actions && <div className="mt-2 flex flex-col gap-2 [&>*]:w-full">{actions}</div>}
      {open && <div className="mt-3 space-y-1.5">{children}</div>}
    </section>
  );
}

/** Groupe vide : un cadre avec une icône et un texte, sans bouton (le bouton est au-dessus, à droite). */
function FoldEmpty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
      <Icon className="size-5 opacity-60" aria-hidden="true" />
      {text}
    </div>
  );
}

function Labeled({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-5 items-center gap-1 text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        {help && <InfoTip>{help}</InfoTip>}
      </div>
      {children}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-4",
        danger && "hover:text-destructive",
      )}
    >
      {children}
    </button>
  );
}

// ----------------------------------------------------------------------------
// Déplacer une case vers une autre page
// ----------------------------------------------------------------------------

function MovePanelDialog({
  number,
  open,
  pages,
  onClose,
  onConfirm,
}: {
  number: number;
  open: boolean;
  pages: Array<{ id: string; label: string }>;
  onClose: () => void;
  onConfirm: (pageId: string) => Promise<void>;
}) {
  const { t } = useTranslation(["manga", "common"]);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "manga:page");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          setError(null);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("panel.moveToTitle", { number })}</DialogTitle>
        </DialogHeader>
        {pages.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("panel.noOtherPage")}</p>
        ) : (
          <select aria-label={t("panel.moveTo")} value={target} onChange={(e) => setTarget(e.target.value)} className={cn(select, "h-9")}>
            <option value="">—</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            disabled={!target || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm(target);
                setTarget("");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <IconSwap state={busy}>{busy ? <LoadingDots /> : <ArrowRightLeft />}</IconSwap>
            {t("panel.moveToConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
