import { useCallback, useEffect, useRef, useState } from "react";
import { VersionsButton } from "@/components/history/VersionsDialog";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import { Folder, FolderLock, Pin, RefreshCw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { FolderSelect, formatNoteDate } from "@/components/notes/FolderSelect";
import { NoteEditor } from "@/components/notes/editor/NoteEditor";
import { NoteHistoryButtons, Separator } from "@/components/notes/editor/NoteToolbar";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { makeExcerpt, MAX_NOTE_TITLE, parseNoteContent } from "@/lib/notes";
import { useRetrySave, useUnsavedChanges } from "@/lib/unsavedChanges";
import { useCharacterStore } from "@/stores/characterStore";
import { useLocationStore } from "@/stores/locationStore";
import { useNoteStore, useProjectNotes } from "@/stores/noteStore";
import { useStructureStore } from "@/stores/structureStore";
import type { Note } from "@/types";
import { errorText } from "@/lib/errors";
import { notifyError, notifySaveFailed, notifySaved } from "@/lib/notify";
import { SaveButton } from "@/components/common/SaveButton";
import { Skeleton, SkeletonEditor, SkeletonLine, SkeletonStatus } from "@/components/ui/skeleton";
import { ignoreError } from "@/lib/problemReport";

interface NoteEditViewProps {
  projectId: string;
  noteId: string;
  /** Ferme l'onglet sans question (note supprimée). */
  onClose: () => void;
  /** Ouvre la fiche d'un élément cité dans la note. */
  onOpenFeature?: (featureId: string) => void;
}

/**
 * Une note ouverte dans son onglet : titre, dossier, épingle et éditeur.
 *
 * Le titre et le contenu s'enregistrent ensemble (bouton, Ctrl+S via la
 * question des onglets, ou enregistrement automatique). Le dossier et
 * l'épingle s'appliquent tout de suite.
 */
/** Fiches relues après l'enregistrement d'une note système. */
function refreshSheets(projectId: string) {
  void useCharacterStore.getState().fetchCharacters(projectId);
  void useLocationStore.getState().fetchLocations(projectId);
  void useStructureStore.getState().fetchStructure(projectId);
}

export function NoteEditView({ projectId, noteId, onClose, onOpenFeature }: NoteEditViewProps) {
  const { t, i18n } = useTranslation(["notes", "common"]);
  const { folders, notes } = useProjectNotes(projectId);
  /** Résumé dans la liste : suit les déplacements faits ailleurs (panneau, dossier supprimé). */
  const summary = notes.find((item) => item.id === noteId);
  const updateNote = useNoteStore((state) => state.updateNote);
  const moveNote = useNoteStore((state) => state.moveNote);
  const deleteNote = useNoteStore((state) => state.deleteNote);

  const [note, setNote] = useState<Note | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [title, setTitle] = useState("");
  const [savedTitle, setSavedTitle] = useState("");
  /** Numéro de la dernière modification du contenu, et de la dernière enregistrée. */
  const [contentVersion, setContentVersion] = useState(0);
  const [savedVersion, setSavedVersion] = useState(0);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const editorRef = useRef<Editor | null>(null);
  const versionRef = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);

  // --- Chargement --------------------------------------------------------------

  const load = useCallback(async () => {
    setLoadError(null);
    setNotFound(false);
    try {
      const loaded = await api.getNote(projectId, noteId);
      setNote(loaded);
      setTitle(loaded.title);
      setSavedTitle(loaded.title);
    } catch (error) {
      if (error instanceof ApiError && error.key === "note.notFound") setNotFound(true);
      else setLoadError(errorText(error));
    }
  }, [projectId, noteId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Note système ouverte : elle suit la langue du logiciel (titres repris
  // des fiches), sauf si un texte non enregistré est en cours.
  const [editorKey, setEditorKey] = useState(0);
  const languageReload = useRef<(language: string) => void>(() => undefined);
  languageReload.current = (language) => {
    if (!note?.system || dirty) return;
    void api
      .syncSystemNotes(projectId, language)
      .catch(ignoreError)
      .then(load)
      .then(() => setEditorKey((key) => key + 1));
  };
  useEffect(() => {
    // La nouvelle langue vient de l'évènement : c'est elle qu'on envoie.
    const onChange = (language: string) => languageReload.current(language);
    i18n.on("languageChanged", onChange);
    return () => i18n.off("languageChanged", onChange);
  }, [i18n]);

  // --- Enregistrement ----------------------------------------------------------

  const dirty = note !== null && (title !== savedTitle || contentVersion !== savedVersion);

  const retrySave = useRetrySave();
  function save(): Promise<boolean> {
    if (!inFlight.current) {
      inFlight.current = doSave().finally(() => {
        inFlight.current = null;
      });
    }
    return inFlight.current;
  }

  async function doSave(): Promise<boolean> {
    const editor = editorRef.current;
    if (!editor || !note) return false;

    const version = versionRef.current;
    const sentTitle = title;
    setSaving(true);

    try {
      const saved = await updateNote(projectId, noteId, {
        title: sentTitle,
        content: editor.isEmpty ? "" : JSON.stringify(editor.getJSON()),
        excerpt: makeExcerpt(editor.getText({ blockSeparator: " " })),
      });
      setNote(saved);
      // Note système : le texte est allé dans la fiche, qu'on relit.
      if (saved.system) refreshSheets(projectId);
      // Ce qui a été tapé pendant l'enregistrement reste « non enregistré ».
      setSavedTitle(sentTitle);
      setSavedVersion(version);
      // Confirmation en notification : l'écran ne bouge pas.
      notifySaved(t("edit.saved"), `note:${noteId}`);
      return true;
    } catch (error) {
      notifySaveFailed(error, `note:${noteId}`, retrySave);
      return false;
    } finally {
      setSaving(false);
    }
  }

  useUnsavedChanges({ dirty, save, revision: `${title}\u0000${contentVersion}` });

  const onEditorChange = useCallback(() => {
    versionRef.current += 1;
    setContentVersion(versionRef.current);
  }, []);

  /** Éditeur prêt, pour Annuler / Rétablir dans l'en-tête. */
  const [editor, setEditor] = useState<Editor | null>(null);

  const onEditorReady = useCallback((ready: Editor) => {
    editorRef.current = ready;
    setEditor(ready);
  }, []);

  // --- Actions immédiates --------------------------------------------------------

  async function togglePin() {
    if (!note) return;
    try {
      const saved = await updateNote(projectId, noteId, { pinned: !note.pinned });
      setNote((current) => (current ? { ...current, pinned: saved.pinned } : current));
    } catch (error) {
      notifyError(errorText(error), `note:${noteId}`);
    }
  }

  async function changeFolder(folderId: string | null) {
    if (!note) return;
    try {
      await moveNote(projectId, noteId, folderId);
      setNote((current) => (current ? { ...current, folderId } : current));
    } catch (error) {
      notifyError(errorText(error), `note:${noteId}`);
    }
  }

  // --- Affichage -----------------------------------------------------------------

  if (notFound) {
    return <main className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">{t("edit.notFound")}</main>;
  }

  if (!note && !loadError) {
    // Même bloc que la note : en-tête (titre, dossier, date, boutons), puis l’éditeur (barre d’outils, texte).
    return (
      <main className="screen-scroll relative flex min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <SkeletonStatus label={t("edit.loading")} className="mx-auto w-full max-w-5xl px-6 py-6 pb-24 lg:px-10">
          <div className="mb-4 space-y-3 rounded-xl border bg-card px-6 py-4 shadow-sm sm:px-10">
            <SkeletonLine className="text-2xl font-bold" width="w-1/2" />
            <div className="flex h-7 items-center gap-2 text-xs">
              <SkeletonLine width="w-24" />
              <SkeletonLine width="w-32" />
              <div className="ml-auto flex gap-1.5">
                {[0, 1, 2, 3].map((slot) => (
                  <Skeleton key={slot} className="size-5 rounded" />
                ))}
              </div>
            </div>
          </div>
          <SkeletonEditor />
        </SkeletonStatus>
      </main>
    );
  }

  if (!note) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
        {loadError ? (
          <>
            <p role="alert" className="text-destructive">
              {loadError}
            </p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-2 size-4" />
              {t("edit.retry")}
            </Button>
          </>
        ) : null}
      </main>
    );
  }

  return (
    <main className="screen-scroll relative flex min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
      <div className="mx-auto w-full max-w-5xl px-6 py-6 pb-24 lg:px-10">
        {/* En-tête dans une carte de la même couleur que la zone d'écriture (voir NoteEditor). */}
        <header className="mb-4 space-y-3 rounded-xl border bg-card px-6 py-4 shadow-sm sm:px-10">
          {note.system && (
            <p className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <FolderLock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{t("system.banner")}</span>
            </p>
          )}
          <input
            value={title}
            readOnly={note.system}
            maxLength={MAX_NOTE_TITLE}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("edit.titlePlaceholder")}
            aria-label={t("edit.titlePlaceholder")}
            className="w-full bg-transparent text-2xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/60"
          />

          {/* Une seule ligne discrète : où est la note et quand, puis les actions en icônes. */}
          {/* Jamais de retour à la ligne : la date se raccourcit, les actions restent en place. */}
          <div className="flex min-w-0 items-center gap-x-1 text-xs text-muted-foreground">
            <label className="flex shrink-0 items-center gap-1 rounded-md pl-1.5 transition-colors hover:bg-muted/50 focus-within:bg-muted/50">
              <Folder className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t("edit.folder")}</span>
              <FolderSelect
                disabled={note.system}
                folders={folders}
                value={summary ? summary.folderId : note.folderId}
                onChange={(folderId) => void changeFolder(folderId)}
                className="h-7 w-auto max-w-56 cursor-pointer border-transparent bg-transparent pl-0.5 pr-1 text-xs text-foreground/80 focus:ring-1 disabled:cursor-default"
              />
            </label>

            <Separator />
            <span className="min-w-0 truncate px-1 tabular-nums">{t("edit.updated", { date: formatNoteDate(note.updatedAt, i18n.language) })}</span>

            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              {/* Annuler / Rétablir à gauche des autres actions, séparés par un trait. */}
              {editor && !editor.isDestroyed && (
                <>
                  <NoteHistoryButtons editor={editor} />
                  <Separator />
                </>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void togglePin()}
                aria-pressed={note.pinned}
                title={note.pinned ? t("edit.unpin") : t("edit.pin")}
                aria-label={note.pinned ? t("edit.unpin") : t("edit.pin")}
                className={note.pinned ? "text-primary" : "text-muted-foreground"}
              >
                <Pin className={note.pinned ? "size-4 fill-current" : "size-4"} />
              </Button>
              {!note.system && (
                <>
                  <VersionsButton
                    iconOnly
                    projectId={projectId}
                    kind="note"
                    itemId={noteId}
                    name={note.title || t("untitled")}
                    className="text-muted-foreground"
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title={t("edit.delete")}
                    aria-label={t("edit.delete")}
                    onClick={() => setConfirmDelete(true)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </>
              )}
              <Separator />
              {/* Toujours le même bouton (pas de fond qui apparaît, pas d'animation) :
                  seule la couleur du texte signale qu'il y a quelque chose à enregistrer. */}
              <SaveButton
                saving={saving}
                disabled={!dirty}
                onClick={() => void save()}
                variant="ghost"
                className={dirty || saving ? "text-primary transition-none" : "transition-none"}
              />
            </div>
          </div>
        </header>

        <NoteEditor
          key={editorKey}
          projectId={projectId}
          onOpenFeature={onOpenFeature}
          initialContent={parseNoteContent(note.content)}
          onChange={onEditorChange}
          onReady={onEditorReady}
          system={note.system}
          history={false}
        />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={t("edit.deleteTitle", { title: note.title || t("untitled") })}
        description={t("edit.deleteBody")}
        confirmLabel={t("edit.deleteConfirm")}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteNote(projectId, noteId);
          setConfirmDelete(false);
          onClose();
        }}
      />
    </main>
  );
}
