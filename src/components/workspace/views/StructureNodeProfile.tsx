import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, ListTree } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cardClass, profileCardClass } from "@/components/workspace/views/PageShell";
import type { NodeHeading } from "@/lib/structure";
import { cn } from "@/lib/utils";
import type { StructureNode } from "@/types";

/*
 * Carte de présentation et fenêtre de suppression de la fiche d'un élément
 * du découpage (`StructureNodeView`).
 *
 * Bandeau compact de la carte de présentation (fiche avec zone d'écriture,
 * page de moins de `@5xl`) : numéro, titre et fil d'Ariane sur une ligne,
 * « Voir dans le plan » à droite. Sur une page large, la carte reprend sa
 * place à gauche, figée comme sur les autres fiches.
 */
const BANNER_CARD = "@5xl:sticky @5xl:top-8 @5xl:h-[min(34rem,calc(100dvh-11rem))] @5xl:overflow-hidden";
const BANNER_CONTENT = "@max-5xl:flex-row @max-5xl:items-center @max-5xl:gap-4 @max-5xl:py-4 @max-5xl:text-left";
const BANNER_BODY = "@max-5xl:flex-row @max-5xl:overflow-visible";

interface NodeBadgeProps {
  level: { one: string; color: string } | undefined;
  heading: NodeHeading;
}

/** Niveau de l'élément (pastille de couleur) et « sans numéro ». */
export function NodeLevelBadges({ level, heading }: NodeBadgeProps) {
  const { t } = useTranslation("structure");
  return (
    <>
      <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
        <span className="size-2 rounded-full" style={{ backgroundColor: level?.color }} />
        {level?.one}
      </span>
      {heading.number === null && <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{t("node.profile.unnumbered")}</span>}
    </>
  );
}

interface NodeNumberMarkProps {
  heading: NodeHeading;
  color: string;
  /** Bandeau compact : plus petit sous `@5xl`. */
  banner?: boolean;
}

/** Numéro de l'élément sur un carré de sa couleur (ou l'icône du plan, sans numéro). */
export function NodeNumberMark({ heading, color, banner = false }: NodeNumberMarkProps) {
  return (
    <span
      className={cn("flex size-24 shrink-0 items-center justify-center rounded-xl", banner && "@max-5xl:size-14")}
      style={{ backgroundColor: `${color}1f`, color }}
      aria-hidden="true"
    >
      {heading.number !== null ? (
        <span className={cn("text-3xl font-semibold tabular-nums", banner && "@max-5xl:text-2xl")}>{heading.number}</span>
      ) : (
        <ListTree className="size-10" />
      )}
    </span>
  );
}

interface NodeProfileCardProps {
  node: StructureNode;
  heading: NodeHeading;
  level: { one: string; color: string } | undefined;
  /** Dessin, modèle de page ou numéro. */
  visual: ReactNode;
  ancestors: StructureNode[];
  headingLabel: (node: StructureNode) => string;
  /** Bandeau compact au-dessus (fiche avec zone d'écriture). */
  banner: boolean;
  /** Résumé montré dans la carte (pas pour une page de manga). */
  showSummary: boolean;
  onOpenNode: (id: string) => void;
  onOpenPlan: () => void;
}

/**
 * Carte de présentation, figée à gauche comme sur les autres fiches (même
 * hauteur) : seule la colonne de droite défile. Un long résumé défile dans
 * la carte.
 */
export function NodeProfileCard({ node, heading, level, visual, ancestors, headingLabel, banner, showSummary, onOpenNode, onOpenPlan }: NodeProfileCardProps) {
  const { t } = useTranslation("structure");
  return (
    <Card className={cn(cardClass, banner ? BANNER_CARD : profileCardClass, "flex flex-col")}>
      {/* « Voir dans le plan » reste toujours en bas de la carte, à la
          même place pour tous les éléments (page, chapitre, épilogue…) ;
          le reste défile au-dessus si besoin. */}
      <CardContent className={cn("flex min-h-0 flex-1 flex-col px-5 py-6 text-center", banner && BANNER_CONTENT)}>
        <div className={cn("-mx-1 flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto px-1", banner && BANNER_BODY)}>
          {visual}

          <div className="w-full min-w-0 space-y-2">
            <p className="break-words text-lg font-semibold">{heading.prefix}</p>
            {heading.number !== null && heading.title && <p className="break-words text-base">{heading.title}</p>}

            <div className={cn("flex flex-wrap justify-center gap-1.5", banner && "@max-5xl:justify-start")}>
              <NodeLevelBadges level={level} heading={heading} />
            </div>

            {/* Emplacement dans le découpage (fil d'Ariane) : on sait où l'on est sans le retenir. */}
            {ancestors.length > 0 && (
              <nav
                aria-label={t("node.profile.path")}
                className={cn("flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-xs", banner && "@max-5xl:justify-start")}
              >
                {ancestors.map((item, index) => (
                  <span key={item.id} className="inline-flex items-center gap-1">
                    {index > 0 && <ChevronRight className="size-3 text-muted-foreground" aria-hidden="true" />}
                    <button type="button" onClick={() => onOpenNode(item.id)} className="rounded text-primary underline-offset-4 hover:underline">
                      {headingLabel(item)}
                    </button>
                  </span>
                ))}
              </nav>
            )}
          </div>

          {node.summary && showSummary && (
            <p className={cn("w-full border-t pt-4 text-left text-sm leading-6 whitespace-pre-line text-muted-foreground", banner && "@max-5xl:hidden")}>
              {node.summary}
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("mt-4 w-full shrink-0", banner && "@max-5xl:mt-0 @max-5xl:w-auto")}
          onClick={onOpenPlan}
        >
          <ListTree />
          {t("node.profile.openPlan")}
        </Button>
      </CardContent>
    </Card>
  );
}

interface NodeDeleteDialogProps {
  open: boolean;
  name: string;
  /** Éléments contenus, supprimés avec lui. */
  contained: number;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmation de la suppression (avec ce que l'élément contient). */
export function NodeDeleteDialog({ open, name, contained, deleting, onCancel, onConfirm }: NodeDeleteDialogProps) {
  const { t } = useTranslation(["structure", "common"]);
  return (
    <Dialog role="alertdialog" open={open} onOpenChange={(next) => !next && !deleting && onCancel()}>
      <DialogHeader>
        <DialogTitle>{t("plan.delete.title", { title: name })}</DialogTitle>
        <DialogDescription>
          {contained > 0 ? t("plan.delete.withChildren", { count: contained }) : null} {t("plan.delete.description")}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter className="mt-6 gap-2">
        <Button variant="ghost" disabled={deleting} onClick={onCancel}>
          {t("common:actions.cancel")}
        </Button>
        <Button variant="destructive" disabled={deleting} onClick={onConfirm}>
          {deleting && <LoadingDots />}
          {t("plan.delete.confirm")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
