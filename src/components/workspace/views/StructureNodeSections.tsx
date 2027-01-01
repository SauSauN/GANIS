/** Fiche d'un élément du découpage : cartes et sections (liens avec l'univers, éléments enfants) (voir `StructureNodeView.tsx`). */
import { useInspectorSave } from "@/components/ui/inspectorSlot";
import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ActionMenu, type MenuItem } from "@/components/documents/ActionMenu";
import { LinkGroup, LinkList, LinkMark, LinkRow } from "@/components/links/LinkRow";
import { useTranslation } from "react-i18next";
import { Flag, Globe, Info, ListTree, Network, Plus, Trash2, type LucideIcon } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CollapsibleCard, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { cardContentClass, fieldClass } from "@/components/workspace/views/PageShell";
import { cn } from "@/lib/utils";
import type { StructureNode } from "@/types";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";

// ----------------------------------------------------------------------------
// Sections
// ----------------------------------------------------------------------------

export function InfoCard({ children }: { children: ReactNode }) {
  const { t } = useTranslation("structure");
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.info.collapsed");

  return (
    <CollapsibleCard open={open} onOpenChange={setOpen} icon={Info} title={t("node.sections.info.title")} description={t("node.sections.info.description")}>
      {children}
    </CollapsibleCard>
  );
}

export interface LinkItem {
  id: string;
  name: string;
  /** Vignette de la liste. */
  visual: ReactNode;
  /** Petite vignette des pastilles. */
  chip: ReactNode;
  badge?: ReactNode;
  tab: string;
}

/** Une sorte d'élément de la carte (personnages, lieux, objets…). */
export interface LinkGroupSpec {
  key: string;
  icon: LucideIcon;
  title: string;
  items: LinkItem[];
  direct: { id: string; role: string }[];
  indirect: { id: string; nodeIds: string[] }[];
  /** Fiches dont la « première apparition » est cet élément. */
  firstHere: string[];
  roles: string[];
  roleLabel: (role: string) => string;
  onLink: (id: string, role: string) => Promise<void>;
  onUnlink: (id: string) => Promise<void>;
}

export interface UniverseLinksSectionProps {
  name: string;
  loading: boolean;
  groups: LinkGroupSpec[];
  labelOfNode: (id: string) => string;
  onOpenFeature: (featureId: string) => void;
}

/** Lien ouvert dans la fenêtre (`id` vide : nouveau lien). */
export interface EditingLink {
  group: string;
  id: string;
  role: string;
}

/**
 * « Liens avec l'univers » : personnages, lieux et fiches du monde liés à
 * l'élément, dans une seule carte rangée par sorte, présentée comme sur les
 * fiches : « Ajouter un lien » dans le titre (une sorte, puis une fenêtre),
 * une ligne par lien avec son rôle, un crayon pour le modifier ou le
 * retirer. Les fiches dont c'est la première apparition ont leur ligne.
 * Ce qui est lié à un élément contenu (une page d'un chapitre…) est lié à
 * celui-ci aussi : même liste, sans distinction (on indique seulement où).
 */
