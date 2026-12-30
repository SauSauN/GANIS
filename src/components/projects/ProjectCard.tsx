import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { AlertTriangle, Archive, ArchiveRestore, Copy, Download, Globe, History, Lock, Pencil, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionMenu, type MenuItem } from "@/components/documents/ActionMenu";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton, SkeletonLine, widthAt } from "@/components/ui/skeleton";
import { projectTypeIcon } from "@/components/workspace/modules";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** Format des dates de date-fns pour chaque langue de l'interface. */
const DATE_LOCALES = { fr, en: enUS } as const;

interface ProjectCardProps {
  project: Project;
  busy?: boolean;
  onOpen: (project: Project) => void;
  onToggleFavorite: (project: Project) => void;
  onToggleArchive: (project: Project) => void;
  onEdit: (project: Project) => void;
  onDuplicate: (project: Project) => void;
  /** Export en `.ganix` (facultatif). */
  onExport?: (project: Project) => void;
  /** Copies de sécurité du projet (facultatif). */
  onBackups?: (project: Project) => void;
  onDelete: (project: Project) => void;
}

/**
 * Carte d'un projet sur le tableau de bord.
 *
 * Un clic sur la carte ouvre le projet. Deux actions restent visibles
 * (favori, modifier) ; les autres sont dans le menu « ⋯ ». Les boutons
 * d'action bloquent la propagation pour ne pas déclencher l'ouverture.
 */
export function ProjectCard({
  project,
  busy = false,
  onOpen,
  onToggleFavorite,
  onToggleArchive,
  onEdit,
  onDuplicate,
  onExport,
  onBackups,
  onDelete,
}: ProjectCardProps) {
  const { t, i18n } = useTranslation("projects");

  const dateLocale = i18n.resolvedLanguage === "en" ? DATE_LOCALES.en : DATE_LOCALES.fr;

  const favoriteLabel = project.isFavorite ? t("card.removeFavorite") : t("card.addFavorite");

  const archiveLabel = project.isArchived ? t("card.unarchive") : t("card.archive");

  const isPublic = project.visibility === "public";
  const TypeIcon = projectTypeIcon(project.type);
  const VisibilityIcon = isPublic ? Globe : Lock;

  /** Actions secondaires, rangées dans le menu « ⋯ » ; la suppression en dernier, à part. */
  const menuItems: MenuItem[] = [
    { id: "duplicate", label: t("card.duplicate"), icon: Copy, run: () => onDuplicate(project) },
    ...(onExport ? [{ id: "export", label: t("card.export"), icon: Download, run: () => onExport(project) }] : []),
    ...(onBackups ? [{ id: "backups", label: t("card.backups"), icon: History, run: () => onBackups(project) }] : []),
    { id: "archive", label: archiveLabel, icon: project.isArchived ? ArchiveRestore : Archive, run: () => onToggleArchive(project) },
    { id: "delete", label: t("card.delete"), icon: Trash2, danger: true, separated: true, run: () => onDelete(project) },
  ];

  function action(handler: (project: Project) => void) {
    return (event: MouseEvent) => {
      event.stopPropagation();
      handler(project);
    };
  }

  // La carte n'est pas elle-même un bouton (elle contient des boutons) :
  // le titre est le bouton « Ouvrir », étendu à toute la carte, et les
  // actions passent au-dessus.
  return (
    <Card
      className={cn(
        "relative cursor-pointer transition-colors hover:bg-accent/50",
        project.isArchived && "opacity-70",
        busy && "pointer-events-none opacity-50",
      )}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <TypeIcon className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="relative z-10 flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={favoriteLabel}
              aria-label={favoriteLabel}
              aria-pressed={project.isFavorite}
              onClick={action(onToggleFavorite)}
            >
              <Star className={cn("h-4 w-4", project.isFavorite && "fill-warning text-warning")} />
            </Button>

            <Button type="button" variant="ghost" size="icon-sm" title={t("card.edit")} aria-label={t("card.edit")} onClick={action(onEdit)}>
              <Pencil className="h-4 w-4" />
            </Button>

            {/* Le reste des actions, dans le menu « ⋯ ». */}
            <ActionMenu label={t("card.moreActions")} items={menuItems} />
          </div>
        </div>

        <CardTitle className="mt-2 truncate">
          <button
            type="button"
            data-card-open
            title={t("card.open", { name: project.name })}
            onClick={() => onOpen(project)}
            className="max-w-full truncate text-left outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {project.name}
          </button>
        </CardTitle>

        {project.damage ? (
          // Fiche abîmée : le projet reste là, avec ce qu'on peut faire.
          <CardDescription className="min-h-[2lh]">
            <span className="flex items-start gap-1.5 text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{t("card.damaged")}</strong> · {t(`card.damage.${project.damage}`)}
              </span>
            </span>
          </CardDescription>
        ) : (
          <CardDescription className="line-clamp-2 min-h-[2lh]">{project.description || t("card.noDescription")}</CardDescription>
        )}
      </CardHeader>

      <CardContent className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            {t(`types.${project.type}`)}
            <span className="inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-xs font-medium">
              <VisibilityIcon className="h-3 w-3" />
              {t(`visibility.${project.visibility}`)}
            </span>
          </span>
          <span>{t(`statuses.${project.status}`)}</span>
        </div>

        <p>
          {t("card.updatedAt", {
            date: format(new Date(project.updatedAt), "d MMM yyyy", {
              locale: dateLocale,
            }),
          })}
          {project.isArchived ? ` · ${t("card.archived")}` : ""}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Squelette d'une carte projet : mêmes blocs et mêmes hauteurs que la vraie
 * carte (pastille, trois boutons, titre, description, type
 * et statut, date).
 */
export function ProjectCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <Skeleton className="h-10 w-10 rounded-lg" />
          <div className="flex items-center gap-0.5">
            {[0, 1, 2].map((slot) => (
              <span key={slot} className="flex size-7 items-center justify-center">
                <Skeleton className="size-4 rounded" />
              </span>
            ))}
          </div>
        </div>
        <SkeletonLine className="mt-2 text-base leading-snug" width={widthAt(index)} />
        <SkeletonLine className="text-sm" width={widthAt(index + 3)} />
      </CardHeader>
      <CardContent className="space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <SkeletonLine width="w-10" />
            <Skeleton className="h-[1.125rem] w-14 rounded-full" />
          </span>
          <SkeletonLine width="w-14" />
        </div>
        <SkeletonLine width="w-32" />
      </CardContent>
    </Card>
  );
}
