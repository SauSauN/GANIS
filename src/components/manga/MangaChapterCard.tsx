import { NumberStepper } from "@/components/common/NumberStepper";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Clapperboard, Pencil, Plus } from "lucide-react";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInspectorSave } from "@/components/ui/inspectorSlot";
import { fieldClass } from "@/components/workspace/views/PageShell";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { goalPercent } from "@/lib/novel";
import { cn } from "@/lib/utils";
import { useStructureStore } from "@/stores/structureStore";
import { SCRIPT_STATUSES, type MangaChapterFields, type ScriptStatus, type StructureNode } from "@/types";

/** Couleur de chaque statut du scénario. */
export const SCRIPT_STATUS_COLORS: Record<ScriptStatus, string> = {
  todo: "#94a3b8",
  progress: "#e3a21a",
  review: "#e0483d",
  final: "#1fa37a",
};

export const scriptStatusOf = (node: Pick<StructureNode, "scriptStatus">): ScriptStatus => node.scriptStatus ?? "todo";

/** Pages ajoutées en une fois (comme dans Rust). */
const MAX_NEW_PAGES = 200;

interface MangaChapterCardProps {
  projectId: string;
  node: StructureNode;
  /** Pages du chapitre, et celles qui ont au moins une case. */
  pages: number;
  writtenPages: number;
}

/** Valeurs modifiées dans l'inspecteur, enregistrées ensemble. */
interface ChapterDraft {
  goal: string;
  pageGoal: number | null;
  status: ScriptStatus;
}

/**
 * Scénario d'un chapitre de manga / BD : objectif narratif, nombre de
 * pages visé, statut. La page les montre en lecture ; « Modifier » les
 * ouvre dans l'inspecteur (enregistrés par le bouton de la fiche).
 * L'ajout de pages reste au-dessus, à droite.
 */
