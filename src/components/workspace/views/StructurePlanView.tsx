import { NumberStepper } from "@/components/common/NumberStepper";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type ReactNode, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CornerDownRight, IdCard, ListOrdered, ListTree, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StructureLevelsEditor } from "@/components/structure/StructureLevelsEditor";
import { InfoTip } from "@/components/common/InfoTip";
import { StructureTemplatePicker } from "@/components/structure/StructureTemplatePicker";
import { useStructureLabels } from "@/components/structure/useProjectStructure";
import { useStructureStore } from "@/stores/structureStore";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { api } from "@/lib/api";
import { announceDeletion } from "@/lib/trash";
import {
  buildStructureTree,
  countByLevel,
  flattenVisible,
  levelOf,
  MAX_NUMBER,
  newNodeName,
  structureNodeTabId,
  type StructureTreeNode,
} from "@/lib/structure";
import { useUnsavedChanges } from "@/lib/unsavedChanges";
import { TreeGuides } from "@/components/common/TreeGuides";
import { cn } from "@/lib/utils";
import { useProjectPlot } from "@/stores/plotStore";
import type { Project, StructureNode, StructureTemplateId } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { doubleClickHint, onRowDoubleClick } from "@/lib/doubleClick";
import { IconSwap } from "@/components/common/IconSwap";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";
import { fieldBase } from "@/components/ui/field";

/**
 * Au-delà de ce nombre de lignes affichées, le plan ne crée que les lignes
 * visibles (et quelques-unes autour) : un découpage de milliers d'éléments
 * figeait GANIS. En dessous, toutes les lignes sont là, comme avant
 * (recherche dans la page, lecteurs d'écran).
 */
const VIRTUAL_FROM = 300;
/** Hauteur d'une ligne repliée (40 px et son trait), avant mesure. */
const ROW_HEIGHT = 41;

const fieldClass = fieldBase;

interface StructurePlanViewProps {
  project: Project;
  feature: WorkspaceFeature;
  /** Ouvre un onglet (fiche d'un élément). */
  onOpenFeature?: (featureId: string) => void;
}

/** Élément en cours de modification (titre, résumé, numérotation). */
interface Draft {
  id: string;
  title: string;
  summary: string;
  numbered: boolean;
  /** Numéro choisi (numérotation non automatique), en texte. */
  number: string;
  /** Valeurs enregistrées, pour savoir s'il y a des modifications. */
  savedTitle: string;
  savedSummary: string;
  savedNumbered: boolean;
  savedNumber: string;
}

/**
 * Plan du récit : le découpage du projet, en arbre.
 *
 * Les niveaux portent les noms du modèle de découpage (Partie › Chapitre ›
 * Scène pour un roman, Acte › Séquence › Scène pour un film…) ou ceux
 * choisis par l'utilisateur (« Personnaliser » : noms, numérotation, 1 à 5
 * niveaux).
 *
 * Numéros (« Chapitre 3 ») : par défaut, chaque élément garde celui reçu
 * à sa création (modifiable ; « Renuméroter » les remet dans l'ordre). Avec
 * la numérotation automatique (paramètres du projet), ils suivent l'ordre
 * du plan. Le titre est facultatif.
 *
 * Chaque action (ajout, déplacement, suppression) est enregistrée tout de
 * suite. Seule la modification du titre et du résumé passe par
 * « Enregistrer », avec le point ● sur l'onglet tant qu'elle est en cours.
 */
