import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BookA,
  BookImage,
  Drama,
  Flag,
  Folder,
  Images,
  LayoutPanelTop,
  Link2,
  ListTree,
  MapPin,
  MapPinned,
  Network,
  NotebookText,
  Package,
  Paperclip,
  PawPrint,
  RefreshCw,
  RotateCcw,
  StickyNote,
  Trash2,
  UserRound,
  Zap,
  type LucideIcon,
  MessageSquare,
} from "lucide-react";
import { CoherenceTrashSection } from "@/components/coherence/CoherenceTrashSection";
import { useCoherenceAnalysis } from "@/components/coherence/useCoherenceAnalysis";
import { SelectionBar, SelectionCheckbox } from "@/components/common/SelectionBar";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { PageShell } from "@/components/workspace/views/PageShell";
import { restoreFromTrash, restoreManyFromTrash, trashLabel } from "@/lib/trash";
import { useSelection } from "@/lib/useSelection";
import { cn } from "@/lib/utils";
import { useTrashStore } from "@/stores/trashStore";
import type { TrashItem, TrashKind } from "@/types";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

const NO_ITEMS: TrashItem[] = [];

const KIND_ICONS: Record<TrashKind, LucideIcon> = {
  character: UserRound,
  location: MapPinned,
  structureNode: ListTree,
  document: Paperclip,
  note: NotebookText,
  noteFolder: Folder,
  sticky: StickyNote,
  relation: Network,
  placeLink: MapPin,
  item: Package,
  species: PawPrint,
  faction: Flag,
  people: Drama,
  magic: Zap,
  worldLink: Link2,
  mangaPanel: LayoutPanelTop,
  mangaPanelText: MessageSquare,
  glossaryTerm: BookA,
  mangaExtraPage: BookImage,
  board: Images,
};