export function MangaChapterCard({ projectId, node, pages, writtenPages }: MangaChapterCardProps) {
  const { t } = useTranslation(["manga", "common", "characters"]);
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.mangaChapter.collapsed");
  const applyNode = useStructureStore((s) => s.applyNode);
  const [draft, setDraft] = useState<ChapterDraft | null>(null);

  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "manga:chapter");
  };
  const [busy, setBusy] = useState(false);
  const fetchStructure = useStructureStore((s) => s.fetchStructure);
  // Pages à ajouter : par défaut, ce qu'il manque pour atteindre l'objectif.
  const [editedNewPages, setNewPages] = useState<string | null>(null);
  const newPages = editedNewPages ?? String(Math.min(MAX_NEW_PAGES, Math.max(1, (node.pageGoal ?? 0) - pages)));
  const newPageCount = Math.min(MAX_NEW_PAGES, Number.parseInt(newPages, 10) || 0);

  async function commit() {
    if (!draft) return;
    const fields: MangaChapterFields = {
      narrativeGoal: draft.goal.trim(),
      pageGoal: draft.pageGoal === null ? null : Math.max(0, Math.round(draft.pageGoal)) || null,
      scriptStatus: draft.status,
    };
    setBusy(true);
    setError(null);
    try {
      applyNode(projectId, await api.setMangaChapter(projectId, node.id, fields));
      setDraft(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const inPanel = useInspectorSave(draft !== null, () => void commit(), busy);
  const edit = () => setDraft({ goal: node.narrativeGoal, pageGoal: node.pageGoal ?? null, status: scriptStatusOf(node) });

  async function addPages() {
    if (newPageCount < 1) return;
    setBusy(true);
    setError(null);
    try {
      await api.createMangaPages(projectId, node.id, newPageCount);
      await fetchStructure(projectId);
      setNewPages(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const percent = goalPercent(writtenPages, node.pageGoal);
  const status = scriptStatusOf(node);

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Clapperboard}
      title={t("chapter.title")}
      description={t("chapter.description")}
      // Ajout de pages : au-dessus, à droite, comme les boutons d'ajout des autres onglets.
      actions={
        <div className="flex items-center gap-2">
          <NumberStepper
            value={newPageCount || null}
            min={1}
            max={MAX_NEW_PAGES}
            placeholder={t("common:placeholders.number")}
            disabled={busy}
            aria-label={t("chapter.addPages")}
            title={t("chapter.addPages")}
            onChange={(value) => value !== null && setNewPages(String(Math.round(value)))}
            valueClassName="w-12"
            className="h-8"
          />
          <Button disabled={busy || newPageCount < 1} onClick={() => void addPages()}>
            <Plus />
            {t("chapter.addPagesButton", { count: newPageCount })}
          </Button>
        </div>
      }
    >
      {/* Lecture : comme les autres sections de la fiche. */}
      <div className="space-y-9">
        <ReadBlock title={t("chapter.goal")} onEdit={edit}>
          {node.narrativeGoal.trim() ? (
            <p className="rounded-r-lg border-l-2 border-primary/50 bg-muted/40 px-4 py-3 text-[0.95rem] leading-7 whitespace-pre-line [overflow-wrap:anywhere]">
              {node.narrativeGoal}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground italic">{t("chapter.goalEmpty")}</p>
          )}
        </ReadBlock>

        <ReadBlock title={t("chapter.keyInfo")} onEdit={edit} ruled>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b pb-4 @2xl:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">{t("progress.pages")}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">
                {node.pageGoal ? t("chapter.pages", { written: writtenPages, goal: node.pageGoal }) : t("chapter.pagesNoGoal", { count: pages })}
              </dd>
              {percent !== null && <ProgressBar percent={percent} className="mt-2" />}
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">{t("chapter.pageGoal")}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">{node.pageGoal ?? t("chapter.pageGoalPlaceholder")}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">{t("chapter.status")}</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-medium">
                <span className="size-2 rounded-full" style={{ backgroundColor: SCRIPT_STATUS_COLORS[status] }} aria-hidden="true" />
                {t(`status.${status}`)}
              </dd>
            </div>
          </dl>
        </ReadBlock>
      </div>

      {/* Modification : dans l'inspecteur ; le bouton « Enregistrer » de la fiche enregistre. */}
      <Dialog inspector open={draft !== null} onOpenChange={(value) => !value && !busy && setDraft(null)} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("chapter.title")}</DialogTitle>
          <DialogDescription className="sr-only">{t("chapter.description")}</DialogDescription>
        </DialogHeader>
        {draft && (
          <div className="mt-4 space-y-5">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("chapter.goal")}</span>
              <textarea
                rows={4}
                value={draft.goal}
                placeholder={t("chapter.goalPlaceholder")}
                onChange={(e) => setDraft({ ...draft, goal: e.target.value })}
                className={cn(fieldClass, "resize-y py-2 leading-6")}
              />
            </label>

            <div className="space-y-1.5">
              <span className="block text-sm font-medium">{t("chapter.pageGoal")}</span>
              <NumberStepper
                value={draft.pageGoal}
                min={0}
                allowEmpty
                placeholder={t("chapter.pageGoalPlaceholder")}
                disabled={busy}
                aria-label={t("chapter.pageGoal")}
                onChange={(value) => setDraft({ ...draft, pageGoal: value })}
                valueClassName="w-20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chapter-status" className="block text-sm font-medium">
                {t("chapter.status")}
              </label>
              <select
                id="chapter-status"
                value={draft.status}
                disabled={busy}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as ScriptStatus })}
                className={cn(fieldClass, "h-9")}
              >
                {SCRIPT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.${value}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {!inPanel && (
          <DialogFooter className="mt-5 gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void commit()}>
              {t("common:actions.save")}
            </Button>
          </DialogFooter>
        )}
      </Dialog>
    </CollapsibleCard>
  );
}

/** Titre d'un bloc de lecture, avec « Modifier » à droite (comme `SheetReading`). */
function ReadBlock({ title, onEdit, ruled, children }: { title: string; onEdit: () => void; ruled?: boolean; children: ReactNode }) {
  const { t } = useTranslation("characters");
  return (
    <section className="space-y-3">
      <div className={cn("flex items-center justify-between gap-4", ruled && "border-b pb-3")}>
        <h3 className="text-lg font-semibold">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit} className="-mr-2 text-primary">
          <Pencil />
          {t("inspector.edit")}
        </Button>
      </div>
      {children}
    </section>
  );
}
