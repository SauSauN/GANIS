import { softColor } from "@/lib/colorTheme";
import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight } from "lucide-react";
import { StructureItemMenu } from "@/components/common/PanelItemMenus";
import { TreeGuides } from "@/components/common/TreeGuides";
import { useProjectStructure } from "@/components/structure/useProjectStructure";
import { buildStructureTree, flattenVisible, structureNodeTabId } from "@/lib/structure";
import { activeGuide } from "@/lib/treeGuides";
import { cn } from "@/lib/utils";
import { IconSwap } from "@/components/common/IconSwap";
import { SkeletonTree } from "@/components/ui/skeleton";

/** Au-delà, seules les lignes visibles de l'arborescence sont créées (voir `StructurePlanView`). */
const VIRTUAL_FROM = 300;
/** Hauteur d'une ligne, avant mesure. */
const ROW_HEIGHT = 28;

interface SideBarStructureProps {
  projectId: string;
  activeTab: string | null;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Arborescence du découpage dans le panneau du module « Découpage », sous
 * « Plan du récit » (comme les dossiers dans l'explorateur de VS Code).
 * Un clic ouvre la fiche de l'élément (personnages et lieux liés…) ; la
 * flèche replie ou déplie ce qu'il contient. Les noms et numéros sont ceux du plan, à jour à chaque
 * modification.
 */
export function SideBarStructure({ projectId, activeTab, onOpenFeature }: SideBarStructureProps) {
  const { t } = useTranslation("structure");
  const { structure, levels, headingOf, colorOf } = useProjectStructure(projectId);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const rows = useMemo(() => (structure ? flattenVisible(buildStructureTree(structure.nodes), collapsed) : []), [structure, collapsed]);
  const guideOf = activeGuide(
    rows.map((node) => node.depth),
    rows.findIndex((node) => structureNodeTabId(node.id) === activeTab),
  );

  // Grand découpage : seules les lignes visibles sont créées.
  const listRef = useRef<HTMLUListElement>(null);
  const virtual = rows.length > VIRTUAL_FROM;
  const virtualizer = useVirtualizer({
    count: virtual ? rows.length : 0,
    enabled: virtual,
    getScrollElement: () => listRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index]?.id ?? index,
    overscan: 15,
  });
  const items = virtual
    ? virtualizer.getVirtualItems().map((item) => ({ index: item.index, start: item.start }))
    : rows.map((_, index) => ({ index, start: 0 }));

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const total = structure?.nodes.length ?? 0;

  return (
    <section aria-labelledby="sidebar-structure" className="mt-4 flex min-h-0 flex-1 flex-col">
      <h3 id="sidebar-structure" className="px-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t("sidebar.title")}
        {total > 0 && ` (${total})`}
      </h3>

      {!structure ? (
        <SkeletonTree label={t("sidebar.loading")} tree />
      ) : total === 0 ? (
        <p className="px-4 text-xs text-muted-foreground">{t("sidebar.empty")}</p>
      ) : (
        <ul ref={listRef} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2" role="tree" aria-labelledby="sidebar-structure">
          {/* Grand découpage : la hauteur de toutes les lignes, les visibles placées dedans. */}
          {virtual && <li role="none" aria-hidden="true" style={{ height: virtualizer.getTotalSize() }} />}
          {items.map(({ index, start }) => {
            const node = rows[index];
            const expanded = !collapsed.has(node.id);
            const heading = headingOf(node);
            const tabId = structureNodeTabId(node.id);
            const active = activeTab === tabId;

            return (
              <StructureItemMenu
                key={node.id}
                projectId={projectId}
                node={node}
                label={heading.label}
                canAddInside={node.level + 1 < levels.length}
                onOpen={() => onOpenFeature(tabId)}
                onOpenFeature={onOpenFeature}
              >
                {(onContextMenu) => (
                  <li
                    ref={virtual ? virtualizer.measureElement : undefined}
                    data-index={index}
                    onContextMenu={onContextMenu}
                    role="treeitem"
                    aria-level={node.depth + 1}
                    aria-expanded={node.children.length > 0 ? expanded : undefined}
                    className={cn("flex items-center", virtual ? "absolute inset-x-2 top-0" : "relative")}
                    style={{ paddingLeft: `${node.depth * 0.875}rem`, transform: virtual ? `translateY(${start}px)` : undefined }}
                  >
                    <TreeGuides depth={node.depth} active={guideOf(index)} />
                    <button
                      type="button"
                      tabIndex={node.children.length > 0 ? 0 : -1}
                      onClick={() => toggle(node.id)}
                      aria-label={expanded ? t("sidebar.collapse") : t("sidebar.expand")}
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent",
                        node.children.length === 0 && "invisible",
                      )}
                    >
                      <IconSwap state={expanded}>{expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}</IconSwap>
                    </button>

                    <button
                      type="button"
                      title={heading.label}
                      aria-current={active ? "page" : undefined}
                      onClick={() => onOpenFeature(tabId)}
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-sidebar-accent",
                        active && "bg-sidebar-accent",
                      )}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: softColor(colorOf(node)) }} />
                      <span className="min-w-0 flex-1 truncate text-left">
                        {heading.number !== null ? (
                          <>
                            <span className="font-medium">{heading.prefix}</span>
                            {heading.title && <span className="text-muted-foreground"> — {heading.title}</span>}
                          </>
                        ) : (
                          <span className="italic">{heading.label}</span>
                        )}
                      </span>
                    </button>
                  </li>
                )}
              </StructureItemMenu>
            );
          })}
        </ul>
      )}
    </section>
  );
}
