import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { FolderSelect } from "@/components/notes/FolderSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import { cardClass, cardContentClass, cardHeaderClass, PageShell } from "@/components/workspace/views/PageShell";
import { MAX_NOTE_TITLE, noteTabId } from "@/lib/notes";
import { useNoteStore, useProjectNotes } from "@/stores/noteStore";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";

interface NoteCreateViewProps {
  projectId: string;
  feature: WorkspaceFeature;
  onOpenFeature: (featureId: string) => void;
}

/** Création d'une note : titre (facultatif) et dossier, puis ouverture de l'éditeur. */
export function NoteCreateView({ projectId, feature, onOpenFeature }: NoteCreateViewProps) {
  const { t } = useTranslation("notes");
  const { folders } = useProjectNotes(projectId);
  const createNote = useNoteStore((state) => state.createNote);
  const preset = useNoteStore((state) => state.createFolder);
  const setPreset = useNoteStore((state) => state.setCreateFolder);

  const [title, setTitle] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "note:create");
  };

  // « Nouvelle note » depuis un dossier de la liste : dossier prérempli.
  useEffect(() => {
    if (preset) {
      setFolderId(preset);
      setPreset(null);
    }
  }, [preset, setPreset]);

  // Dossier supprimé entre-temps : retour à la racine.
  useEffect(() => {
    if (folderId && !folders.some((folder) => folder.id === folderId)) setFolderId(null);
  }, [folders, folderId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const note = await createNote(projectId, folderId, title);
      setTitle("");
      onOpenFeature(noteTabId(note.id));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title={feature.label} description={feature.description}>
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo className="text-base" info={t("create.cardDescription")}>
            {t("create.card")}
          </TitleWithInfo>
        </CardHeader>
        <CardContent className={cardContentClass}>
          <form onSubmit={(event) => void submit(event)} className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="note-create-title">{t("create.title")}</Label>
              <Input
                id="note-create-title"
                autoFocus
                value={title}
                maxLength={MAX_NOTE_TITLE}
                placeholder={t("create.titlePlaceholder")}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="note-create-folder">{t("create.folder")}</Label>
              <FolderSelect id="note-create-folder" folders={folders} value={folderId} onChange={setFolderId} />
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>
                <Plus className="size-4" />
                {busy ? t("create.creating") : t("create.submit")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </PageShell>
  );
}
