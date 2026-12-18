import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, MoreHorizontal, type LucideIcon } from "lucide-react";
import { useCloseOnScroll } from "@/lib/useCloseOnScroll";
import { cn } from "@/lib/utils";
import { moveMenuFocus } from "@/lib/menuKeys";

export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Raccourci affiché (« Alt+↑ »). */
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  /** Trait de séparation avant l'élément. */
  separated?: boolean;
  /** Option à cocher (choix parmi plusieurs) : cochée ou non ; absent : simple action. */
  checked?: boolean;
  /** Interrupteur (activé ou non) : le menu reste ouvert pour voir le changement. */
  toggle?: boolean;
  run: () => void;
}

interface ActionMenuProps {
  label: string;
  items: MenuItem[];
  /** Bouton d'ouverture (par défaut : « … »). */
  trigger?: ReactNode;
  className?: string;
}

/**
 * Menu « … » d'une ligne : s'ouvre au clic, se parcourt au clavier
 * (flèches, Début, Fin, Échap), se place là où il y a de la place.
 */
export function ActionMenu({ label, items, trigger, className }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !menuRef.current) return;
    const button = buttonRef.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();
    const below = button.bottom + 4 + menu.height <= window.innerHeight - 8;
    const top = below ? button.bottom + 4 : Math.max(8, button.top - 4 - menu.height);
    const left = Math.min(Math.max(8, button.right - menu.width), window.innerWidth - menu.width - 8);
    setPosition({ top, left });
    menuRef.current.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus({ preventScroll: true });
  }, [open]);

  // Défiler la page ferme le menu.
  useCloseOnScroll(open, menuRef, () => dismiss(false));

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node)) {
        dismiss(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function dismiss(focusButton: boolean) {
    setOpen(false);
    setPosition(null);
    if (focusButton) buttonRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (moveMenuFocus(event, menuRef.current, "button:not([disabled])")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
      return;
    } else if (event.key === "Tab") {
      event.preventDefault();
      dismiss(true);
      return;
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? dismiss(false) : setOpen(true))}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          open && "bg-accent text-foreground",
          className,
        )}
      >
        {trigger ?? <MoreHorizontal className="size-4" />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={{ top: position?.top ?? -9999, left: position?.left ?? -9999 }}
            className="fixed z-(--z-popover) min-w-56 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.id}>
                  {item.separated && <div role="separator" className="my-1 h-px bg-border" />}
                  <button
                    type="button"
                    role={item.toggle !== undefined ? "menuitemcheckbox" : item.checked === undefined ? "menuitem" : "menuitemradio"}
                    aria-checked={item.toggle ?? item.checked}
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.toggle === undefined) dismiss(false);
                      item.run();
                    }}
                    className={cn(
                      "flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                      item.danger && "text-destructive",
                    )}
                  >
                    {Icon ? <Icon className="size-4 shrink-0" /> : <span className="size-4" />}
                    <span className="flex-1">{item.label}</span>
                    {item.hint && <kbd className="text-xs text-muted-foreground">{item.hint}</kbd>}
                    {item.checked && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    {item.toggle !== undefined && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors",
                          item.toggle ? "bg-primary" : "bg-muted-foreground/40",
                        )}
                      >
                        <span
                          className={cn(
                            "size-3 rounded-full bg-background shadow-sm transition-transform",
                            item.toggle ? "translate-x-3.5" : "translate-x-0.5",
                          )}
                        />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
