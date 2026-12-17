import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BareCards } from "@/components/workspace/views/CollapsibleCard";
import { InspectorSlotContext, type InspectorPending } from "@/components/ui/inspectorSlot";
import { cn } from "@/lib/utils";
import { readStored, writeStored } from "@/lib/storage";

/*
 * Second affichage des fiches (bouton livre de la barre d'onglets) :
 * personnages, lieux, objets, faune et flore, factions, peuples, magie.
 *
 *   ┌───────────────────────────────────────────┬──────────────┐
 *   │ [image]  Nom                               │ Inspecteur × │
 *   │          badges                            │ Propriétés…  │
 *   │ Identité · Apparence · … · Liens · Trame   │ (champs de   │
 *   │ ─────────                                  │  la section  │
 *   │ lecture de la section choisie              │  affichée)   │
 *   │                                            │ [Enregistrer]│
 *   └───────────────────────────────────────────┴──────────────┘
 *
 * Un sous-onglet par section de la fiche (lecture, et son formulaire dans
 * l'inspecteur), puis un par bloc de liens (affiché tel quel, sans cadre).
 * L'inspecteur est ancré au bord droit ; il se ferme et se rouvre (choix
 * mémorisé sur l'appareil, pour toutes les fiches).
 */

/** Une section de la fiche : sa lecture (sous-onglet) et ses champs (inspecteur). */
export interface DockSection {
  id: string;
  icon: LucideIcon;
  title: string;
  /** Objectif de la section (le « i »). */
  info?: string;
  /** Remplissage (« 3 / 15 »), facultatif. */
  count?: string;
  /** Couleurs de l'icône (sinon : couleur principale). */
  tint?: CSSProperties;
  /** Lecture ; `onEdit` ouvre l'inspecteur sur cette section. */
  reading: (onEdit: () => void) => ReactNode;
  /** Champs modifiables, dans l'inspecteur. */
  form: ReactNode;
}

/** Un bloc affiché tel quel dans son sous-onglet (liens, planches, galerie…). */
export interface DockTab {
  id: string;
  title: string;
  content: ReactNode;
}

/** Champs en lignes compactes (intitulé à gauche, champ à droite) : dans l'inspecteur. */
const CompactFieldsContext = createContext(false);

export function useCompactFields(): boolean {
  return useContext(CompactFieldsContext);
}

/** Inspecteur ouvert, mémorisé sur l'appareil (le même pour toutes les fiches). */
const INSPECTOR_KEY = "ganis.sheet.inspector";

function loadInspectorOpen(): boolean {
  try {
    // Ancienne clé (fiche personnage seule) reprise si elle existe.
    const value = readStored(INSPECTOR_KEY) ?? readStored("ganis.characterSheet.inspector");
    return value !== "closed";
  } catch {
    return true;
  }
}

function saveInspectorOpen(open: boolean) {
  try {
    writeStored(INSPECTOR_KEY, open ? "open" : "closed");
  } catch {
    // Stockage indisponible : le choix vaut pour cette fiche seulement.
  }
}

interface SheetDockProps {
  /** Image de la fiche (portrait, bannière), à gauche du nom. */
  visual: ReactNode;
  /** Nom affiché (ou « Nouveau … »). */
  name: string;
  /** Nom encore vide : affiché en gris. */
  nameMuted?: boolean;
  /** Ligne sous le nom (surnom, emplacement…). */
  subtitle?: ReactNode;
  /** Pastilles sous le nom (rôle, type, statut…). */
  badges?: ReactNode;
  sections: DockSection[];
  tabs?: DockTab[];
  /**
   * Bas de l'inspecteur (Enregistrer, Versions, Supprimer…). Une fonction
   * reçoit `onSection` : vrai quand l'inspecteur montre une section de la
   * fiche, faux sur un sous-onglet (une case, un lien…), où les actions de
   * la fiche entière prêteraient à confusion.
   */
  actions?: ReactNode | ((context: { onSection: boolean }) => ReactNode);
  /** Sous-onglet à afficher de force (erreur à montrer…). */
  focusSection?: string | null;
}

