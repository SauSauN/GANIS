import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lightbulb, Plus } from "lucide-react";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { LinkList, LinkRow } from "@/components/links/LinkRow";
import { CollapsibleCard, useBareCards, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { boardLinksTo, boardTabId, type BoardLinkKind } from "@/lib/boards";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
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
 * un clic ouvre la planche dans son onglet. Aucune planche liée : rien dans
 * le formulaire ; dans le sous-onglet du second affichage, un bouton crée
 * une planche au nom de la fiche, déjà liée à elle, et l'ouvre.
 */
export function LinkedBoardsCard({ projectId, target, name, onOpenFeature }: LinkedBoardsCardProps) {
  const { t } = useTranslation("workspaceHome");
  const [open, setOpen] = useCollapsible(`ganis.sheet.boards.${target.kind}.collapsed`);
  const { boards, loaded } = useProjectBoards(projectId);
  const bare = useBareCards();
  const [creating, setCreating] = useState(false);
  const linked = boards.filter((board) => boardLinksTo(board.data, target.kind, target.id));

  /** Nouvelle planche au nom de la fiche, liée à elle, ouverte dans son onglet. */
  async function createLinked() {
    setCreating(true);
    try {
      const store = useBoardStore.getState();
      const board = await store.create(projectId, name.trim() || t("boards.untitled"));
      store.update(projectId, board.id, (data) => {
        if (!boardLinksTo(data, target.kind, target.id)) data.links.push({ kind: target.kind, id: target.id });
      });
      onOpenFeature(boardTabId(board.id));
    } catch (e) {
      notifyError(errorText(e), "boards");
    } finally {
      setCreating(false);
    }
  }

  if (linked.length === 0) {
    if (!bare || !loaded) return null;
    return (
      <SheetTabEmpty
        icon={Lightbulb}
        text={t("boards.links.sheetEmpty", { name })}
        action={{ label: t("boards.links.createLinked"), icon: Plus, busy: creating, run: () => void createLinked() }}
      />
    );
  }
  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Lightbulb}
      title={t("boards.links.cardTitle")}
      description={t("boards.links.cardDescription", { name })}
      count={linked.length}
    >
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
              detail={t("boards.count", { count: board.data.items.length })}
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
    </CollapsibleCard>
  );
}