export function UniverseLinksSection({ name, loading, groups, labelOfNode, onOpenFeature }: UniverseLinksSectionProps) {
  const { t } = useTranslation("structure");
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.universe.collapsed");
  const [editing, setEditing] = useState<EditingLink | null>(null);

  const itemsOf = new Map(groups.map((group) => [group.key, new Map(group.items.map((item) => [item.id, item]))]));
  const total = groups.reduce((sum, group) => sum + group.direct.length + group.indirect.length, 0);

  const addItems: MenuItem[] = groups.map((group) => {
    const linked = new Set(group.direct.map((link) => link.id));
    return {
      id: group.key,
      label: group.title,
      icon: group.icon,
      disabled: !group.items.some((item) => !linked.has(item.id)),
      run: () => {
        setOpen(true);
        setEditing({ group: group.key, id: "", role: group.roles[0] });
      },
    };
  });

  const visible = groups.filter((group) => {
    const linked = new Set(group.direct.map((link) => link.id));
    return group.direct.length > 0 || group.indirect.length > 0 || group.firstHere.some((id) => !linked.has(id));
  });

  const editingGroup = editing ? groups.find((group) => group.key === editing.group) : undefined;

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Globe}
      title={t("node.sections.universe.title")}
      description={t("node.sections.universe.description", { name })}
      count={total}
      contentClassName={`${cardContentClass} space-y-5`}
      actions={
        !loading && addItems.some((item) => !item.disabled) ? (
          <ActionMenu
            label={t("node.sections.universe.add")}
            // Bouton « + » : plein, de la couleur principale (comme « Ajouter un post-it »).
            className={cn(buttonVariants(), "w-auto hover:text-primary-foreground")}
            trigger={
              <>
                <Plus className="size-4" />
                <span className="hidden sm:inline">{t("node.sections.universe.add")}</span>
              </>
            }
            items={addItems}
          />
        ) : undefined
      }
    >
      {loading ? (
        // Mêmes groupes de liens : titre souligné, puis lignes (vignette, nom, détail).
        <SkeletonStatus label={t("node.loading")} className="space-y-5">
          {[3, 2].map((rows, group) => (
            <section key={group}>
              <div className="border-b pb-3">
                <SkeletonLine className="text-lg" width="w-40" />
              </div>
              <div className="divide-y divide-border/60 border-b border-border/60">
                {Array.from({ length: rows }, (_, index) => (
                  <div key={index} className="flex items-center gap-3 py-3">
                    <Skeleton className="size-8 shrink-0 rounded-md" />
                    <div className="min-w-0 flex-1">
                      <SkeletonLine className="text-sm" width={widthAt(group * 3 + index)} />
                      <SkeletonLine className="mt-0.5 text-xs" width="w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </SkeletonStatus>
      ) : (
        <>
          {visible.length === 0 && (
            <SheetTabEmpty
              icon={Globe}
              text={groups.some((group) => group.items.length > 0) ? t("node.sections.universe.empty") : t("node.sections.universe.noItems")}
            />
          )}

          <div className="space-y-5">
            {visible.map((group) => {
              const byId = itemsOf.get(group.key)!;
              const linked = new Set(group.direct.map((link) => link.id));
              const first = new Set(group.firstHere);

              return (
                <LinkGroup key={group.key} title={group.title} count={group.direct.length + group.indirect.length}>
                  <LinkList>
                    {/* Première apparition (sans lien) : en tête, comme sur les fiches. */}
                    {group.firstHere
                      .filter((id) => !linked.has(id))
                      .map((id) => {
                        const item = byId.get(id);
                        if (!item) return null;
                        return (
                          <LinkRow
                            key={`first-${id}`}
                            thumb={item.visual}
                            label={
                              <span className="inline-flex items-center gap-1">
                                <Flag className="size-3.5" aria-hidden="true" />
                                {t("story.firstAppearance")}
                              </span>
                            }
                            name={item.name}
                            onOpen={() => onOpenFeature(item.tab)}
                          />
                        );
                      })}

                    {group.direct.map((link) => {
                      const item = byId.get(link.id);
                      if (!item) return null;
                      return (
                        <LinkRow
                          key={link.id}
                          thumb={item.visual}
                          label={group.roleLabel(link.role)}
                          name={item.name}
                          onOpen={() => onOpenFeature(item.tab)}
                          detail={first.has(link.id) ? t("story.firstAppearance") : undefined}
                          onEdit={() => setEditing({ group: group.key, id: link.id, role: link.role })}
                          editLabel={t("story.editLink")}
                        />
                      );
                    })}

                    {/* Liés à un élément contenu : liés à celui-ci aussi (on indique où). */}
                    {group.indirect.map((mention) => {
                      const item = byId.get(mention.id);
                      if (!item) return null;
                      const where = mention.nodeIds.map(labelOfNode);
                      return (
                        <LinkRow
                          key={`inside-${mention.id}`}
                          thumb={item.visual}
                          name={item.name}
                          onOpen={() => onOpenFeature(item.tab)}
                          // Nom seul en tête ; en dessous, le premier endroit (le reste au survol) ;
                          // à droite, le nombre d'endroits, plutôt qu'un « +5 » collé au texte.
                          secondary={
                            where.length > 1 ? t("story.insideMore", { where: where[0], count: where.length - 1 }) : t("story.inside", { where: where[0] })
                          }
                          badge={where.length > 1 ? t("story.insideCount", { count: where.length }) : undefined}
                          hint={where.join("\n")}
                        />
                      );
                    })}
                  </LinkList>
                </LinkGroup>
              );
            })}
          </div>
        </>
      )}

      {editing && editingGroup && <NodeLinkDialog group={editingGroup} initial={editing} onClose={() => setEditing(null)} />}
    </CollapsibleCard>
  );
}

/**
 * Lien de l'élément avec un personnage, un lieu ou une fiche du monde :
 * l'élément lié et son rôle. Un lien existant peut changer de rôle ou être
 * retiré.
 */
export function NodeLinkDialog({ group, initial, onClose }: { group: LinkGroupSpec; initial: EditingLink; onClose: () => void }) {
  const { t } = useTranslation(["structure", "common"]);
  const itemFieldId = useId();
  const roleFieldId = useId();
  const [itemId, setItemId] = useState(initial.id);
  const [role, setRole] = useState(initial.role);
  const [busy, setBusy] = useState(false);
  const editingExisting = initial.id !== "";

  const linked = new Set(group.direct.map((link) => link.id));
  const choices = group.items.filter((item) => item.id === initial.id || !linked.has(item.id)).sort((a, b) => a.name.localeCompare(b.name));

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  // Dans l'inspecteur : « Enregistrer » de la fiche valide (pas de boutons ici).
  const inPanel = useInspectorSave(
    true,
    () => {
      if (itemId) void run(() => group.onLink(itemId, role));
    },
    busy,
  );

  // Rendue hors de la fiche (portail) : la fiche contient un formulaire.
  return createPortal(
    <Dialog inspector open onOpenChange={(value) => !value && !busy && onClose()} className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{editingExisting ? t("story.editLink") : `${t("node.sections.universe.add")} · ${group.title}`}</DialogTitle>
      </DialogHeader>

      <div className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={itemFieldId}>{group.title}</Label>
          <select
            id={itemFieldId}
            value={itemId}
            disabled={busy || editingExisting}
            onChange={(e) => setItemId(e.target.value)}
            className={cn(fieldClass, "h-9")}
          >
            <option value="">{t("node.sections.universe.choose")}</option>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={roleFieldId}>{t("node.role")}</Label>
          <select id={roleFieldId} value={role} disabled={busy} onChange={(e) => setRole(e.target.value)} className={cn(fieldClass, "h-9")}>
            {group.roles.map((value) => (
              <option key={value} value={value}>
                {group.roleLabel(value)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <DialogFooter className={cn(inPanel && !editingExisting && "hidden")}>
        {editingExisting && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => void run(() => group.onUnlink(initial.id))}
          >
            <Trash2 />
            {t("node.remove")}
          </Button>
        )}
        {!inPanel && (
          <>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              {t("common:actions.cancel")}
            </Button>
            <Button type="button" disabled={busy || !itemId} onClick={() => void run(() => group.onLink(itemId, role))}>
              {busy && <LoadingDots />}
              {t("common:actions.save")}
            </Button>
          </>
        )}
      </DialogFooter>
    </Dialog>,
    document.body,
  );
}

export interface ChildrenCardProps {
  name: string;
  items: StructureNode[];
  headingLabel: (node: StructureNode) => string;
  colorOf: (node: StructureNode) => string;
  /** Pastille à droite : ce que contient l'élément (« 12 pages »). */
  countOf: (node: StructureNode) => string | undefined;
  canAdd: boolean;
  addLabel: string;
  onAdd: () => void;
  onOpen: (id: string) => void;
}

/** Éléments contenus (cliquer ouvre leur fiche). */
export function ChildrenCard({ name, items, headingLabel, colorOf, countOf, canAdd, addLabel, onAdd, onOpen }: ChildrenCardProps) {
  const { t } = useTranslation("structure");
  const [open, setOpen] = useCollapsible("ganis.nodeSheet.children.collapsed");

  return (
    <CollapsibleCard
      open={open}
      onOpenChange={setOpen}
      icon={Network}
      title={t("node.sections.children.title")}
      description={t("node.sections.children.description", { name })}
      count={items.length}
      actions={
        canAdd ? (
          <Button type="button" onClick={onAdd}>
            <Plus />
            <span className="hidden sm:inline">{addLabel}</span>
          </Button>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <SheetTabEmpty icon={ListTree} text={t("node.sections.children.empty")} />
      ) : (
        // Même présentation que « Liens avec l'univers » : la couleur du
        // niveau en vignette, le titre seul en tête, le début du résumé
        // dessous, et ce qu'il contient dans une pastille à droite.
        <LinkList topLine>
          {items.map((child) => (
            <LinkRow
              key={child.id}
              thumb={
                <LinkMark color={colorOf(child)}>
                  <ListTree />
                </LinkMark>
              }
              name={headingLabel(child)}
              onOpen={() => onOpen(child.id)}
              secondary={child.summary.trim() || undefined}
              badge={countOf(child)}
              // Même hauteur pour toutes, que le résumé soit vide, court ou sur deux lignes.
              className="min-h-20"
              hint={child.summary.trim() || undefined}
            />
          ))}
        </LinkList>
      )}
    </CollapsibleCard>
  );
}