/** Jour (« 12 octobre 2026 ») et heure (« 14:32 ») dans la langue de l'interface. */
function dayOf(iso: string, language: string) {
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
function timeOf(iso: string, language: string) {
  return new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

interface TrashViewProps {
  projectId: string;
  feature: WorkspaceFeature;
}

/**
 * Corbeille du projet : les éléments supprimés depuis moins de 30 jours,
 * à restaurer (avec tout ce qui avait disparu avec eux) ou à supprimer
 * définitivement.
 */
export function TrashView({ projectId, feature }: TrashViewProps) {
  const { t, i18n } = useTranslation("trash");
  const mine = useTrashStore((state) => state.projectId === projectId);
  const items = useTrashStore((state) => (mine ? state.items : NO_ITEMS));
  const loaded = useTrashStore((state) => mine && state.loaded);
  const error = useTrashStore((state) => (mine ? state.error : null));
  const fetchTrash = useTrashStore((state) => state.fetchTrash);
  // Signalements de cohérence ignorés (analyse partagée avec leur section, plus bas).
  const hasDismissed = (useCoherenceAnalysis(projectId).result?.dismissed.length ?? 0) > 0;
  const purge = useTrashStore((state) => state.purge);
  const empty = useTrashStore((state) => state.empty);

  const [busy, setBusy] = useState<string | null>(null);
  const [toPurge, setToPurge] = useState<TrashItem | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  /** Suppression définitive de la sélection, en attente de confirmation. */
  const [confirmPurgeSelected, setConfirmPurgeSelected] = useState(false);
  const selection = useSelection(items.map((item) => item.id));

  useEffect(() => {
    void fetchTrash(projectId);
  }, [fetchTrash, projectId]);

  // Une section par jour de suppression, du plus récent au plus ancien (comme l'historique).
  const days = useMemo(() => {
    const groups: Array<{ day: string; items: TrashItem[] }> = [];
    const sorted = [...items].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    for (const item of sorted) {
      const day = dayOf(item.deletedAt, i18n.language);
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(item);
      else groups.push({ day, items: [item] });
    }
    return groups;
  }, [items, i18n.language]);

  async function restoreSelected() {
    const ids = selection.selected;
    setBusy("selection");
    try {
      selection.drop(await restoreManyFromTrash(projectId, ids));
    } finally {
      setBusy(null);
    }
  }

  async function restore(item: TrashItem) {
    setBusy(item.id);
    try {
      await restoreFromTrash(projectId, item.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageShell
      title={feature.label}
      info={t("view.description")}
      actions={
        items.length > 0 ? (
          <div className="relative flex items-center">
            {/* Sélection : seulement quand un élément est coché, à la place de « Vider la corbeille »
                (comme la liste des notes). Hors du flux : l'en-tête et la liste ne bougent pas. */}
            {selection.count > 0 && (
              <SelectionBar selection={selection} disabled={busy !== null} inHeader>
                <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void restoreSelected()}>
                  <RotateCcw className="mr-1.5 size-3.5" />
                  {busy === "selection" ? t("view.restoring") : t("view.restoreSelected")}
                </Button>
                <Button variant="destructive" size="sm" disabled={busy !== null} onClick={() => setConfirmPurgeSelected(true)}>
                  <Trash2 className="mr-1.5 size-3.5" />
                  {t("view.purgeSelected")}
                </Button>
              </SelectionBar>
            )}
            <Button variant="destructive" className={cn(selection.count > 0 && "invisible")} onClick={() => setConfirmEmpty(true)}>
              <Trash2 className="mr-1.5 size-4" />
              {t("view.empty")}
            </Button>
          </div>
        ) : undefined
      }
    >
      {error && (
        <div role="alert" className="mb-4 flex items-center gap-3 text-sm text-destructive">
          {error}
          <Button variant="outline" size="sm" onClick={() => void fetchTrash(projectId)}>
            <RefreshCw className="mr-1.5 size-3.5" />
            {t("view.retry")}
          </Button>
        </div>
      )}

      {!loaded && !error ? (
        // Même bloc que la corbeille : jours, puis lignes (case, pastille, nom et date, boutons).
        <SkeletonStatus label={t("view.loading")} className="space-y-6">
          {[4, 2].map((rows, group) => (
            <section key={group}>
              <SkeletonLine className="mb-2 text-xs" width="w-24" />
              <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
                {Array.from({ length: rows }, (_, index) => (
                  <div key={index} className="flex items-center gap-3 px-4 py-3">
                    <Skeleton className="size-4 shrink-0 rounded" />
                    <Skeleton className="size-9 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <SkeletonLine width={widthAt(group * 4 + index)} />
                      <SkeletonLine className="text-xs" width="w-40" />
                    </div>
                    <Skeleton className="h-8 w-28 shrink-0 rounded-md" />
                    <Skeleton className="size-8 shrink-0 rounded-md" />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </SkeletonStatus>
      ) : items.length === 0 ? (
        // Rien de supprimé mais des signalements ignorés : seule leur liste s'affiche.
        hasDismissed ? null : (
          <div className="rounded-xl border border-dashed px-6 py-14 text-center text-sm text-muted-foreground">
            <Trash2 className="mx-auto mb-3 size-8 opacity-40" />
            {t("view.nothing")}
          </div>
        )
      ) : (
        <>
          <div className="space-y-6">
            {days.map((group) => (
              <section key={group.day}>
                <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase first-letter:uppercase">{group.day}</h2>
                <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
                  {group.items.map((item) => {
                    const Icon = KIND_ICONS[item.kind] ?? Trash2;
                    return (
                      <li key={item.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", selection.isSelected(item.id) && "bg-accent/60")}>
                        <SelectionCheckbox
                          selection={selection}
                          id={item.id}
                          label={t("view.select", { name: trashLabel(item.kind, item.label) })}
                          disabled={busy !== null}
                        />
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                          <Icon className="size-4 text-muted-foreground" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{trashLabel(item.kind, item.label)}</p>
                          <p className="text-xs text-muted-foreground">
                            {t(`kinds.${item.kind}`)} · {timeOf(item.deletedAt, i18n.language)}
                          </p>
                        </div>
                        <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void restore(item)}>
                          <RotateCcw className="mr-1.5 size-3.5" />
                          {busy === item.id ? t("view.restoring") : t("view.restore")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy !== null}
                          title={t("view.purge")}
                          aria-label={t("view.purgeNamed", { name: trashLabel(item.kind, item.label) })}
                          onClick={() => setToPurge(item)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      {/* Signalements de cohérence ignorés : à part, ils ne se suppriment pas. */}
      <CoherenceTrashSection projectId={projectId} />

      <ConfirmDialog
        open={toPurge !== null}
        title={t("view.purgeTitle", { name: toPurge ? trashLabel(toPurge.kind, toPurge.label) : "" })}
        description={t("view.purgeBody")}
        confirmLabel={t("view.purge")}
        onCancel={() => setToPurge(null)}
        onConfirm={async () => {
          if (!toPurge) return;
          await purge(projectId, toPurge.id);
          setToPurge(null);
        }}
      />

      <ConfirmDialog
        open={confirmPurgeSelected}
        title={t("view.purgeSelectedTitle", { count: selection.count })}
        description={t("view.purgeBody")}
        confirmLabel={t("view.purge")}
        onCancel={() => setConfirmPurgeSelected(false)}
        onConfirm={async () => {
          const ids = selection.selected;
          for (const id of ids) {
            await purge(projectId, id);
          }
          selection.drop(ids);
          setConfirmPurgeSelected(false);
        }}
      />

      <ConfirmDialog
        open={confirmEmpty}
        title={t("view.emptyTitle")}
        description={t("view.emptyBody", { count: items.length })}
        confirmLabel={t("view.empty")}
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={async () => {
          await empty(projectId);
          setConfirmEmpty(false);
        }}
      />
    </PageShell>
  );
}
