import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  Bug,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderKanban,
  Globe,
  Keyboard,
  LayoutPanelLeft,
  ListTree,
  MapPin,
  Megaphone,
  Network,
  Package,
  Palette,
  PenLine,
  Save,
  Search,
  StickyNote,
  Trash2,
  Users,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import ganisLogo from "@/assets/ganis-logo.png";
import { SameWidth } from "@/components/common/SameWidth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { writeText as writeNativeClipboard } from "@tauri-apps/plugin-clipboard-manager";
import { api, isTauri } from "@/lib/api";
import { notifyError, notifyDone } from "@/lib/notify";
import { toast } from "@/stores/toastStore";
import { useUpdateStore } from "@/stores/updateStore";
import { UpdateDialog } from "@/components/layout/UpdateDialog";
import { checkForUpdate, openReleasePage, setAutoUpdateCheck, shouldAutoCheck, UPDATE_HOST, useAutoUpdateCheck, type UpdateCheck } from "@/lib/updates";
import { buildReport, ignoreError } from "@/lib/problemReport";
import { RELEASES, releaseId, shouldShowWhatsNew } from "@/lib/releaseNotes";
import { useSaveStatusStore } from "@/lib/saveStatus";
import { useAuthStore } from "@/stores/authStore";
import { comboParts, REFERENCE, SHORTCUTS, useHelpStore, type AppAction, type KeyCombo, type KeyLabels } from "@/lib/shortcuts";
import { InfoTip } from "@/components/common/InfoTip";
import { useKeyLabels } from "@/lib/keyLabels";
import { cn } from "@/lib/utils";
import { CENTER_SECTIONS, helpSectionOfTab, type CenterSection } from "@/components/layout/helpSection";
import { loose, looseObjects } from "@/i18n/loose";

// ----------------------------------------------------------------------------
// Guide de démarrage
// ----------------------------------------------------------------------------

/**
 * Étapes du guide, dans l'ordre. Textes : `help.json` → `guide.steps.<id>`
 * (`title`, `text`, et `points` : la liste des points clés).
 */
const STEPS: Array<{ id: string; icon: LucideIcon }> = [
  { id: "projects", icon: FolderKanban },
  { id: "spaces", icon: Globe },
  { id: "layout", icon: LayoutPanelLeft },
  { id: "synopsis", icon: PenLine },
  { id: "characters", icon: Users },
  { id: "locations", icon: MapPin },
  { id: "world", icon: Package },
  { id: "relations", icon: Network },
  { id: "structure", icon: ListTree },
  { id: "plot", icon: Waypoints },
  { id: "notes", icon: StickyNote },
  { id: "search", icon: Search },
  { id: "saving", icon: Save },
  { id: "trash", icon: Trash2 },
  { id: "export", icon: Download },
  { id: "personalize", icon: Palette },
  { id: "keyboard", icon: Keyboard },
];

function GuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["help", "common"]);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const last = step === STEPS.length - 1;
  const tt = loose(t);
  const pointsOf = (id: string) => {
    const points = t(`guide.steps.${id}.points` as never, { returnObjects: true }) as unknown;
    return Array.isArray(points) ? (points as string[]) : [];
  };

  return (
    // Assez large pour que l'étape la plus longue tienne sans barre de
    // défilement sur un écran d'ordinateur portable.
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-5xl" guardInput={false}>
      <DialogHeader>
        <p className="text-xs font-medium text-primary">{t("guide.progress", { current: step + 1, total: STEPS.length })}</p>
        <DialogTitle>{t("guide.title")}</DialogTitle>
        <DialogDescription>{t("guide.description")}</DialogDescription>
      </DialogHeader>

      {/* Toutes les étapes dans la même case, une seule visible : la fenêtre
          garde la hauteur de la plus longue, et les boutons ne bougent pas. */}
      <div className="mt-5 grid rounded-lg border bg-muted/30">
        {STEPS.map(({ id, icon: Icon }, index) => (
          <div key={id} aria-hidden={index !== step} className={cn("col-start-1 row-start-1 flex gap-4 p-5", index !== step && "invisible")}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 space-y-3">
              <h3 className="font-semibold">{tt(`guide.steps.${id}.title`)}</h3>
              <p className="text-sm leading-6 text-muted-foreground">{tt(`guide.steps.${id}.text`)}</p>

              {pointsOf(id).length > 0 && (
                <ul className="space-y-1.5">
                  {pointsOf(id).map((point) => (
                    <li key={point} className="flex gap-2 text-sm leading-6">
                      <Check className="mt-1 size-4 shrink-0 text-primary" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Points de progression : un clic va directement à l'étape. */}
      <div className="mt-4 flex justify-center gap-1" role="tablist" aria-label={t("guide.title")}>
        {STEPS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={index === step}
            aria-label={tt(`guide.steps.${item.id}.title`)}
            title={tt(`guide.steps.${item.id}.title`)}
            onClick={() => setStep(index)}
            className="flex size-6 items-center justify-center"
          >
            <span className={cn("size-2 rounded-full bg-muted-foreground/30 transition-all", index === step && "w-5 bg-primary")} />
          </button>
        ))}
      </div>

      <DialogFooter>
        {/* « Fermer le guide » à gauche, loin de la navigation. */}
        <Button variant="ghost" className="sm:mr-auto" onClick={onClose}>
          {t("guide.close")}
        </Button>
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
          <ChevronLeft className="mr-1 size-4" />
          {t("guide.previous")}
        </Button>
        <Button onClick={() => (last ? onClose() : setStep(step + 1))}>
          <SameWidth
            active={last ? 1 : 0}
            labels={[
              <>
                {t("guide.next")}
                <ChevronRight className="ml-1 size-4" />
              </>,
              t("guide.finish"),
            ]}
          />
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

// ----------------------------------------------------------------------------
// Raccourcis clavier
// ----------------------------------------------------------------------------

/** Une touche de clavier dessinée. */
function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-b-2 bg-muted/60 px-1.5 font-sans text-xs font-medium text-foreground">
      {children}
    </kbd>
  );
}

/**
 * Les raccourcis d'une ligne : chaque combinaison en touches séparées
 * (« Ctrl » « Maj » « T »), les combinaisons possibles séparées par « / ».
 */
function Keys({ combos }: { combos: string[][] }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
      {combos.map((parts, index) => (
        <span key={parts.join("+")} className="flex items-center gap-1.5">
          {index > 0 && (
            <span className="text-xs text-muted-foreground" aria-hidden="true">
              /
            </span>
          )}
          <span className="flex items-center gap-0.5">
            {parts.map((part) => (
              <Key key={part}>{part}</Key>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Combinaisons qui ne diffèrent que par un chiffre qui se suit
 * (Ctrl+Alt+1, 2, 3) : regroupées en une seule, « Ctrl » « Alt » « 1–3 ».
 */
function compactCombos(combos: KeyCombo[], labels: KeyLabels): string[][] {
  const sameMods = combos.every((c) => c.ctrl === combos[0].ctrl && c.alt === combos[0].alt && c.shift === combos[0].shift);
  const digits = combos.map((c) => Number(c.key));
  const consecutive = digits.every((d, i) => /^\d$/.test(combos[i].key) && (i === 0 || d === digits[i - 1] + 1));
  if (combos.length >= 3 && sameMods && consecutive) {
    const parts = comboParts(combos[0], labels);
    parts[parts.length - 1] = `${combos[0].key}–${combos[combos.length - 1].key}`;
    return [parts];
  }
  return combos.map((combo) => comboParts(combo, labels));
}

/** Texte comparable : minuscules, sans accents. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const GROUP_ICONS: Record<"general" | "tabs" | "editor", LucideIcon> = {
  general: Keyboard,
  tabs: LayoutPanelLeft,
  editor: PenLine,
};

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["help", "common"]);
  const tt = loose(t);
  const keyLabels = useKeyLabels();
  const [query, setQuery] = useState("");

  // La recherche repart de zéro à chaque ouverture.
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const TAB_ACTIONS: AppAction[] = ["closeTab", "reopenTab", "nextTab", "previousTab"];
  const commands = SHORTCUTS.map((shortcut) => ({
    action: shortcut.action,
    // « Ctrl+: » (claviers AZERTY) fait la même chose que « Ctrl+/ » : pas répété.
    combos: shortcut.combos.filter((combo) => combo.key !== ":"),
  }));
  const reference = (group: "general" | "tabs" | "editor") =>
    REFERENCE.filter((r) => r.group === group).map((r) => ({ label: tt(`shortcuts.reference.${r.id}`), combos: r.keys }));

  const groups: Array<{ id: "general" | "tabs" | "editor"; rows: Array<{ label: string; combos: KeyCombo[] }> }> = [
    {
      id: "general",
      rows: [
        ...commands.filter((c) => !TAB_ACTIONS.includes(c.action)).map((c) => ({ label: tt(`shortcuts.actions.${c.action}`), combos: c.combos })),
        ...reference("general"),
      ],
    },
    {
      id: "tabs",
      rows: [
        ...commands.filter((c) => TAB_ACTIONS.includes(c.action)).map((c) => ({ label: tt(`shortcuts.actions.${c.action}`), combos: c.combos })),
        ...reference("tabs"),
      ],
    },
    { id: "editor", rows: reference("editor") },
  ];

  // Filtre : sur le libellé et sur les touches (« maj », « f5 »…).
  const needle = plain(query.trim());
  const shown = groups.map((group) => ({
    ...group,
    rows: group.rows
      .map((row) => ({ ...row, parts: compactCombos(row.combos, keyLabels) }))
      .filter((row) => !needle || plain(`${row.label} ${row.parts.flat().join(" ")}`).includes(needle)),
  }));
  const total = shown.reduce((sum, group) => sum + group.rows.length, 0);

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-6xl" guardInput={false}>
      <div className="flex flex-wrap items-center gap-3">
        <DialogHeader className="mr-auto">
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
        </DialogHeader>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("shortcuts.search")}
            aria-label={t("shortcuts.search")}
            className="h-9 pl-8"
            autoFocus
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common:actions.close")}
          title={t("common:actions.close")}
          className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Seule la liste défile : l’en-tête (titre, recherche, fermer) reste en
          place, et le titre de chaque colonne reste collé en haut. Hauteur
          fixe et trois colonnes toujours là : la fenêtre ne change pas de
          taille pendant la recherche. */}
      <div className="-mx-6 mt-4 h-[min(40rem,calc(100vh-10rem))] overflow-y-auto overscroll-contain border-t px-6">
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-3">
          {shown.map((group) => {
            const GroupIcon = GROUP_ICONS[group.id];
            return (
              <section key={group.id} aria-labelledby={`shortcuts-${group.id}`}>
                <h3 id={`shortcuts-${group.id}`} className="sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-2 py-2.5 text-sm font-semibold">
                  <GroupIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                  {tt(`shortcuts.groups.${group.id}`)}
                </h3>
                <dl className="divide-y divide-border/50">
                  {group.rows.map((row) => (
                    <div key={row.label} className="flex min-h-10 items-center justify-between gap-4 px-2 py-1.5 text-sm hover:bg-muted/50">
                      {/* Le libellé reste sur une ligne ; ce sont les touches qui passent à la ligne. */}
                      <dt className="shrink-0 whitespace-nowrap text-foreground/90">{row.label}</dt>
                      <dd className="min-w-0">
                        <Keys combos={row.parts} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
        </div>
        {total === 0 && <p className="py-16 text-center text-sm text-muted-foreground">{t("shortcuts.none")}</p>}
      </div>
    </Dialog>
  );
}

// ----------------------------------------------------------------------------
// À propos
// ----------------------------------------------------------------------------

/** Installation intégrée possible ; sinon, seulement la page de téléchargement. */
const canInstall = () => (isTauri() ? api.canInstallUpdate().catch(() => false) : Promise.resolve(false));

/**
 * « Vérifier les mises à jour » : manuel, plus une option automatique
 * désactivée par défaut. Le texte dit quel serveur est contacté (voir
 * `lib/updates.ts`). « Installer » passe par `UpdateDialog` ; la page de
 * téléchargement reste proposée.
 */
function UpdateSection({ version }: { version: string | null }) {
  const { t } = useTranslation("help");
  const closeHelp = useHelpStore((state) => state.close);
  const propose = useUpdateStore((state) => state.propose);
  const [installable, setInstallable] = useState(false);
  const auto = useAutoUpdateCheck();
  const [state, setState] = useState<{ step: "idle" } | { step: "checking" } | { step: "done"; result: UpdateCheck } | { step: "failed" }>({ step: "idle" });

  async function check() {
    if (!version) return;
    setState({ step: "checking" });
    try {
      const found = await checkForUpdate(version);
      setInstallable(found.status === "available" && (await canInstall()));
      setState({ step: "done", result: found });
    } catch {
      setState({ step: "failed" });
    }
  }

  const result = state.step === "done" ? state.result : null;

  return (
    <section>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("about.updates.title")}</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!version || state.step === "checking"} onClick={() => void check()}>
          {state.step === "checking" ? t("about.updates.checking") : t("about.updates.check")}
        </Button>
        {result?.status === "available" && installable && (
          <Button
            size="sm"
            onClick={() => {
              closeHelp();
              propose(result.latest, result.url);
            }}
          >
            {t("about.updates.installVersion", { version: result.latest })}
          </Button>
        )}
        {result?.status === "available" && (
          <Button
            size="sm"
            variant={installable ? "outline" : "default"}
            onClick={() => void openReleasePage(result.url).catch(() => notifyError(t("about.updates.openFailed")))}
          >
            {t("about.updates.download", { version: result.latest })}
          </Button>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-2 text-xs leading-5 text-muted-foreground empty:hidden">
        {state.step === "failed" && t("about.updates.failed")}
        {result?.status === "upToDate" && t("about.updates.upToDate", { version })}
        {result?.status === "available" && t("about.updates.available", { version: result.latest })}
        {result?.status === "none" && t("about.updates.none")}
      </p>
      <label className="mt-2 flex items-start gap-2 text-xs leading-5">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-primary"
          checked={auto}
          onChange={(event) => setAutoUpdateCheck(event.target.checked)}
        />
        <span>{t("about.updates.auto")}</span>
      </label>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{t("about.updates.privacy", { host: UPDATE_HOST })}</p>
    </section>
  );
}

function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["help", "common", "projects"]);
  const show = useHelpStore((state) => state.show);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api
      .appInfo()
      .then((info) => setVersion(info.version))
      .catch(() => setVersion(null));
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-4xl" guardInput={false}>
      {/* Fenêtre large : le texte s'étend en largeur, tout tient sans défilement. */}
      <div className="flex items-center gap-4">
        <img src={ganisLogo} alt="" aria-hidden="true" className="size-14 shrink-0 object-contain" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>GANIS</DialogTitle>
            {version && <p className="rounded-full bg-muted px-2.5 py-0.5 text-xs tabular-nums">{t("about.version", { version })}</p>}
          </div>
          <DialogDescription>{t("about.tagline")}</DialogDescription>
        </div>
      </div>

      <div className="mt-5 space-y-4 text-sm">
        <p className="leading-6">{t("about.description")}</p>
        <section>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("about.types")}</h3>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {ABOUT_TYPES.map((type) => (
              <li key={type} className="rounded-full border px-2.5 py-0.5 text-xs">
                {t(`projects:types.${type}`)}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("about.privacy")}</h3>
          <p className="mt-1 leading-6 text-muted-foreground">{t("about.offline")}</p>
        </section>
        <UpdateSection version={version} />
        <section>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("about.credits")}</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{t("about.dictionaries")}</p>
        </section>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={() => show("center")}>
          <BookOpen className="mr-1.5 size-4" />
          {t("about.openHelp")}
        </Button>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Types de projets présentés dans « À propos ». */
const ABOUT_TYPES = ["novel", "manga", "webtoon", "film", "series", "custom"] as const;

// ----------------------------------------------------------------------------
// Aide intégrée (une rubrique par module + questions fréquentes)
// ----------------------------------------------------------------------------

interface SectionContent {
  title: string;
  intro: string;
  items: string[];
}

interface FaqContent {
  title: string;
  items: Array<{ q: string; a: string }>;
}

const foldText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function HelpCenterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["help", "common"]);
  const show = useHelpStore((state) => state.show);
  const [section, setSection] = useState<CenterSection>("workspace");
  const [query, setQuery] = useState("");
  const tr = looseObjects(t);

  // À chaque ouverture : la rubrique de l'onglet affiché (voir `helpSectionOfTab`).
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSection(helpSectionOfTab(useHelpStore.getState().tab));
  }, [open]);

  const contentOf = (id: CenterSection): SectionContent | FaqContent =>
    id === "faq" ? (tr("center.faq", { returnObjects: true }) as FaqContent) : (tr(`center.sections.${id}`, { returnObjects: true }) as SectionContent);

  const q = foldText(query.trim());
  const matches = (id: CenterSection) => {
    if (!q) return true;
    const content = contentOf(id);
    const text =
      "intro" in content
        ? [content.title, content.intro, ...content.items].join(" ")
        : [content.title, ...content.items.flatMap((item) => [item.q, item.a])].join(" ");
    return foldText(text).includes(q);
  };
  const visible = CENTER_SECTIONS.filter(matches);
  const current = visible.includes(section) ? section : visible[0];
  const content = current ? contentOf(current) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => !value && onClose()}
      className="flex h-[min(46rem,calc(100vh-2rem))] max-w-5xl flex-col p-0"
      guardInput={false}
    >
      <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
        <div className="flex min-h-8 items-center gap-1.5">
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="size-5 text-muted-foreground" />
            {t("center.title")}
          </DialogTitle>
          <InfoTip>{t("center.description")}</InfoTip>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => show("guide")}>
            {t("center.openGuide")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => show("shortcuts")}>
            <Keyboard className="mr-1.5 size-3.5" />
            {t("center.openShortcuts")}
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common:actions.close")}
            title={t("common:actions.close")}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-60 shrink-0 flex-col gap-2 border-r p-3" aria-label={t("center.title")}>
          <input
            type="search"
            // Le clavier part d'ici, et non du « i » du titre.
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("center.search")}
            aria-label={t("center.search")}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {visible.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={id === current ? "page" : undefined}
                  onClick={() => setSection(id)}
                  className={cn(
                    "flex min-h-8 w-full items-center rounded-md px-2 py-1 text-left text-sm hover:bg-accent",
                    id === current && "bg-primary/10 font-medium text-primary",
                  )}
                >
                  {contentOf(id).title}
                </button>
              </li>
            ))}
            {visible.length === 0 && <li className="px-2 py-3 text-sm text-muted-foreground">{t("center.noMatch")}</li>}
          </ul>
        </nav>

        <article className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
          {content && "intro" in content && (
            <>
              <h3 className="text-xl font-semibold">{content.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{content.intro}</p>
              <ul className="mt-5 space-y-3">
                {content.items.map((item) => (
                  <li key={item} className="flex gap-3 text-sm leading-6">
                    <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {content && !("intro" in content) && (
            <>
              <h3 className="text-xl font-semibold">{content.title}</h3>
              <div className="mt-5 space-y-2">
                {content.items
                  .filter((item) => !q || foldText(`${item.q} ${item.a}`).includes(q))
                  .map((item) => (
                    <details key={item.q} className="group rounded-lg border bg-card px-4 py-3 open:shadow-sm">
                      <summary className="cursor-pointer list-none text-sm font-medium marker:hidden">
                        <span className="mr-2 inline-block text-primary transition-transform group-open:rotate-90">›</span>
                        {item.q}
                      </summary>
                      <p className="mt-2 pl-5 text-sm leading-6 text-muted-foreground">{item.a}</p>
                    </details>
                  ))}
              </div>
            </>
          )}
        </article>
      </div>
    </Dialog>
  );
}

// ----------------------------------------------------------------------------
// Nouveautés
// ----------------------------------------------------------------------------

function WhatsNewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["help", "common"]);
  const tr = looseObjects(t);

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-5xl" guardInput={false}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Megaphone className="size-5 text-muted-foreground" aria-hidden="true" />
          {t("whatsNew.title")}
        </DialogTitle>
        <DialogDescription>{t("whatsNew.description")}</DialogDescription>
      </DialogHeader>

      <div className="mt-5 space-y-5">
        {RELEASES.map((version) => {
          const id = releaseId(version);
          const items = tr(`whatsNew.releases.${id}.items`, { returnObjects: true });
          const list = Array.isArray(items) ? (items as string[]) : [];

          return (
            <section key={version}>
              <h3 className="text-sm font-semibold">
                {t("whatsNew.version", { version })}
                {" — "}
                {tr(`whatsNew.releases.${id}.title`) as string}
              </h3>
              <ul className="mt-2 space-y-1.5">
                {list.map((item) => (
                  <li key={item} className="flex gap-2 text-sm leading-6">
                    <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <DialogFooter>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogFooter>
    </Dialog>
  );
}

// ----------------------------------------------------------------------------
// Signaler un problème
// ----------------------------------------------------------------------------

/** Copie un texte : presse-papiers natif dans l'application, sinon celui du navigateur. */
async function copyText(text: string): Promise<boolean> {
  if (isTauri()) {
    try {
      await writeNativeClipboard(text);
      return true;
    } catch {
      /* essai suivant */
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function ReportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation(["help", "common"]);
  const signedIn = useAuthStore((state) => state.user !== null);
  const lastSaveError = useSaveStatusStore((state) => state.lastError);
  const [version, setVersion] = useState<string | null>(null);
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!open) return;
    api
      .appInfo()
      .then((info) => setVersion(info.version))
      .catch(() => setVersion(null));
  }, [open]);

  const report = buildReport({
    version,
    language: i18n.language,
    signedIn,
    lastSaveError,
    description,
    labels: {
      title: t("report.reportTitle"),
      description: t("report.fields.description"),
      version: t("report.fields.version"),
      system: t("report.fields.system"),
      language: t("report.fields.language"),
      session: t("report.fields.session"),
      signedIn: t("report.fields.signedIn"),
      guest: t("report.fields.guest"),
      display: t("report.fields.display"),
      lastSaveError: t("report.fields.lastSaveError"),
      recentErrors: t("report.fields.recentErrors"),
      none: t("report.fields.none"),
      unknown: t("report.fields.unknown"),
      notGiven: t("report.fields.notGiven"),
      colon: t("report.fields.colon"),
    },
  });

  // Résultat en notification, comme pour les autres actions.
  async function copy() {
    if (await copyText(report)) notifyDone(t("report.copied"), "report-copy");
    else notifyError(t("report.copyFailed"), "report-copy");
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-5xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Bug className="size-5 text-muted-foreground" aria-hidden="true" />
          {t("report.title")}
        </DialogTitle>
        <DialogDescription>{t("report.description")}</DialogDescription>
      </DialogHeader>

      {/* Deux colonnes : la description à gauche, l'aperçu à droite. */}
      <div className="mt-5 grid gap-x-6 gap-y-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="report-description" className="block text-sm font-medium">
            {t("report.whatLabel")}
          </label>
          <textarea
            id="report-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t("report.whatPlaceholder")}
            rows={8}
            className="w-full flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <p className="text-sm text-muted-foreground">{t("report.howToSend")}</p>
        </div>

        <div className="space-y-2">
          <label htmlFor="report-preview" className="block text-sm font-medium">
            {t("report.previewLabel")}
          </label>
          <textarea
            id="report-preview"
            readOnly
            value={report}
            rows={11}
            aria-describedby="report-privacy"
            className="w-full resize-none rounded-lg border border-input bg-muted/40 px-3 py-2 text-xs leading-5 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <p id="report-privacy" className="text-xs text-muted-foreground">
            {t("report.privacy")}
          </p>
        </div>
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {t("common:actions.close")}
        </Button>
        <Button onClick={() => void copy()}>
          <Copy className="mr-1.5 size-4" aria-hidden="true" />
          {t("report.copy")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Fenêtres du menu Aide (guide, raccourcis, à propos, nouveautés, signalement). */
export function HelpDialogs() {
  const open = useHelpStore((state) => state.open);
  const close = useHelpStore((state) => state.close);
  const show = useHelpStore((state) => state.show);

  const { t } = useTranslation("help");

  // Après une mise à jour : les nouveautés s'ouvrent seules, une fois.
  // Option « Vérifier au démarrage » (désactivée par défaut) : au plus une
  // fois par jour, un message signale une nouvelle version.
  useEffect(() => {
    api
      .appInfo()
      .then((info) => {
        if (shouldShowWhatsNew(info.version) && useHelpStore.getState().open === null) show("whatsNew");
        if (isTauri() && shouldAutoCheck()) {
          checkForUpdate(info.version)
            .then(async (result) => {
              if (result.status !== "available") return;
              const installable = await canInstall();
              toast({
                tone: "info",
                message: t("about.updates.available", { version: result.latest }),
                action: installable
                  ? { label: t("about.updates.installShort"), run: () => useUpdateStore.getState().propose(result.latest, result.url) }
                  : { label: t("about.updates.downloadShort"), run: () => openReleasePage(result.url) },
                duration: 15000,
              });
            })
            .catch(ignoreError); // hors connexion : rien à signaler
        }
      })
      .catch(ignoreError);
  }, [show, t]);

  return (
    <>
      <GuideDialog open={open === "guide"} onClose={close} />
      <ShortcutsDialog open={open === "shortcuts"} onClose={close} />
      <AboutDialog open={open === "about"} onClose={close} />
      <HelpCenterDialog open={open === "center"} onClose={close} />
      <WhatsNewDialog open={open === "whatsNew"} onClose={close} />
      <ReportDialog open={open === "report"} onClose={close} />
      <UpdateDialog />
    </>
  );
}
