import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw, Trash2 } from "lucide-react";
import { ActionMenu } from "@/components/documents/ActionMenu";
import { SelectionBar, SelectionCheckbox } from "@/components/common/SelectionBar";
import { TypedConfirmation, confirmationMatches } from "@/components/common/TypedConfirmation";
import { Button } from "@/components/ui/button";
import { ProjectsEmpty } from "@/components/projects/ProjectsEmpty";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/errors";
import { useSelection } from "@/lib/useSelection";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import type { Project } from "@/types";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

interface ProjectTrashListProps {
  /** Projets de la corbeille à afficher (déjà limités à l'espace courant). */
  projects: Project[];
  loading: boolean;
}

/**
 * Corbeille des projets, sur le tableau de bord.
 *
 * Un projet supprimé y reste 30 jours : il peut être restauré, ou supprimé
 * définitivement (avec confirmation). Passé ce délai, Rust l'efface seul.
 * Plusieurs projets peuvent être sélectionnés pour être restaurés ou
 * supprimés ensemble.
 */
export function ProjectTrashList({ projects, loading }: ProjectTrashListProps) {
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const restoreProjects = useProjectStore((state) => state.restoreProjects);
  const purgeProjects = useProjectStore((state) => state.purgeProjects);

  const selection = useSelection(projects.map((project) => project.id));
  const [busy, setBusy] = useState(false);
  /** Projets dont la suppression définitive attend une confirmation. */
  const [confirming, setConfirming] = useState<string[] | null>(null);
  /** Saisie de confirmation (projets publics seulement). */
  const [typed, setTyped] = useState("");

  /**
   * Projets publics visés : ils sont partagés par les personnes qui
   * utilisent cet ordinateur, leur suppression définitive demande de
   * retaper le nom du projet (un seul) ou le mot de confirmation (plusieurs).
   */
  const targets = projects.filter((project) => confirming?.includes(project.id));
  const publicTargets = targets.filter((project) => project.visibility === "public");
  const needsTyping = publicTargets.length > 0;
  const expected = targets.length === 1 ? targets[0].name : t("trash.confirm.word");
  const typedOk = !needsTyping || confirmationMatches(expected, typed);

  function askPurge(ids: string[]) {
    setTyped("");
    setConfirming(ids);
  }

  const timeFormat = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" });

  // Une section par jour de suppression, du plus récent au plus ancien (comme l'historique).
  const days = useMemo(() => {
    const format = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" });
    const groups: Array<{ day: string; projects: Project[] }> = [];
    const sorted = [...projects].sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
    for (const project of sorted) {
      const day = project.deletedAt ? format.format(new Date(project.deletedAt)) : "";
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.projects.push(project);
      else groups.push({ day, projects: [project] });
    }
    return groups;
  }, [projects, i18n.language]);

  async function restore(ids: string[]) {
    setBusy(true);

    try {
      const restored = await restoreProjects(ids);
      toast({ tone: "success", message: t("trash.restored", { count: restored.length }) });
    } catch (error) {
      toast({ tone: "error", message: errorText(error, "dashboard:errors.restoreFailed") });
    } finally {
      selection.drop(ids);
      setBusy(false);
    }
  }

  async function purge(ids: string[]) {
    if (!typedOk) return;
    setBusy(true);

    try {
      await purgeProjects(ids, needsTyping);
      toast({ tone: "success", message: t("trash.purged", { count: ids.length }) });
    } catch (error) {
      toast({ tone: "error", message: errorText(error, "dashboard:errors.deleteFailed") });
    } finally {
      selection.drop(ids);
      setConfirming(null);
      setBusy(false);
    }
  }

  if (loading && projects.length === 0) {
    // Même bloc que la vraie liste : titre du jour, lignes.
    return (
      <SkeletonStatus label={t("trash.loading")} className="pt-9">
        <section>
          <SkeletonLine className="mb-2 text-xs" width="w-24" />
          <div className="divide-y overflow-hidden rounded-xl border bg-card">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex items-center gap-3 px-3 py-2.5">
                <Skeleton className="size-4 shrink-0 rounded" />
                <div className="min-w-0 flex-1">
                  <SkeletonLine width={widthAt(index)} />
                  <SkeletonLine className="text-xs" width="w-40" />
                </div>
                <Skeleton className="size-8 shrink-0 rounded-md" />
              </div>
            ))}
          </div>
        </section>
      </SkeletonStatus>
    );
  }

  if (projects.length === 0) {
    return <ProjectsEmpty icon={Trash2} title={t("empty.trash.title")} description={t("empty.trash.description")} />;
  }

  return (
    <div className="space-y-2">
      {/* Place gardée pour les actions, montrées seulement quand un projet est
          coché : la liste ne bouge pas. */}
      <div className="min-h-7">
        {selection.count > 0 && (
          <SelectionBar selection={selection} disabled={busy} className="min-h-7 rounded-none border-0 bg-transparent px-[13px] py-0">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void restore(selection.selected)}>
              <RotateCcw className="mr-1.5 size-3.5" />
              {t("trash.restoreSelected")}
            </Button>
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => askPurge(selection.selected)}>
              <Trash2 className="mr-1.5 size-3.5" />
              {t("trash.purgeSelected")}
            </Button>
          </SelectionBar>
        )}
      </div>

      <div className="space-y-6" aria-label={t("list.title.trash")}>
        {days.map((group) => (
          <section key={group.day}>
            {group.day && <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase first-letter:uppercase">{group.day}</h2>}
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {group.projects.map((project) => {
                const checked = selection.isSelected(project.id);

                return (
                  <li key={project.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5", checked && "bg-accent/60")}>
                    <SelectionCheckbox selection={selection} id={project.id} label={t("trash.select", { name: project.name })} disabled={busy} />

                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{project.name}</p>
                      {project.deletedAt && <p className="text-xs text-muted-foreground">{timeFormat.format(new Date(project.deletedAt))}</p>}
                    </div>

                    <ActionMenu
                      label={t("trash.actionsNamed", { name: project.name })}
                      items={[
                        { id: "restore", label: t("trash.restore"), icon: RotateCcw, disabled: busy, run: () => void restore([project.id]) },
                        {
                          id: "purge",
                          label: t("trash.purge"),
                          icon: Trash2,
                          danger: true,
                          separated: true,
                          disabled: busy,
                          run: () => askPurge([project.id]),
                        },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {/* Confirmation de la suppression définitive */}
      <Dialog
        role="alertdialog"
        open={confirming !== null}
        guardInput={false}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirming(null);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (confirming) void purge(confirming);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("trash.confirm.title", { count: confirming?.length ?? 1 })}</DialogTitle>
            <DialogDescription>{t("trash.confirm.description", { count: confirming?.length ?? 1 })}</DialogDescription>
          </DialogHeader>

          {needsTyping && (
            <>
              <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {t("trash.confirm.publicWarning", { count: publicTargets.length })}
              </p>
              <TypedConfirmation
                label={targets.length === 1 ? t("trash.confirm.typeName", { name: expected }) : t("trash.confirm.typeWord", { word: expected })}
                value={typed}
                onChange={setTyped}
                disabled={busy}
              />
            </>
          )}

          <DialogFooter className="mt-6 gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy || !typedOk}>
              {t("trash.confirm.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
}