export function StructurePlanView({ project, feature, onOpenFeature }: StructurePlanViewProps) {
  const { t, i18n } = useTranslation(["structure", "common"]);
  const { t: tp } = useTranslation("plot");
  // Événements de la trame racontés dans chaque élément (repère dans le plan).
  const { data: plot } = useProjectPlot(project.id);
  const plotCounts = new Map<string, number>();
  for (const event of plot?.events ?? []) if (event.nodeId) plotCounts.set(event.nodeId, (plotCounts.get(event.nodeId) ?? 0) + 1);
  const usesPlot = plotCounts.size > 0;

  const structure = useStructureStore((state) => (state.projectId === project.id ? state.structure : null));
  const loadError = useStructureStore((state) => (state.projectId === project.id ? state.error : null));
  const fetchStructure = useStructureStore((state) => state.fetchStructure);
  const focus = useStructureStore((state) => state.focus);
  const clearFocus = useStructureStore((state) => state.clearFocus);

  // Erreurs d'action en notification : le plan ne bouge pas.
  const setActionError = (message: string | null) => {
    if (message) notifyError(message, "structure:plan");
  };
  const [busy, setBusy] = useState(false);

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<StructureTreeNode | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [renumbering, setRenumbering] = useState(false);
  /** Élément montré après un clic dans l'arborescence du panneau latéral. */
  const [highlight, setHighlight] = useState<string | null>(null);
  /** Élément qui vient d'être ajouté : montré dès qu'il apparaît dans le plan. */
  const [reveal, setReveal] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------------------
  // Chargement
  // ---------------------------------------------------------------------------

  // Découpage partagé (voir `structureStore`) : l'arborescence du panneau
  // latéral, les fiches et les relations voient chaque modification.
  const load = useCallback(() => fetchStructure(project.id), [fetchStructure, project.id]);

  // Rechargé aussi quand le type du projet change (paramètres du projet) :
  // un modèle qui suit le type change avec lui.
  useEffect(() => {
    void load();
  }, [load, project.type]);

  /** Exécute une action puis recharge le découpage. */
  async function run<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setActionError(null);

    try {
      const result = await action();
      await load();
      return result;
    } catch (e) {
      setActionError(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Modification du titre et du résumé
  // ---------------------------------------------------------------------------

  const dirty =
    draft !== null &&
    (draft.title !== draft.savedTitle || draft.summary !== draft.savedSummary || draft.numbered !== draft.savedNumbered || draft.number !== draft.savedNumber);

  async function saveDraft(): Promise<boolean> {
    if (!draft) return true;

    setDraftError(null);

    try {
      const number = draft.number.trim() === "" ? undefined : Number(draft.number);

      if (number !== undefined && (!Number.isInteger(number) || number < 0 || number > MAX_NUMBER)) {
        setDraftError(t("plan.edit.numberInvalid", { max: MAX_NUMBER }));
        return false;
      }

      const saved = await api.updateStructureNode(project.id, draft.id, {
        title: draft.title,
        summary: draft.summary,
        numbered: draft.numbered,
        number: draft.number !== draft.savedNumber ? number : undefined,
      });

      setDraft(null);
      await load();

      return saved.id === draft.id;
    } catch (e) {
      setDraftError(errorText(e));
      return false;
    }
  }

  // Point ● sur l'onglet et question à la fermeture tant qu'une
  // modification est en cours.
  useUnsavedChanges({
    dirty,
    save: saveDraft,
    revision: draft ? `${draft.title}\u0000${draft.summary}\u0000${draft.numbered}\u0000${draft.number}` : null,
  });

  function startEditing(node: StructureNode) {
    setDraftError(null);
    const number = numbers.get(node.id);
    const shown = number === undefined ? "" : String(number);

    setDraft({
      id: node.id,
      title: node.title,
      summary: node.summary,
      numbered: node.numbered,
      number: shown,
      savedTitle: node.title,
      savedSummary: node.summary,
      savedNumbered: node.numbered,
      savedNumber: shown,
    });
  }

  // Seulement à l'ouverture d'un nouvel élément.
  const draftId = draft?.id;
  useEffect(() => {
    if (draftId) {
      titleInputRef.current?.focus();
    }
  }, [draftId]);

  function onDraftSubmit(event: FormEvent) {
    event.preventDefault();
    void saveDraft();
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  const { levels, numbers, headingOf, colorOf } = useStructureLabels(structure);
  const autoNumbering = structure?.autoNumbering ?? false;

  // Clic dans l'arborescence du panneau latéral : l'élément est déplié,
  // montré et ouvert (sauf modification en cours sur un autre élément).
  useEffect(() => {
    if (!focus || !structure) return;

    const node = structure.nodes.find((n) => n.id === focus.nodeId);
    clearFocus();
    if (!node) return;

    const byId = new Map(structure.nodes.map((n) => [n.id, n]));
    setCollapsed((current) => {
      const next = new Set(current);
      for (let parent = node.parentId; parent; parent = byId.get(parent)?.parentId ?? null) {
        next.delete(parent);
      }
      return next;
    });
    setHighlight(node.id);

    if (!dirty) {
      startEditing(node);
    }

    setReveal(node.id);
    // Seulement à chaque nouvelle demande.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, structure]);

  // Le repère disparaît après quelques secondes.
  useEffect(() => {
    if (!highlight) return;
    const timer = window.setTimeout(() => setHighlight(null), 2500);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  /** « Renuméroter » : remet tous les numéros dans l'ordre du plan. */
  async function renumber() {
    setRenumbering(false);
    await run(() => api.renumberStructure(project.id));
  }

  /** Nom d'un niveau (« Chapitre »), même au-delà du dernier niveau. */
  const levelName = (level: number) => levelOf(levels, level)?.one ?? "";

  /**
   * Ajoute un élément sans titre (il s'appelle « Chapitre 4 » d'après sa
   * place). `afterId` : juste après cet élément, sinon à la fin du parent.
   */
  async function addNode(parentId: string | null, level: number, afterId: string | null = null) {
    if (!structure) return;

    const created = await run(() => api.createStructureNode(project.id, { parentId, level, afterId }));

    if (created && parentId) {
      setCollapsed((current) => {
        const next = new Set(current);
        next.delete(parentId);
        return next;
      });
    }
    // Ajouté à la fin, souvent hors de vue : le plan défile jusqu'à lui.
    if (created) {
      setReveal(created.id);
      setHighlight(created.id);
    }
  }

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  }

  async function confirmDelete() {
    if (!toDelete) return;

    const id = toDelete.id;
    const label = headingOf(toDelete).label;
    setToDelete(null);

    if (draft?.id === id) {
      setDraft(null);
    }

    await run(async () => {
      const trashId = await api.deleteStructureNode(project.id, id);
      announceDeletion(project.id, trashId, "structureNode", label);
    });
  }

  async function changeTemplate(template: StructureTemplateId | null) {
    await run(() => api.setStructureTemplate(project.id, template));
  }

  // ---------------------------------------------------------------------------
  // Affichage
  // ---------------------------------------------------------------------------

  const roots = useMemo(() => (structure ? buildStructureTree(structure.nodes) : []), [structure]);
  const rows = useMemo(() => flattenVisible(roots, collapsed), [roots, collapsed]);
  // Déplacement d'un élément du plan : on le suit des yeux (voir useMoveAnimation).
  const { ref: treeRef, capture } = useMoveAnimation<HTMLDivElement>(rows.map((node) => node.id).join("|"));
  const counts = useMemo(() => (structure ? countByLevel(structure.nodes, Math.max(levels.length, 1)) : []), [structure, levels.length]);

  /**
   * Frères (même parent, dans l'ordre du plan), pour savoir si on peut monter
   * ou descendre. Calculés une fois pour tout l'arbre : filtrer tous les
   * éléments à chaque ligne coûtait des millions de comparaisons sur un
   * grand découpage.
   */
  const siblingsById = useMemo(() => {
    const byId = new Map<string, StructureTreeNode[]>();
    const walk = (list: StructureTreeNode[]) => {
      for (const node of list) {
        byId.set(node.id, list);
        walk(node.children);
      }
    };
    walk(roots);
    return byId;
  }, [roots]);
  const siblingsOf = (node: StructureTreeNode) => siblingsById.get(node.id) ?? roots;

  // Grand découpage : seules les lignes visibles sont créées (voir VIRTUAL_FROM).
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = rows.length > VIRTUAL_FROM;
  /** Distance entre le haut de la zone qui défile et le début du plan (en-têtes au-dessus). */
  const [scrollMargin, setScrollMargin] = useState(0);
  const virtualizer = useVirtualizer({
    count: virtual ? rows.length : 0,
    enabled: virtual,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index]?.id ?? index,
    overscan: 12,
    scrollMargin,
  });

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const tree = treeRef.current;
    if (!virtual || !scroller || !tree) return;
    const update = () => setScrollMargin(tree.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop);
    update();
    // Les en-têtes changent de hauteur (niveaux, modèle) : la marge suit.
    const observer = new ResizeObserver(update);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    return () => observer.disconnect();
  }, [virtual, treeRef]);

  // Élément à montrer (ajouté, ou choisi dans l'arborescence latérale) : le
  // plan défile jusqu'à lui, une fois ses parents dépliés.
  useEffect(() => {
    if (!reveal) return;
    if (virtual) {
      const index = rows.findIndex((node) => node.id === reveal);
      if (index < 0) return;
      setReveal(null);
      virtualizer.scrollToIndex(index, { align: "center" });
      return;
    }
    const element = document.getElementById(`structure-node-${reveal}`);
    if (!element) return;
    setReveal(null);
    requestAnimationFrame(() => element.scrollIntoView({ block: "center", behavior: "smooth" }));
    // `virtualizer` change à chaque rendu ; seules la demande et les lignes comptent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal, rows, virtual]);

  if (loadError && !structure) {
    return (
      <Shell feature={feature} scrollRef={scrollRef}>
        <div className="rounded-lg border p-6 text-sm">
          <p role="alert" className="text-destructive">
            {loadError}
          </p>
          <Button variant="outline" className="mt-4" onClick={() => void load()}>
            {t("plan.retry")}
          </Button>
        </div>
      </Shell>
    );
  }

  if (!structure) {
    return (
      <Shell feature={feature} scrollRef={scrollRef}>
        {/* Même bloc que le plan : modèle et niveaux, boutons d’ajout, puis lignes. */}
        <SkeletonStatus label={t("plan.loading")} className="space-y-5">
          <div className="space-y-4 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-56 flex-1 space-y-2">
                <SkeletonLine className="text-sm" width="w-24" />
                <Skeleton className="h-9 rounded-md" />
              </div>
              <Skeleton className="h-8 w-40 rounded-md" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[0, 1, 2].map((level) => (
                <Skeleton key={level} className="h-7 w-28 rounded-md" />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[0, 1, 2].map((level) => (
              <Skeleton key={level} className="h-8 w-32 rounded-md" />
            ))}
          </div>
          <div className="divide-y rounded-xl border bg-card">
            {[0, 1, 1, 2, 2, 1, 0, 1, 2].map((depth, index) => (
              <div key={index} className="flex min-h-10 items-center gap-2 pr-2" style={{ paddingLeft: `${0.5 + depth * 1.5}rem` }}>
                <span className="w-6 shrink-0" />
                <Skeleton className="size-2.5 shrink-0 rounded-full" />
                <SkeletonLine className="min-w-0 flex-1 text-sm" width={widthAt(index)} />
              </div>
            ))}
          </div>
        </SkeletonStatus>
      </Shell>
    );
  }

  /** Une ligne du plan, avec son formulaire de modification ouvert sous elle. */
  const renderRow = (node: StructureTreeNode) => {
    const siblings = siblingsOf(node);
    const index = siblings.findIndex((n) => n.id === node.id);
    const isCollapsed = collapsed.has(node.id);
    const editing = draft?.id === node.id;
    const childLevel = node.level + 1;
    const heading = headingOf(node);

    return (
      <div
        key={node.id}
        {...moveKey(node.id)}
        id={`structure-node-${node.id}`}
        role="treeitem"
        aria-level={node.depth + 1}
        aria-expanded={node.children.length > 0 ? !isCollapsed : undefined}
        aria-selected={editing}
        className="relative"
      >
        <TreeGuides depth={node.depth} step={1.5} offset={1.25} subtle />
        <div
          // Double-clic sur la ligne : ouvre la fiche de l'élément
          // (le clic sur le titre, lui, le renomme).
          onDoubleClick={onOpenFeature ? onRowDoubleClick(() => onOpenFeature(structureNodeTabId(node.id))) : undefined}
          title={onOpenFeature ? doubleClickHint("openSheet") : undefined}
          className={cn(
            "group flex min-h-10 items-center gap-2 pr-2 transition-colors duration-700",
            editing && "bg-muted/40",
            highlight === node.id && "bg-primary/10",
          )}
          // Fine bande de la couleur de l'élément (ou de son niveau).
          style={{
            paddingLeft: `${0.5 + node.depth * 1.5}rem`,
            boxShadow: `inset 3px 0 0 ${colorOf(node)}`,
          }}
        >
          {node.children.length > 0 ? (
            <button
              type="button"
              onClick={() => toggle(node.id)}
              title={isCollapsed ? t("plan.toggle.expand") : t("plan.toggle.collapse")}
              aria-label={isCollapsed ? t("plan.toggle.expand") : t("plan.toggle.collapse")}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <IconSwap state={isCollapsed}>{isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</IconSwap>
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}

          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(node) }} />

          <button
            type="button"
            onClick={() => startEditing(node)}
            title={node.summary || undefined}
            className="flex min-w-0 items-baseline gap-1.5 truncate text-left text-sm hover:underline"
          >
            {heading.number !== null ? (
              <>
                <span className="shrink-0 font-semibold">{heading.prefix}</span>
                <span className="truncate">
                  <span className="text-muted-foreground">— </span>
                  {heading.title || <span className="text-muted-foreground italic">{newNodeName(levelName(node.level), i18n.language)}</span>}
                </span>
              </>
            ) : (
              <>
                <span className={cn("truncate font-semibold", !heading.title && "font-normal text-muted-foreground italic")}>
                  {heading.title || newNodeName(levelName(node.level), i18n.language) || heading.label}
                </span>
                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">{t("plan.unnumbered")}</span>
              </>
            )}
          </button>

          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            {/* Trois colonnes de largeur fixe, alignées d'une ligne à l'autre :
                        nombre d'éléments | point | nombre d'événements liés. */}
            {(() => {
              const events = plotCounts.get(node.id) ?? 0;
              const noEvents = !events && usesPlot && node.children.length === 0;
              return (
                <span className="mr-2 grid grid-cols-[2rem_0.75rem_2rem] items-center text-xs text-muted-foreground tabular-nums">
                  <span className="text-right" title={node.descendants > 0 ? t("plan.contains", { count: node.descendants }) : undefined}>
                    {node.descendants > 0 && (
                      <>
                        <span aria-hidden="true">{node.descendants}</span>
                        <span className="sr-only">{t("plan.contains", { count: node.descendants })}</span>
                      </>
                    )}
                  </span>
                  <span className="flex justify-center">
                    {events > 0 ? (
                      <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                    ) : noEvents ? (
                      <span className="size-1.5 rounded-full bg-warning" title={`${tp("plan.noEvents")} — ${tp("plan.noEventsHint")}`}>
                        <span className="sr-only">{tp("plan.noEvents")}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="text-left" title={events > 0 ? tp("plan.events", { count: events }) : undefined}>
                    {events > 0 && (
                      <>
                        <span aria-hidden="true">{events}</span>
                        <span className="sr-only">{tp("plan.events", { count: events })}</span>
                      </>
                    )}
                  </span>
                </span>
              );
            })()}

            <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              {childLevel < levels.length && (
                <IconButton
                  label={t("plan.add", { name: levelName(childLevel) })}
                  className="bg-primary text-primary-foreground hover:bg-primary/80 hover:text-primary-foreground"
                  disabled={busy}
                  onClick={() => void addNode(node.id, childLevel)}
                >
                  <Plus className="h-3.5 w-3.5" />
                </IconButton>
              )}
              <IconButton
                label={t("plan.insertAfter", { name: levelName(node.level) })}
                disabled={busy}
                onClick={() => void addNode(node.parentId, node.level, node.id)}
              >
                <CornerDownRight className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton
                label={t("plan.actions.moveUp")}
                disabled={busy || index <= 0}
                onClick={() => {
                  capture(node.id);
                  void run(() => api.moveStructureNode(project.id, node.id, "up"));
                }}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton
                label={t("plan.actions.moveDown")}
                disabled={busy || index < 0 || index >= siblings.length - 1}
                onClick={() => {
                  capture(node.id);
                  void run(() => api.moveStructureNode(project.id, node.id, "down"));
                }}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </IconButton>
              {onOpenFeature && (
                <IconButton label={t("plan.actions.open")} onClick={() => onOpenFeature(structureNodeTabId(node.id))}>
                  <IdCard className="h-3.5 w-3.5" />
                </IconButton>
              )}
              <IconButton label={t("plan.actions.edit")} onClick={() => startEditing(node)}>
                <Pencil className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton label={t("plan.actions.delete")} disabled={busy} onClick={() => setToDelete(node)} className="hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
            </span>
          </span>
        </div>

        {/* Modification du titre et du résumé */}
        {editing && draft && (
          <form onSubmit={onDraftSubmit} className="space-y-3 border-t bg-muted/20 py-4 pr-4" style={{ paddingLeft: `${2.75 + node.depth * 1.5}rem` }}>
            <div className="max-w-xl space-y-1.5">
              <Label htmlFor={`node-title-${node.id}`}>{t("plan.edit.title")}</Label>
              <Input
                id={`node-title-${node.id}`}
                ref={titleInputRef}
                value={draft.title}
                maxLength={200}
                placeholder={t("plan.edit.titlePlaceholder", {
                  label: headingOf({ ...node, title: "" }).label,
                })}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>

            {!autoNumbering && draft.numbered && levelOf(levels, node.level)?.numbering !== "none" && (
              <div className="max-w-40 space-y-1.5">
                <Label htmlFor={`node-number-${node.id}`}>{t("plan.edit.number")}</Label>
                <NumberStepper
                  id={`node-number-${node.id}`}
                  placeholder={t("common:placeholders.number")}
                  value={draft.number.trim() === "" || !Number.isFinite(Number(draft.number)) ? null : Number(draft.number)}
                  min={0}
                  max={MAX_NUMBER}
                  allowEmpty
                  onChange={(value) => setDraft({ ...draft, number: value === null ? "" : String(Math.trunc(value)) })}
                />
              </div>
            )}

            <label className="flex max-w-xl items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={draft.numbered}
                onChange={(e) => setDraft({ ...draft, numbered: e.target.checked })}
              />
              <span>
                {t("plan.edit.numbered")}
                <span className="block text-xs text-muted-foreground">{t("plan.edit.numberedHint")}</span>
              </span>
            </label>

            <div className="max-w-xl space-y-1.5">
              <Label htmlFor={`node-summary-${node.id}`}>{t("plan.edit.summary")}</Label>
              <textarea
                id={`node-summary-${node.id}`}
                rows={3}
                value={draft.summary}
                placeholder={t("plan.edit.summaryPlaceholder")}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                className={`${fieldClass} resize-y py-2 leading-6`}
              />
            </div>

            {draftError && (
              <p role="alert" className="text-sm text-destructive">
                {draftError}
              </p>
            )}

            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={!dirty}>
                {t("plan.edit.save")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(null);
                  setDraftError(null);
                }}
              >
                {t("plan.edit.cancel")}
              </Button>
            </div>
          </form>
        )}
      </div>
    );
  };

  return (
    <Shell feature={feature} scrollRef={scrollRef}>
      {/* =====================================================================
          MODÈLE ET NIVEAUX
          ===================================================================== */}
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <StructureTemplatePicker
            structure={structure}
            projectType={project.type}
            disabled={busy}
            onChange={(template) => void changeTemplate(template)}
            showHint={false}
            hintAsTip
            className="min-w-56 flex-1"
          />

          <Button
            type="button"
            size="sm"
            variant={customizing ? "secondary" : "outline"}
            aria-expanded={customizing}
            onClick={() => setCustomizing((open) => !open)}
          >
            <Settings2 className="h-3.5 w-3.5" />
            {t("levels.customize")}
          </Button>
        </div>

        {/* Niveaux, avec le nombre d'éléments de chacun */}
        <ol className="flex flex-wrap items-center gap-1.5 text-sm" aria-label={t("levels.title")}>
          {levels.map((level, index) => (
            <li key={level.id} className="flex items-center gap-1.5">
              {index > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
              <span className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: level.color }} />
                {level.other}
                <span className="text-xs text-muted-foreground tabular-nums">{counts[index] ?? 0}</span>
              </span>
            </li>
          ))}
        </ol>

        {customizing && (
          <div className="space-y-3 border-t pt-4">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold">{t("levels.title")}</h3>
              <InfoTip>{t("levels.description")}</InfoTip>
            </div>
            <StructureLevelsEditor projectId={project.id} structure={structure} levels={levels} onSaved={load} onCancel={() => setCustomizing(false)} />
          </div>
        )}
      </section>

      {/* =====================================================================
          AJOUT À LA RACINE
          ===================================================================== */}
      <div className="flex flex-wrap items-center gap-2">
        {levels.map((level, index) => (
          <Button key={level.id} size="sm" disabled={busy} aria-label={t("plan.add", { name: level.one })} onClick={() => void addNode(null, index)}>
            <Plus className="h-3.5 w-3.5" />
            {level.one}
          </Button>
        ))}

        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {autoNumbering ? null : (
            <>
              {t("numbering.autoOff")}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || structure.nodes.length === 0}
                title={t("numbering.renumberHint")}
                onClick={() => setRenumbering(true)}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                {t("numbering.renumber")}
              </Button>
            </>
          )}
        </span>
      </div>

      {/* =====================================================================
          PLAN
          ===================================================================== */}
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center">
          <ListTree className="h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm font-medium">{t("plan.empty.title")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("plan.empty.description")}</p>
        </div>
      ) : (
        <div
          ref={treeRef}
          role="tree"
          aria-label={feature.label}
          className={cn("rounded-xl border bg-card", !virtual && "divide-y")}
          style={virtual ? { position: "relative", height: virtualizer.getTotalSize() } : undefined}
        >
          {virtual
            ? virtualizer.getVirtualItems().map((item) => {
                const node = rows[item.index];
                return (
                  <div
                    key={node.id}
                    data-index={item.index}
                    ref={virtualizer.measureElement}
                    className={cn("absolute inset-x-0 top-0", item.index > 0 && "border-t")}
                    style={{ transform: `translateY(${item.start - scrollMargin}px)` }}
                  >
                    {renderRow(node)}
                  </div>
                );
              })
            : rows.map(renderRow)}
        </div>
      )}

      {/* =====================================================================
          CONFIRMATION DE RENUMÉROTATION
          ===================================================================== */}
      <Dialog role="alertdialog" open={renumbering} onOpenChange={(open) => !open && setRenumbering(false)}>
        <DialogHeader>
          <DialogTitle>{t("numbering.confirmTitle")}</DialogTitle>
          <DialogDescription>{t("numbering.confirmDescription")}</DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-6 gap-2">
          <Button variant="ghost" onClick={() => setRenumbering(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button onClick={() => void renumber()}>{t("numbering.renumber")}</Button>
        </DialogFooter>
      </Dialog>

      {/* =====================================================================
          CONFIRMATION DE SUPPRESSION
          ===================================================================== */}
      <Dialog role="alertdialog" open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogHeader>
          <DialogTitle>{t("plan.delete.title", { title: toDelete ? headingOf(toDelete).label : "" })}</DialogTitle>
          <DialogDescription>
            {toDelete && toDelete.descendants > 0 ? t("plan.delete.withChildren", { count: toDelete.descendants }) : null} {t("plan.delete.description")}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-6 gap-2">
          <Button variant="ghost" onClick={() => setToDelete(null)}>
            {t("common:actions.cancel")}
          </Button>
          <Button variant="destructive" onClick={() => void confirmDelete()}>
            {t("plan.delete.confirm")}
          </Button>
        </DialogFooter>
      </Dialog>
    </Shell>
  );
}

/** Cadre de la vue : titre, description, contenu (plus large que `ViewShell`). */
function Shell({ feature, scrollRef, children }: { feature: WorkspaceFeature; scrollRef?: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  return (
    <div ref={scrollRef} className="screen-scroll [--screen-scroll-pad:2rem] flex-1 overflow-y-auto p-8 [scrollbar-gutter:stable]">
      <div className="mx-auto max-w-4xl 2xl:max-w-6xl space-y-5">
        <div>
          <h2 className="sr-only">{feature.label}</h2>
          <p className="sr-only">{feature.description}</p>
        </div>

        {children}
      </div>
    </div>
  );
}

/** Petit bouton d'action d'une ligne, avec son nom en infobulle. */
function IconButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
      {...props}
    />
  );
}
