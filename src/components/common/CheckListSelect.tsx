import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, Search } from "lucide-react";
import { useCloseOnScroll } from "@/lib/useCloseOnScroll";
import { fold } from "@/lib/glossary";
import { cn } from "@/lib/utils";

export interface CheckOption {
  value: string;
  label: string;
  /** Groupe (titre affiché au-dessus de ses options). */
  group?: string;
  /** Retrait (arborescence du découpage…). */
  depth?: number;
}

interface CheckListSelectProps {
  /** Texte du bouton (« Ajouter un personnage… ») et nom de la liste. */
  label: string;
  options: CheckOption[];
  /** Valeurs cochées. */
  selected: string[];
  /** Coche ou décoche une option. */
  onToggle: (value: string, checked: boolean) => void;
  /** Nombre maximum d'options cochées (les autres se désactivent). */
  max?: number;
  disabled?: boolean;
  title?: string;
  /** Classes du bouton (celles des champs de l'écran). */
  className?: string;
  /** Identifiant du bouton (pour un `<label htmlFor>`). */
  id?: string;
}

/** Au-delà, une recherche apparaît en haut de la liste. */
const SEARCH_FROM = 10;

/**
 * Liste déroulante à choix multiples : chaque option a sa case à cocher,
 * directement dans la liste, qui reste ouverte pour en cocher plusieurs.
 * Utilisée partout où l'on peut choisir plusieurs éléments (personnages
 * d'une case ou d'un événement, liens, notes, fiches…).
 */
export function CheckListSelect({ label, options, selected, onToggle, max, disabled, title, className, id }: CheckListSelectProps) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const chosen = new Set(selected);
  const full = max !== undefined && chosen.size >= max;

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !listRef.current) return;
    const button = buttonRef.current.getBoundingClientRect();
    const list = listRef.current.getBoundingClientRect();
    const width = Math.max(button.width, 224);
    const below = button.bottom + 4 + list.height <= window.innerHeight - 8;
    const top = below ? button.bottom + 4 : Math.max(8, button.top - 4 - list.height);
    const left = Math.min(Math.max(8, button.left), window.innerWidth - width - 8);
    setPosition({ top, left, width });
    listRef.current.querySelector<HTMLElement>("input, [role='option']:not([aria-disabled='true'])")?.focus({ preventScroll: true });
  }, [open]);

  // Défiler la page ferme la liste (pas le défilement de la liste elle-même).
  useCloseOnScroll(open, listRef, () => dismiss(false));

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!listRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node)) dismiss(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function dismiss(focusButton: boolean) {
    setOpen(false);
    setPosition(null);
    setQuery("");
    if (focusButton) buttonRef.current?.focus();
  }

  const needle = fold(query.trim());
  const shown = needle ? options.filter((option) => fold(option.label).includes(needle)) : options;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[role='option']:not([aria-disabled='true'])") ?? []);
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
    else if (event.key === "Home" && current >= 0) next = 0;
    else if (event.key === "End" && current >= 0) next = items.length - 1;
    else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
      return;
    }
    if (next !== null && items[next]) {
      event.preventDefault();
      items[next].focus();
    }
  }

  let lastGroup: string | undefined;

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={title}
        onClick={() => (open ? dismiss(false) : setOpen(true))}
        className={cn("flex items-center gap-2 text-left text-muted-foreground", className)}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={listRef}
            onKeyDown={onKeyDown}
            style={{ top: position?.top ?? -9999, left: position?.left ?? -9999, width: position?.width }}
            className="fixed z-(--z-popover) flex max-h-80 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
          >
            {options.length >= SEARCH_FROM && (
              <label className="flex shrink-0 items-center gap-2 border-b px-2.5">
                <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("search")}
                  aria-label={t("search")}
                  className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
              </label>
            )}
            <div role="listbox" aria-label={label} aria-multiselectable="true" className="min-h-0 overflow-y-auto p-1">
              {shown.length === 0 && <p className="px-2 py-3 text-center text-sm text-muted-foreground">{t("noResults")}</p>}
              {shown.map((option) => {
                const checked = chosen.has(option.value);
                const blocked = !checked && full;
                const heading = option.group !== undefined && option.group !== lastGroup ? option.group : null;
                lastGroup = option.group;
                const toggle = () => !blocked && onToggle(option.value, !checked);
                return (
                  <div key={option.value}>
                    {heading && <p className="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{heading}</p>}
                    <div
                      role="option"
                      tabIndex={-1}
                      aria-selected={checked}
                      aria-disabled={blocked || undefined}
                      onClick={toggle}
                      onKeyDown={(event) => {
                        if (event.key === " " || event.key === "Enter") {
                          event.preventDefault();
                          toggle();
                        }
                      }}
                      style={option.depth ? { paddingLeft: `${0.5 + option.depth * 0.875}rem` } : undefined}
                      className={cn(
                        "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm outline-none select-none hover:bg-accent focus-visible:bg-accent",
                        blocked && "pointer-events-none opacity-50",
                      )}
                    >
                      {/* La case à cocher, directement dans la liste : la même que partout (index.css). */}
                      <input type="checkbox" checked={checked} readOnly tabIndex={-1} aria-hidden="true" className="pointer-events-none size-4" />
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
