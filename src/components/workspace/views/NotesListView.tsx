import { FilterResults } from "@/components/common/FilterResults";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Folder, NotebookText, Pin, Plus, Search, Trash2 } from "lucide-react";
import { SelectionBar, SelectionCheckbox } from "@/components/common/SelectionBar";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { formatNoteDate, useFolderOptions } from "@/components/notes/FolderSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { fieldClass, PageShell } from "@/components/workspace/views/PageShell";
import { folderAndDescendants, folderPath, matchesNote, noteTabId } from "@/lib/notes";
import { errorText } from "@/lib/errors";
import { useGridColumns, useListVirtualizer, VIRTUAL_FROM } from "@/lib/useListVirtualizer";
import { useSelection } from "@/lib/useSelection";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useNoteStore, useProjectNotes } from "@/stores/noteStore";

interface NotesListViewProps {
  projectId: string;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/** Valeur du filtre « tous les dossiers ». */
const ALL = "__all__";

/** Dossier racine, dans « Déplacer vers… ». */
const ROOT = "__root__";

/** Hauteur d'une rangée de cartes et de l'espace dessous, avant mesure. */
const CARD_ROW_HEIGHT = 176;

/** Grille des cartes, toutes de la même taille : titre sur une ligne, extrait sur trois, coupés par « … ». */
const gridClass = "grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[112.5rem]:grid-cols-4";

/**
 * Toutes les notes du projet, en cartes : recherche dans le titre et le
 * début du texte, filtre par dossier (sous-dossiers compris).
 */
export function NotesListView({ projectId, feature, onOpenFeature }: NotesListViewProps) {
  const { t, i18n } = useTranslation("notes");
  const { folders, notes, loaded, error } = useProjectNotes(projectId);
  const setCreateFolder = useNoteStore((state) => state.setCreateFolder);
  const deleteNotes = useNoteStore((state) => state.deleteNotes);
  const moveNotes = useNoteStore((state) => state.moveNotes);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>(ALL);
  const folderOptions = useFolderOptions(folders);

  const visible = useMemo(() => {
    const inFolder = filter === ALL ? null : filter === "" ? new Set<string | null>([null]) : new Set<string | null>(folderAndDescendants(folders, filter));

    return notes.filter((note) => (!inFolder || inFolder.has(note.folderId ?? null)) && matchesNote(note, query));
  }, [notes, folders, filter, query]);

  // Sélection multiple : les notes système (liées aux fiches) en sont exclues.
  const selection = useSelection(visible.filter((note) => !note.system).map((note) => note.id));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function moveSelected(folderId: string | null) {
    const ids = selection.selected;
    setBusy(true);
    try {
      await moveNotes(projectId, ids, folderId);
      toast({ tone: "success", message: t("list.moved", { count: ids.length }) });
      selection.clear();
    } catch (error) {
      toast({ tone: "error", message: errorText(error) });
    } finally {
      setBusy(false);
    }
  }

  // Très nombreuses notes : seules les rangées de cartes visibles sont créées.
  const listRef = useRef<HTMLDivElement>(null);
  const columns = useGridColumns();
  const virtual = visible.length > VIRTUAL_FROM;
  const rowCount = Math.ceil(visible.length / columns);
  const { virtualizer, scrollMargin } = useListVirtualizer({
    listRef,
    count: rowCount,
    enabled: virtual,
    estimateSize: () => CARD_ROW_HEIGHT,
    getItemKey: (index) => visible[index * columns]?.id ?? index,
  });

  function newNote() {
    setCreateFolder(filter !== ALL && filter !== "" ? filter : null);
    onOpenFeature("notes.create");
  }

  function renderCard(note: (typeof visible)[number]) {
    const path = folderPath(folders, note.folderId);
    return (
      <>
        {!note.system && (
          <span className="absolute top-4 right-4 z-10 flex">
            <SelectionCheckbox selection={selection} id={note.id} label={t("list.select", { name: note.title || t("untitled") })} disabled={busy} />
          </span>
        )}
        <button
          type="button"
          onClick={() => onOpenFeature(noteTabId(note.id))}
          className={cn(
            "flex h-full w-full flex-col gap-2.5 rounded-xl border bg-card p-5 text-left shadow-sm transition-colors hover:border-primary/50 hover:bg-accent/40",
            selection.isSelected(note.id) && "border-primary/60 bg-accent/60",
          )}
        >
          {/* À droite du titre, la place de la case à cocher. */}
          <div className="flex min-w-0 items-center gap-2 pr-7">
            <span
              className={cn("min-w-0 flex-1 truncate text-base font-medium", !note.title && "text-muted-foreground italic")}
              title={note.title || undefined}
            >
              {note.title || t("untitled")}
            </span>
            {note.pinned && <Pin aria-label={t("list.pinned")} className="size-3.5 shrink-0 text-primary" />}
          </div>
          <p className="line-clamp-3 h-[3lh] text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {note.excerpt || <span className="italic">{t("list.noExcerpt")}</span>}
          </p>
          {/* Pied, séparé par un trait sur toute la largeur : dossier et date. */}
          <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span className="flex min-w-0 items-center gap-1">
              {path.length > 0 && (
                <>
                  <Folder className="size-3 shrink-0" />
                  <span className="truncate">{path.map((folder) => folder.name).join(" / ")}</span>
                </>
              )}
            </span>
            <span className="shrink-0">{formatNoteDate(note.updatedAt, i18n.language)}</span>
          </div>
        </button>
      </>
    );
  }

  return (
    <PageShell
      title={feature.label}
      description={loaded ? t("list.count", { count: notes.length }) : <SkeletonLine className="text-sm leading-6" width="w-24" />}
      actions={
        <div className="relative flex items-center">
          {/* Sélection : seulement quand une note est cochée, à la place de « Nouvelle note »
              (la barre ne tiendrait pas à côté). Hors du flux : l'en-tête et la liste ne bougent pas. */}
          {selection.count > 0 && (
            <SelectionBar selection={selection} disabled={busy} inHeader>
              <select
                aria-label={t("list.moveTo")}
                value=""
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value) void moveSelected(value === ROOT ? null : value);
                }}
                className={cn(fieldClass, "h-8 w-44")}
              >
                <option value="">{t("list.moveTo")}</option>
                <option value={ROOT}>{t("list.rootOnly")}</option>
                {folderOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Button variant="destructive" size="sm" disabled={busy} onClick={() => setConfirmDelete(true)}>
                <Trash2 className="mr-1.5 size-3.5" />
                {t("list.deleteSelected")}
              </Button>
            </SelectionBar>
          )}
          <Button onClick={newNote} className={cn(selection.count > 0 && "invisible")}>
            <Plus className="size-4" />
            {t("list.newNote")}
          </Button>
        </div>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("list.search")}
            aria-label={t("list.search")}
            className="pl-8"
          />
        </div>

