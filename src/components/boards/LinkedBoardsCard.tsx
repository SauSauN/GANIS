import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lightbulb, GitMerge } from "lucide-react";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInspectorSave } from "@/components/ui/inspectorSlot";
import { LinkList, LinkRow } from "@/components/links/LinkRow";
import { CollapsibleCard, useBareCards, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { boardLinksTo, boardTabId, type BoardLinkKind } from "@/lib/boards";
import { cn } from "@/lib/utils";
import { useBoardStore, useProjectBoards } from "@/stores/boardStore";

interface LinkedBoardsCardProps {
  projectId: string;
  /** L'élément montré par la fiche. */
  target: { kind: BoardLinkKind; id: string };
  /** Son nom (description de la carte). */
  name: string;
  onOpenFeature: (featureId: string) => void;
}

/**
 * « Planches d'inspiration » sur la fiche d'un élément (personnage, lieu,
 * fiche du monde, élément du découpage) : les planches qui lui sont liées ;
 * un clic ouvre la planche dans son onglet. On relie ici une planche qui
 * existe déjà ; une planche se crée dans le module Planches, pas ici (une
 * seule façon de créer, à un seul endroit). Aucune planche liée : rien dans
 * le formulaire ; dans le sous-onglet du second affichage, « Relier une
 * planche ».
 */
export function LinkedBoardsCard({ projectId, target, name, onOpenFeature }: LinkedBoardsCardProps) {
  const { t } = useTranslation(["workspaceHome", "common"]);
  const [open, setOpen] = useCollapsible(`ganis.sheet.boards.${target.kind}.collapsed`);
  const { boards, loaded } = useProjectBoards(projectId);
  const bare = useBareCards();
  const [picking, setPicking] = useState(false);
  /** Planches cochées à relier. */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const linked = boards.filter((board) => boardLinksTo(board.data, target.kind, target.id));
  const others = boards.filter((board) => !board.unreadable && !boardLinksTo(board.data, target.kind, target.id));

  /** Relie les planches cochées à la fiche. */
  function linkChecked() {
    if (checked.size === 0) return;
    const store = useBoardStore.getState();
    for (const boardId of checked) {
      store.update(projectId, boardId, (data) => {
        if (!boardLinksTo(data, target.kind, target.id)) data.links.push({ kind: target.kind, id: target.id });
      });
    }
    setChecked(new Set());
    setPicking(false);
  }

  function toggle(id: string) {
    const next = new Set(checked);
    if (!next.delete(id)) next.add(id);
    setChecked(next);
  }

  // Dans l'inspecteur : « Enregistrer » de la fiche relie les planches cochées (pas de boutons ici).
  const inPanel = useInspectorSave(picking, linkChecked, false);

  /** Choix de la planche à relier : dans l'inspecteur (second affichage), sinon en fenêtre. */
  const picker = (
    <Dialog
      inspector
      open={picking}
      onOpenChange={(value) => {
        if (!value) {
          setPicking(false);
          setChecked(new Set());
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("boards.links.link")}</DialogTitle>
      </DialogHeader>
      {/* Liste à cocher : on peut en relier plusieurs d'un coup. Dans l'inspecteur,
          elle prend toute la largeur et défile avec lui (pas de cadre limité). */}
      <div className={cn("mt-4 space-y-1", !inPanel && "max-h-80 overflow-y-auto pr-1")}>
        {others.map((board) => (
          <label key={board.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/60">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked.has(board.id)} onChange={() => toggle(board.id)} />
            <span className="min-w-0 truncate">{board.name || t("boards.untitled")}</span>
          </label>
        ))}
      </div>
      {!inPanel && (
        <DialogFooter className="mt-5 gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => setPicking(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button type="button" size="sm" disabled={checked.size === 0} onClick={linkChecked}>
            {t("boards.links.link")}
          </Button>
        </DialogFooter>
      )}
    </Dialog>
  );

  // Formulaire : la carte n'apparaît qu'avec au moins une planche liée.
  if (linked.length === 0 && (!bare || !loaded)) return null;
  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Lightbulb}
      title={t("boards.links.cardTitle")}
      description={t("boards.links.cardDescription", { name })}
      count={linked.length}
      // « Relier une planche » : toujours au-dessus, à droite (jamais dans le cadre vide).
      actions={
        others.length > 0 ? (
          <Button type="button" variant="outline" onClick={() => setPicking(true)}>
            <GitMerge />
            {t("boards.links.link")}
          </Button>
        ) : undefined
      }
    >
      {linked.length === 0 ? (
        <SheetTabEmpty icon={Lightbulb} text={t("boards.links.sheetEmpty", { name })} />
      ) : (
        <LinkList>
          {linked.map((board) => {
            const colors = board.data.items.flatMap((item) => (item.kind === "palette" ? item.colors : [])).slice(0, 4);
            return (
              <LinkRow
                key={board.id}
                thumb={
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Lightbulb className="size-4" aria-hidden="true" />
                  </span>
                }
                name={board.name || t("boards.untitled")}
                onOpen={() => onOpenFeature(boardTabId(board.id))}
                // Nombre d'éléments aligné à droite, comme les types des autres listes de liens.
                badge={t("boards.count", { count: board.data.items.length })}
                secondary={
                  colors.length > 0 ? (
                    <span className="flex -space-x-1">
                      {colors.map((color, index) => (
                        <span key={index} className="size-3 rounded-full border-2 border-card" style={{ backgroundColor: color }} />
                      ))}
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </LinkList>
      )}
      {picker}
    </CollapsibleCard>
  );
}
