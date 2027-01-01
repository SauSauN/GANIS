import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, ChevronsDownUp, ChevronsUpDown, CircleAlert, FolderOpen, Info, X } from "lucide-react";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { NOTIFICATION_DURATION_FACTOR, useNotificationSettings } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { toast as showToast, useToastStore, type Toast } from "@/stores/toastStore";

/** La pile dont ce message est le premier. */
interface Pile {
  count: number;
  open: boolean;
  toggle: () => void;
}

interface ToastItemProps {
  toast: Toast;
  factor: number;
  fromTop: boolean;
  /** Message rangé derrière la pile : invisible, mais son temps passe. */
  hidden?: boolean;
  /** Suspend la disparition (souris sur la pile étalée). */
  hold?: boolean;
  pile?: Pile;
}

/**
 * Un message : disparaît seul, sauf pendant que la souris ou le clavier est
 * dessus, ou si l'utilisateur a choisi de fermer les messages lui-même.
 */
function ToastItem({ toast, factor, fromTop, hidden, hold, pile }: ToastItemProps) {
  const { t } = useTranslation("common");
  const dismiss = useToastStore((state) => state.dismiss);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const remaining = useRef(toast.duration * factor);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    if ((paused && !hidden) || hold || remaining.current === Infinity) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => dismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1500, remaining.current - (Date.now() - startedAt.current));
    };
  }, [paused, hidden, hold, dismiss, toast.id]);

  const Icon = toast.tone === "success" ? CheckCircle2 : toast.tone === "error" ? CircleAlert : Info;

  const piled = pile && !pile.open;

  const card = (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      // Un clic n'importe où sur la pile l'étale ; au clavier, le bouton du nombre.
      onClick={(event) => {
        if (piled && !(event.target as Element).closest("button")) pile.toggle();
      }}
      className={cn(
        "pointer-events-auto flex min-h-12 w-full items-center gap-3 rounded-lg border bg-popover px-4 py-2 text-sm text-popover-foreground shadow-lg",
        "animate-in fade-in",
        fromTop ? "slide-in-from-top-2" : "slide-in-from-bottom-2",
        toast.tone === "error" && "border-destructive/40",
        piled && "cursor-pointer",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          toast.tone === "success" && "confirm-pulse rounded-full text-success [--pulse-color:var(--success)]",
          toast.tone === "error" && "text-destructive",
          toast.tone === "info" && "text-muted-foreground",
        )}
      />
      <p className="min-w-0 flex-1 break-words whitespace-pre-line">{toast.message}</p>

      {/* Fichier exporté : ouvrir son dossier. */}
      {toast.reveal && (
        <button
          type="button"
          onClick={() => {
            const path = toast.reveal;
            if (path) api.revealExportedFile(path).catch((e) => showToast({ tone: "error", message: errorText(e) }));
          }}
          aria-label={t("actions.showInFolder")}
          title={t("actions.showInFolder")}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10"
        >
          <FolderOpen className="size-4" />
        </button>
      )}

      {toast.secondary && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await toast.secondary?.run();
              dismiss(toast.id);
            } finally {
              setBusy(false);
            }
          }}
          className="h-8 shrink-0 rounded-md px-3 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          {toast.secondary.label}
        </button>
      )}

      {toast.action && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await toast.action?.run();
            } finally {
              setBusy(false);
            }
          }}
          className="h-8 shrink-0 rounded-md px-3 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
        >
          {toast.action.label}
        </button>
      )}

      {pile && (
        <button
          type="button"
          aria-expanded={pile.open}
          onClick={pile.toggle}
          aria-label={pile.open ? t("toasts.collapse") : t("toasts.expand", { count: pile.count })}
          title={pile.open ? t("toasts.collapse") : t("toasts.expand", { count: pile.count })}
          className="flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground tabular-nums hover:bg-muted hover:text-foreground"
        >
          {pile.count}
          {pile.open ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
        </button>
      )}

      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label={t("actions.close")}
        title={t("actions.close")}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );

  return (
    <div className={cn("relative isolate w-full max-w-md", hidden && "hidden")}>
      {/* Bords des messages rangés derrière. */}
      {piled &&
        ["inset-x-2", "inset-x-4"]
          .slice(0, pile.count - 1)
          .map((inset, index) => (
            <span
              key={inset}
              aria-hidden
              className={cn("absolute h-full rounded-lg border bg-popover shadow-sm", inset)}
              style={{ zIndex: -1 - index, [fromTop ? "bottom" : "top"]: `${-0.375 * (index + 1)}rem` }}
            />
          ))}
      {card}
    </div>
  );
}

/**
 * Messages temporaires, à l'endroit choisi dans les paramètres : par défaut en
 * bas au centre, au-dessus de la barre d'état. En haut, sous la barre de
 * titre, le plus récent est le plus près du bord, comme en bas.
 *
 * Étalés (par défaut), ou regroupés en une pile : le dernier message devant,
 * leur nombre à côté, et un clic les étale tous. Une erreur passe toujours
 * devant. La pile étalée reste ouverte tant que la souris est dessus.
 *
 * Lus par les lecteurs d'écran (`role="status"`).
 */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const { layout, position, duration } = useNotificationSettings();
  const [open, setOpen] = useState(false);
  const [hold, setHold] = useState(false);
  const [count, setCount] = useState(toasts.length);
  const fromTop = position.startsWith("top");

  if (count !== toasts.length) {
    setCount(toasts.length);
    // Un message fermé sous la souris ne signale pas son départ : la pause
    // s'arrête là, et reprend si la souris est sur un autre message.
    if (toasts.length < count) setHold(false);
  }

  const grouped = layout === "stack" && toasts.length > 1;
  // Il ne reste rien à étaler : la prochaine pile commence fermée.
  if (open && !grouped) setOpen(false);

  // Le message de devant reste près du bord : il ne bouge pas quand on étale.
  const front = toasts.filter((item) => item.tone === "error").pop() ?? toasts[toasts.length - 1];
  const ordered = grouped ? [...toasts.filter((item) => item !== front), front] : toasts;

  return (
    <div
      aria-live="polite"
      onMouseOver={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
      className={cn(
        "pointer-events-none fixed inset-x-0 z-(--z-popover) flex gap-2 px-4",
        fromTop ? "top-11 flex-col-reverse" : "bottom-9 flex-col",
        position.endsWith("left") ? "items-start" : position.endsWith("right") ? "items-end" : "items-center",
      )}
    >
      {ordered.map((item) => (
        <ToastItem
          key={`${item.id}-${duration}`}
          toast={item}
          factor={NOTIFICATION_DURATION_FACTOR[duration]}
          fromTop={fromTop}
          hidden={grouped && !open && item !== front}
          hold={grouped && open && hold}
          pile={grouped && item === front ? { count: toasts.length, open, toggle: () => setOpen(!open) } : undefined}
        />
      ))}
    </div>
  );
}