export function SheetDock({ visual, name, nameMuted, subtitle, badges, sections, tabs = [], actions, focusSection }: SheetDockProps) {
  const { t } = useTranslation("characters");
  const baseId = useId();
  const [inspectorOpen, setInspectorOpenState] = useState(loadInspectorOpen);
  const [selected, setSelected] = useState<string>(sections[0]?.id ?? "");
  const tabsRef = useRef<HTMLDivElement>(null);
  /** Emplacement des actions (relier…) en haut de l'inspecteur : voir `inspectorSlot`. */
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  /** Action de l'inspecteur enregistrée par « Enregistrer » (voir `inspectorSlot`). */
  const [pending, setPending] = useState<InspectorPending | null>(null);
  /** Sous-onglets cachés à gauche / à droite (barre trop étroite) : une flèche pour y aller. */
  const [overflow, setOverflow] = useState({ left: false, right: false });

  /**
   * Largeur tirée à la main (px) ; `null` : largeur par défaut. Jamais
   * enregistrée : chaque affichage repart de la largeur par défaut.
   */
  const [inspectorWidth, setInspectorWidth] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);

  function setInspectorOpen(open: boolean) {
    setInspectorOpenState(open);
    saveInspectorOpen(open);
    setInspectorWidth(null);
  }

  /** Tire le bord gauche de l'inspecteur : de sa largeur par défaut jusqu'au milieu de la fiche. */
  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const aside = event.currentTarget.parentElement;
    if (!aside) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = aside.getBoundingClientRect().width;
    const { min, max } = inspectorBounds(aside);
    // Comme le panneau de gauche : le curseur reste « redimensionner » et rien n'est sélectionné.
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    setResizing(true);
    const move = (e: PointerEvent) => setInspectorWidth(Math.round(Math.min(max, Math.max(min, startWidth + startX - e.clientX))));
    const stop = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setResizing(false);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }

  /** Clavier : flèches gauche / droite (16 px), Origine : largeur par défaut. */
  function resizeWithKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    const aside = event.currentTarget.parentElement;
    if (!aside) return;
    const { min, max } = inspectorBounds(aside);
    const width = aside.getBoundingClientRect().width;
    const step = event.key === "ArrowLeft" ? 16 : event.key === "ArrowRight" ? -16 : 0;
    if (event.key === "Home") {
      event.preventDefault();
      setInspectorWidth(null);
    } else if (step) {
      event.preventDefault();
      setInspectorWidth(Math.round(Math.min(max, Math.max(min, width + step))));
    }
  }

  useEffect(() => {
    if (focusSection) setSelected(focusSection);
  }, [focusSection]);

  // Barre de défilement cachée : la molette fait défiler les sous-onglets de côté.
  useEffect(() => {
    const scroller = tabsRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (scroller.scrollWidth <= scroller.clientWidth) return;
      event.preventDefault();
      scroller.scrollLeft += event.deltaY;
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    const update = () =>
      setOverflow({
        left: scroller.scrollLeft > 1,
        right: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1,
      });
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  /** Fait défiler les sous-onglets d'environ une largeur de barre. */
  function scrollTabs(direction: 1 | -1) {
    const scroller = tabsRef.current;
    if (scroller) scroller.scrollBy({ left: direction * scroller.clientWidth * 0.7, behavior: "smooth" });
  }

  /** Choisit un sous-onglet et l'amène en entier dans la barre. */
  function choose(id: string) {
    setSelected(id);
    requestAnimationFrame(() => document.getElementById(tabId(id))?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }));
  }

  const tab = tabs.find((item) => item.id === selected);
  const current = sections.find((section) => section.id === selected) ?? sections[0];
  const selectedId = tab ? tab.id : current?.id;
  const all = [...sections, ...tabs];
  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = `${baseId}-reading`;
  const inspectorId = `${baseId}-inspector`;

  /** « Modifier » : ouvre l'inspecteur et met le curseur dans le premier champ. */
  function edit() {
    setInspectorOpen(true);
    requestAnimationFrame(() => document.getElementById(inspectorId)?.querySelector<HTMLElement>("input, textarea, select, button[role='combobox']")?.focus());
  }

  function onTabsKeyDown(event: React.KeyboardEvent) {
    // Flèches, Début, Fin : d'un sous-onglet à l'autre (un seul arrêt avec Tab).
    const ids = all.map((item) => item.id);
    const index = ids.indexOf(selectedId ?? "");
    const next =
      event.key === "ArrowRight"
        ? ids[(index + 1) % ids.length]
        : event.key === "ArrowLeft"
          ? ids[(index - 1 + ids.length) % ids.length]
          : event.key === "Home"
            ? ids[0]
            : event.key === "End"
              ? ids[ids.length - 1]
              : null;
    if (!next) return;
    event.preventDefault();
    setSelected(next);
    const button = document.getElementById(tabId(next));
    button?.focus();
    button?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return (
    <InspectorSlotContext.Provider value={{ element: inspectorOpen ? slot : null, open: () => setInspectorOpen(true), pending, setPending }}>
      {/* ================================================================
          LECTURE : en-tête, sous-onglets, section choisie
          ================================================================ */}
      <main className="screen-scroll relative flex min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <div className="@container mx-auto w-full max-w-5xl px-6 py-8 pb-24 lg:px-10">
          <div className="flex items-center gap-5">
            <div className="w-24 shrink-0">{visual}</div>
            {/* Nom et pastilles : les mêmes que sur la carte de présentation du formulaire. */}
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className={cn("font-heading text-lg font-semibold break-words", nameMuted && "text-muted-foreground")}>{name}</h2>
              {subtitle && <div className="text-sm text-muted-foreground">{subtitle}</div>}
              {badges && <div className="flex flex-wrap gap-1.5 pt-1">{badges}</div>}
            </div>
          </div>

          {/* Sous-onglets : une flèche de chaque côté quand certains sont cachés. */}
          <div className="relative mt-8 border-b">
            {overflow.left && (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => scrollTabs(-1)}
                className="absolute inset-y-0 left-0 z-10 flex w-10 items-center justify-start bg-gradient-to-r from-background via-background to-transparent pb-1 text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="size-4" />
              </button>
            )}
            {overflow.right && (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => scrollTabs(1)}
                className="absolute inset-y-0 right-0 z-10 flex w-10 items-center justify-end bg-gradient-to-l from-background via-background to-transparent pb-1 text-muted-foreground hover:text-foreground"
              >
                <ChevronRight className="size-4" />
              </button>
            )}
            <div
              ref={tabsRef}
              role="tablist"
              aria-label={t("reading.tabs")}
              onKeyDown={onTabsKeyDown}
              className="no-scrollbar flex gap-6 overflow-x-auto overflow-y-hidden overscroll-x-contain"
            >
              {all.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    id={tabId(item.id)}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={panelId}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => choose(item.id)}
                    className={cn(
                      "-mb-px shrink-0 border-b-2 px-0.5 pb-2.5 text-[0.95rem] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      isSelected ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {/* Largeur du titre en gras réservée d'avance (copie invisible) :
                        l'onglet choisi s'écrit plus épais sans pousser ses voisins. */}
                    <span className="inline-grid">
                      <span className="col-start-1 row-start-1">{item.title}</span>
                      <span className="invisible col-start-1 row-start-1 font-medium" aria-hidden="true">
                        {item.title}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div id={panelId} role="tabpanel" aria-labelledby={selectedId ? tabId(selectedId) : undefined} data-testid="sheet-summary" className="pt-8">
            {tab ? (
              // Le sous-onglet porte déjà le titre : la carte s'affiche sans cadre, dépliée.
              <BareCards>{tab.content}</BareCards>
            ) : (
              current?.reading(edit)
            )}
          </div>
        </div>
      </main>

      {/* ================================================================
          INSPECTEUR : ancré à droite, la section du sous-onglet affiché
          ================================================================ */}
      {inspectorOpen && (
        <aside
          aria-label={t("inspector.title")}
          data-testid="sheet-inspector"
          className={cn("relative flex shrink-0 flex-col border-l bg-card", inspectorWidth === null && !pending?.wide && INSPECTOR_DEFAULT_WIDTH)}
          // Action ouverte en grand (relation…) : la moitié de la fiche, sauf largeur tirée à la main.
          style={inspectorWidth !== null ? { width: inspectorWidth, maxWidth: "50%" } : pending?.wide ? { width: "50%" } : undefined}
        >
          {/* Poignée du bord gauche : tirer pour élargir (jusqu'au milieu), double-clic pour revenir. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t("inspector.resize")}
            title={t("inspector.resize")}
            tabIndex={0}
            onPointerDown={startResize}
            onKeyDown={resizeWithKeys}
            onDoubleClick={() => setInspectorWidth(null)}
            className={cn(
              "absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none",
              "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-primary after:opacity-0 after:transition-opacity",
              "hover:after:opacity-100 focus-visible:after:opacity-100",
              resizing && "after:opacity-100",
            )}
          />
          <div className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
            <h2 className="flex-1 text-sm font-semibold">{t("inspector.title")}</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("inspector.close")}
              title={t("inspector.close")}
              onClick={() => setInspectorOpen(false)}
            >
              <X />
            </Button>
          </div>

          {/* Place de la barre de défilement toujours réservée : rien ne bouge quand un bloc se replie. */}
          <div className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
            {/* Action en cours (relier un personnage, une planche…) : en tête de l'inspecteur. */}
            <div ref={setSlot} className="peer empty:hidden" />
            {/* Seulement la section du sous-onglet affiché ; les liens se modifient dans leur sous-onglet. */}
            {tab || !current ? (
              <p className="px-4 py-6 text-sm text-muted-foreground peer-[:not(:empty)]:hidden">{t("inspector.linksHint")}</p>
            ) : (
              // Le formulaire directement : le sous-onglet affiché dit déjà de quelle section il s'agit.
              <section id={inspectorId} aria-label={current.title}>
                <CompactFieldsContext.Provider value>
                  <div className="space-y-3 px-4 py-4">{current.form}</div>
                </CompactFieldsContext.Provider>
              </section>
            )}
          </div>

          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">
              {typeof actions === "function" ? actions({ onSection: !tab }) : actions}
            </div>
          )}
        </aside>
      )}
    </InspectorSlotContext.Provider>
  );
}

/** Largeur par défaut de l'inspecteur (rétablie à chaque affichage). */
const INSPECTOR_DEFAULT_WIDTH = "w-[clamp(18rem,30%,24rem)]";

/**
 * Largeurs permises : de la largeur par défaut au milieu de la fiche. La
 * place totale est celle de la lecture et de l'inspecteur réunis : le
 * parent direct peut être un formulaire en `display: contents`, sans
 * largeur propre.
 */
function inspectorBounds(aside: HTMLElement): { min: number; max: number } {
  const reading = aside.previousElementSibling;
  const total = aside.getBoundingClientRect().width + (reading?.getBoundingClientRect().width ?? 0);
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // Même règle que `INSPECTOR_DEFAULT_WIDTH` : clamp(18rem, 30 %, 24rem).
  const min = Math.min(24 * rem, Math.max(18 * rem, total * 0.3));
  return { min, max: Math.max(min, total / 2) };
}

/** Cadre du second affichage : la fiche et l'inspecteur côte à côte, sur toute la hauteur de l'onglet. */
export function DockShell({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1">{children}</div>;
}