        <select aria-label={t("list.allFolders")} value={filter} onChange={(event) => setFilter(event.target.value)} className={cn(fieldClass, "h-9 w-56")}>
          <option value={ALL}>{t("list.allFolders")}</option>
          <option value="">{t("list.rootOnly")}</option>
          {folderOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {loaded && (query.trim() !== "" || filter !== ALL) && (
        <FilterResults
          count={visible.length}
          onClear={() => {
            setQuery("");
            setFilter(ALL);
          }}
        />
      )}

      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}

      {!loaded && !error ? (
        // Mêmes cartes que les notes : titre, extrait sur trois lignes, pied (dossier, date).
        <SkeletonStatus label={t("sidebar.loading")} className={gridClass}>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex h-full flex-col gap-2.5 rounded-xl border bg-card p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <SkeletonLine className="min-w-0 flex-1 text-base" width={widthAt(index)} />
                <Skeleton className="size-4 shrink-0 rounded" />
              </div>
              <div className="h-[3lh] text-sm">
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-11/12" />
                <SkeletonLine width={widthAt(index + 3)} />
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs">
                <SkeletonLine width="w-20" />
                <SkeletonLine width="w-14" />
              </div>
            </div>
          ))}
        </SkeletonStatus>
      ) : loaded && visible.length === 0 ? (
        <div className="rounded-xl border border-dashed px-6 py-14 text-center text-sm text-muted-foreground">
          <NotebookText className="mx-auto mb-3 size-8 opacity-40" />
          {notes.length === 0 ? t("list.empty") : t("list.noMatch")}
        </div>
      ) : virtual ? (
        <div ref={listRef} role="list" className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => (
            <div
              key={row.key}
              role="none"
              data-index={row.index}
              ref={virtualizer.measureElement}
              className={cn(gridClass, "absolute inset-x-0 top-0 pb-4")}
              style={{ transform: `translateY(${row.start - scrollMargin}px)` }}
            >
              {visible.slice(row.index * columns, row.index * columns + columns).map((note) => (
                <div key={note.id} role="listitem" className="relative">
                  {renderCard(note)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <ul className={gridClass}>
          {visible.map((note) => (
            <li key={note.id} className="relative">
              {renderCard(note)}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={t("list.deleteSelectedTitle", { count: selection.count })}
        description={t("list.deleteSelectedBody")}
        confirmLabel={t("list.deleteSelected")}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const ids = selection.selected;
          await deleteNotes(projectId, ids);
          selection.drop(ids);
          setConfirmDelete(false);
        }}
      />
    </PageShell>
  );
}
