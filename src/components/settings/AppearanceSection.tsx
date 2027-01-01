import { NumberStepper } from "@/components/common/NumberStepper";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Blocks, Check, Info, MapPin, Monitor, Moon, Package, RotateCcw, Sun, type LucideIcon } from "lucide-react";
import { ThemeSwatch } from "@/components/packages/ThemeSwatch";
import { useInstalledThemes } from "@/components/packages/useInstalledThemes";
import { ModuleOrderCard } from "@/components/settings/ModuleOrderCard";
import { cardClass, cardHeaderActionClass, cardHeaderClass } from "@/components/settings/styles";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { setActiveColorTheme, useActiveColorThemeId } from "@/lib/colorTheme";
import { cn } from "@/lib/utils";
import {
  CORNER_STYLES,
  cornerRadius,
  setCornerStyle,
  useCornerStyle,
  PANEL_IMAGE_DEFAULT,
  PANEL_IMAGE_MAX,
  PANEL_IMAGE_MIN,
  PANEL_IMAGE_STEP,
  TEXT_SIZES,
  setPanelImageSize,
  setPanelMenuEnabled,
  setTextSize,
  usePanelImageSize,
  usePanelMenuEnabled,
  usePreviewTabsEnabled,
  setWorkspaceDisplay,
  useWorkspaceDisplay,
  type WorkspaceDisplay,
  useSheetPreviewEach,
  SHEET_DEFAULT_VIEWS,
  setSheetDefaultView,
  useSheetDefaultView,
  setSheetPreviewEach,
  setPreviewTabsEnabled,
  DEFAULT_PROFILE_FRAME,
  PROFILE_FRAME_WIDTHS,
  setProfileFrame,
  useProfileFrame,
  useTextSize,
  TEXT_SIZE_PX,
  type TextSize,
} from "@/lib/preferences";
import { setThemeMode, useResolvedTheme, useThemeMode, type ThemeMode } from "@/lib/theme";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { ColorMenu } from "@/components/common/ColorMenu";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { Switch } from "@/components/ui/switch";
import { resetSheetPreviews } from "@/stores/sheetPreviewStore";

/** Thèmes proposés (libellés dans `settings.json`). */
const THEME_OPTIONS: { id: ThemeMode; icon: LucideIcon }[] = [
  { id: "light", icon: Sun },
  { id: "dark", icon: Moon },
  { id: "system", icon: Monitor },
];

/** Taille de l'aperçu « Aa » de chaque choix. */
const TEXT_SIZE_SAMPLE: Record<TextSize, string> = {
  small: "text-sm",
  normal: "text-base",
  large: "text-xl",
};

/** Style commun des choix : une tuile qui se met en évidence quand elle est choisie. */
const tileClass = (selected: boolean) =>
  cn(
    "flex flex-col items-start gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-input hover:bg-accent/50",
  );

/** Les deux affichages des écrans proposés. */
const WORKSPACE_DISPLAYS: WorkspaceDisplay[] = ["tabs", "single"];

/**
 * Section « Apparence » : thème, arrondi, taille du texte et affichage.
 *
 * Les changements sont appliqués immédiatement et enregistrés sur
 * cet appareil. Ils n'affectent jamais les données des projets.
 */
export function AppearanceSection() {
  const display = useWorkspaceDisplay();
  const { t } = useTranslation(["settings", "common"]);
  const themeMode = useThemeMode();
  const textSize = useTextSize();
  /** Taille montrée dans l'aperçu : elle ne s'applique à l'interface qu'avec « Appliquer ». */
  const [pendingSize, setPendingSize] = useState<TextSize | null>(null);
  const shownSize = pendingSize ?? textSize;

  return (
    <div className="space-y-8">
      {/* ==================================================================
          THÈME
          ================================================================== */}

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("appearance.theme.description")}>{t("appearance.theme.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className="px-6 py-6">
          <div role="radiogroup" aria-label={t("appearance.theme.title")} className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map(({ id, icon: Icon }) => {
              const selected = themeMode === id;
              const label = t(`appearance.theme.options.${id}.label`);
              const description = t(`appearance.theme.options.${id}.description`);

              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  aria-describedby={`theme-${id}-description`}
                  onClick={() => setThemeMode(id)}
                  className={tileClass(selected)}
                >
                  <span className="flex w-full items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border bg-background">
                      <Icon className="h-4 w-4" />
                    </span>

                    {selected && <Check className="h-4 w-4 text-primary" />}
                  </span>

                  <span>
                    <span className="block text-sm font-medium">{label}</span>

                    <span id={`theme-${id}-description`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ==================================================================
          THÈME DE COULEURS (packages de type thème)
          ================================================================== */}

      <ColorThemeCard />

      {/* ==================================================================
          ARRONDI DES COINS (indépendant du thème de couleurs)
          ================================================================== */}

      <CornerStyleCard />

      {/* ==================================================================
          TAILLE DU TEXTE
          ================================================================== */}

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("appearance.textSize.description")}>{t("appearance.textSize.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className="space-y-6 px-6 py-6">
          <div role="radiogroup" aria-label={t("appearance.textSize.title")} className="grid gap-3 sm:grid-cols-3">
            {TEXT_SIZES.map((size) => {
              const selected = shownSize === size;
              const label = t(`appearance.textSize.options.${size}.label`);

              return (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  aria-describedby={`text-size-${size}-description`}
                  onClick={() => setPendingSize(size === textSize ? null : size)}
                  className={tileClass(selected)}
                >
                  <span className="flex w-full items-center justify-between">
                    <span
                      className={cn("flex h-9 min-w-9 items-center justify-center rounded-lg border bg-background px-2 font-semibold", TEXT_SIZE_SAMPLE[size])}
                    >
                      Aa
                    </span>

                    {selected && <Check className="h-4 w-4 text-primary" />}
                  </span>

                  <span>
                    <span className="block text-sm font-medium">{label}</span>

                    <span id={`text-size-${size}-description`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {t(`appearance.textSize.options.${size}.description`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("appearance.preview.title")}</p>

            {/* En pixels : l'aperçu montre la taille choisie, quelle que soit celle de l'interface. */}
            <div className="grid items-center leading-[1.75]">
              <p className="col-start-1 row-start-1" style={{ fontSize: TEXT_SIZE_PX[shownSize] * 0.875 }}>
                {t("appearance.preview.text")}
              </p>
              {/* Garde la place de la plus grande taille : les boutons dessous ne bougent pas d'un choix à l'autre. */}
              <p aria-hidden="true" className="invisible col-start-1 row-start-1" style={{ fontSize: TEXT_SIZE_PX.large * 0.875 }}>
                {t("appearance.preview.text")}
              </p>
            </div>
          </div>

          <div className="flex min-h-9 flex-wrap items-center gap-3">
            {pendingSize ? (
              <>
                <Button
                  type="button"
                  onClick={() => {
                    setTextSize(pendingSize);
                    setPendingSize(null);
                  }}
                >
                  <Check />
                  {t("appearance.preview.apply")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setPendingSize(null)}>
                  {t("common:actions.cancel")}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("appearance.preview.hint")}</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ==================================================================
          IMAGES DU PANNEAU DU MILIEU
          ================================================================== */}

      <PanelImageCard />

      {/* ==================================================================
          MENU CLIC DROIT DU PANNEAU DU MILIEU
          ================================================================== */}

      <PanelMenuCard />

      <ProfileFrameCard />

      <WorkspaceDisplayCard />
      {/* Les aperçus n’ont de sens qu’avec les onglets. */}
      {display === "tabs" && <PreviewTabsCard />}
      <SheetPreviewCard />

      <ModuleOrderCard />

      {/* ==================================================================
          NOTE
          ================================================================== */}

      <section className="rounded-xl border bg-muted/30 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-background">
            <Info className="h-4 w-4 text-muted-foreground" />
          </div>

          <div>
            <h2 className="text-base font-medium">{t("appearance.note.title")}</h2>

            <p className="mt-1 text-sm leading-6 text-muted-foreground">{t("appearance.note.text")}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Choix du thème de couleurs parmi les thèmes installés : thèmes système et
 * thèmes créés par l'utilisateur, utilisables directement.
 * L'aperçu suit le mode affiché (clair ou sombre).
 */
function ColorThemeCard() {
  const { t } = useTranslation(["settings", "common"]);
  const navigate = useNavigate();
  const resolved = useResolvedTheme();
  const activeId = useActiveColorThemeId();
  const { system, mine } = useInstalledThemes();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.colorTheme.description")}>{t("appearance.colorTheme.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="space-y-4 px-6 py-6">
        <div role="radiogroup" aria-label={t("appearance.colorTheme.title")} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...system, ...mine].map((item) => {
            const selected = activeId === item.id;

            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setActiveColorTheme(item.id, item.theme)}
                className={cn(tileClass(selected), "gap-2 p-3")}
              >
                <ThemeSwatch palette={item.theme[resolved]} className="h-14 w-full" />

                <span className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{item.name}</span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </span>
              </button>
            );
          })}
        </div>

        <Button variant="outline" size="sm" onClick={() => navigate("/packages")}>
          <Blocks />
          {t("appearance.colorTheme.manage")}
        </Button>
      </CardContent>
    </Card>
  );
}
/**
 * Arrondi des coins de l'interface : léger (par défaut de GANIS, à gauche),
 * prononcé, ou aucun. S'applique quel que soit le thème de couleurs.
 */
function CornerStyleCard() {
  const { t } = useTranslation(["settings", "common"]);
  const current = useCornerStyle();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.corners.description")}>{t("appearance.corners.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="px-6 py-6">
        <div role="radiogroup" aria-label={t("appearance.corners.title")} className="grid gap-3 sm:grid-cols-3">
          {CORNER_STYLES.map((style) => {
            const selected = current === style;
            const label = t(`appearance.corners.options.${style}.label`);
            const radius = cornerRadius(style);

            return (
              <button
                key={style}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={label}
                aria-describedby={`corners-${style}-description`}
                onClick={() => setCornerStyle(style)}
                className={tileClass(selected)}
              >
                <span className="flex w-full items-center justify-between">
                  {/* Aperçu : un coin avec l'arrondi de ce choix, quel que soit l'arrondi actif. */}
                  <span
                    aria-hidden="true"
                    className="block h-9 w-12 border-2 border-b-0 border-r-0 border-primary bg-primary/10"
                    style={{ borderTopLeftRadius: `${radius * 1.4}rem` }}
                  />

                  {selected && <Check className="h-4 w-4 text-primary" />}
                </span>

                <span>
                  <span className="block text-sm font-medium">{label}</span>

                  <span id={`corners-${style}-description`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                    {t(`appearance.corners.options.${style}.description`)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Menu clic droit des éléments du panneau du milieu (ouvrir, renommer,
 * ajouter dedans, dupliquer, supprimer) : activé par défaut.
 */
function PanelMenuCard() {
  const { t } = useTranslation(["settings", "common"]);
  const enabled = usePanelMenuEnabled();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.panelMenu.description")}>{t("appearance.panelMenu.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="panel-menu-label" className="text-sm font-medium">
              {t("appearance.panelMenu.toggle")}
            </p>
            <p className="text-sm text-muted-foreground">{enabled ? t("appearance.panelMenu.on") : t("appearance.panelMenu.off")}</p>
          </div>

          <Switch checked={enabled} labelledBy="panel-menu-label" onClick={() => setPanelMenuEnabled(!enabled)} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Couleurs proposées pour le cadre des photos (blanc par défaut). */
const FRAME_COLORS = ["#ffffff", "#f5ecd7", "#e4e4e7", "#a1a1aa", "#27272a", "#c9a227"] as const;
const FRAME_COLOR_KEYS: Record<(typeof FRAME_COLORS)[number], "white" | "cream" | "lightGrey" | "grey" | "black" | "gold"> = {
  "#ffffff": "white",
  "#f5ecd7": "cream",
  "#e4e4e7": "lightGrey",
  "#a1a1aa": "grey",
  "#27272a": "black",
  "#c9a227": "gold",
};

/**
 * Cadre des photos de profil (personnages, lieux, objets…) : blanc par
 * défaut, comme un tirage photo. On peut le retirer, changer sa couleur
 * et son épaisseur. Un aperçu montre le résultat.
 */
function ProfileFrameCard() {
  const { t } = useTranslation(["settings", "common"]);
  const frame = useProfileFrame();
  const changed = frame.enabled !== DEFAULT_PROFILE_FRAME.enabled || frame.color !== DEFAULT_PROFILE_FRAME.color || frame.width !== DEFAULT_PROFILE_FRAME.width;

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.profileFrame.description")}>{t("appearance.profileFrame.title")}</TitleWithInfo>

        {/* Retour au cadre par défaut : seulement après une modification. */}
        {changed && (
          <CardAction className={cardHeaderActionClass}>
            <Button type="button" variant="ghost" size="sm" onClick={() => setProfileFrame(DEFAULT_PROFILE_FRAME)}>
              <RotateCcw />
              {t("appearance.profileFrame.reset")}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="space-y-6 px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="profile-frame-label" className="text-sm font-medium">
              {t("appearance.profileFrame.toggle")}
            </p>
            <p className="text-sm text-muted-foreground">{frame.enabled ? t("appearance.profileFrame.on") : t("appearance.profileFrame.off")}</p>
          </div>

          <Switch checked={frame.enabled} labelledBy="profile-frame-label" onClick={() => setProfileFrame({ enabled: !frame.enabled })} />
        </div>

        <div className={cn("flex flex-wrap items-end gap-6 border-t pt-6", !frame.enabled && "opacity-50")}>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t("appearance.profileFrame.color")}</p>
            <ColorMenu
              label={t("appearance.profileFrame.color")}
              options={FRAME_COLORS.map((color) => ({
                value: color,
                swatch: color,
                label: t(`appearance.profileFrame.colors.${FRAME_COLOR_KEYS[color]}`),
              }))}
              value={frame.color}
              current={frame.color}
              onSelect={(color) => color && setProfileFrame({ color })}
              custom={{ label: t("appearance.profileFrame.customColor") }}
              disabled={!frame.enabled}
            />
          </div>

          <div className="space-y-1.5">
            <p id="profile-frame-width" className="text-sm font-medium">
              {t("appearance.profileFrame.width")}
            </p>
            <div role="radiogroup" aria-labelledby="profile-frame-width" className={SEGMENTED_GROUP}>
              {PROFILE_FRAME_WIDTHS.map((width) => (
                <button
                  key={width}
                  type="button"
                  role="radio"
                  aria-checked={frame.width === width}
                  disabled={!frame.enabled}
                  onClick={() => setProfileFrame({ width })}
                  className={cn(SEGMENTED_ITEM, "disabled:pointer-events-none disabled:opacity-50", frame.width === width && SEGMENTED_ON)}
                >
                  {t(`appearance.profileFrame.widths.${width}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Aperçu : une photo fictive dans le cadre choisi. */}
          <div className="ml-auto flex items-end gap-3" aria-hidden="true">
            <span className="profile-frame block size-16 rounded-lg" style={{ background: "linear-gradient(135deg, #6366f1, #0891b2 55%, #f59e0b)" }} />
            <span className="profile-frame block size-16 rounded-full" style={{ background: "linear-gradient(135deg, #db2777, #7c3aed)" }} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** Les deux affichages, dessinés en miniature (barre d'onglets ou titre seul). */
function WorkspaceDisplaySample({ display }: { display: WorkspaceDisplay }) {
  return (
    <span className="flex h-9 w-14 flex-col overflow-hidden rounded-md border bg-background" aria-hidden="true">
      <span className="flex h-2.5 shrink-0 items-end gap-px border-b bg-muted/60 px-0.5">
        {display === "tabs" ? (
          <>
            <span className="h-2 w-3 rounded-t-[2px] bg-background" />
            <span className="h-1.5 w-3 rounded-t-[2px] bg-muted-foreground/30" />
            <span className="h-1.5 w-3 rounded-t-[2px] bg-muted-foreground/30" />
          </>
        ) : (
          <span className="mb-0.5 h-1 w-5 rounded-full bg-muted-foreground/40" />
        )}
      </span>
      <span className="flex-1 space-y-0.5 p-1">
        <span className="block h-0.5 w-full rounded-full bg-muted-foreground/30" />
        <span className="block h-0.5 w-2/3 rounded-full bg-muted-foreground/30" />
      </span>
    </span>
  );
}

/**
 * Affichage des écrans : onglets (par défaut) ou un seul écran à la fois,
 * sans barre d'onglets.
 */
function WorkspaceDisplayCard() {
  const { t } = useTranslation(["settings", "common"]);
  const display = useWorkspaceDisplay();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.workspaceDisplay.description")}>{t("appearance.workspaceDisplay.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="px-6 py-6">
        <div role="radiogroup" aria-label={t("appearance.workspaceDisplay.title")} className="grid gap-3 sm:grid-cols-2">
          {WORKSPACE_DISPLAYS.map((option) => {
            const selected = display === option;
            const label = t(`appearance.workspaceDisplay.options.${option}.label`);

            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={label}
                aria-describedby={`workspace-display-${option}-description`}
                onClick={() => setWorkspaceDisplay(option)}
                className={tileClass(selected)}
              >
                <span className="flex w-full items-center justify-between">
                  <WorkspaceDisplaySample display={option} />
                  {selected && <Check className="h-4 w-4 text-primary" />}
                </span>

                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span id={`workspace-display-${option}-description`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                    {t(`appearance.workspaceDisplay.options.${option}.description`)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Onglets d'aperçu (comme VS Code) : un simple clic dans le panneau du
 * milieu ouvre un onglet provisoire, remplacé par le suivant ; le
 * double-clic le garde. Activé par défaut.
 */
function PreviewTabsCard() {
  const { t } = useTranslation(["settings", "common"]);
  const enabled = usePreviewTabsEnabled();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.previewTabs.description")}>{t("appearance.previewTabs.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="preview-tabs-label" className="text-sm font-medium">
              {t("appearance.previewTabs.toggle")}
            </p>
            <p className="text-sm text-muted-foreground">{enabled ? t("appearance.previewTabs.on") : t("appearance.previewTabs.off")}</p>
          </div>

          <Switch checked={enabled} labelledBy="preview-tabs-label" onClick={() => setPreviewTabsEnabled(!enabled)} />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Aperçu des fiches personnage (bouton livre / crayon de la barre
 * d'onglets) : pour toutes les fiches (par défaut) ou fiche par fiche.
 */
function SheetPreviewCard() {
  const { t } = useTranslation(["settings", "common"]);
  const each = useSheetPreviewEach();
  const view = useSheetDefaultView();

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.sheetPreview.description")}>{t("appearance.sheetPreview.title")}</TitleWithInfo>
      </CardHeader>

      <CardContent className="space-y-6 px-6 py-6">
        {/* Affichage à l'ouverture d'une fiche */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p id="sheet-default-view-label" className="text-sm font-medium">
              {t("appearance.sheetPreview.defaultView")}
            </p>
            <p className="text-sm text-muted-foreground">{t(`appearance.sheetPreview.views.${view}Hint`)}</p>
          </div>
          <div role="radiogroup" aria-labelledby="sheet-default-view-label" className={SEGMENTED_GROUP}>
            {SHEET_DEFAULT_VIEWS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={view === option}
                onClick={() => {
                  if (option === view) return;
                  setSheetDefaultView(option);
                  resetSheetPreviews();
                }}
                className={cn(SEGMENTED_ITEM, view === option && SEGMENTED_ON)}
              >
                {t(`appearance.sheetPreview.views.${option}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="sheet-preview-label" className="text-sm font-medium">
              {t("appearance.sheetPreview.toggle")}
            </p>
            <p className="text-sm text-muted-foreground">{each ? t("appearance.sheetPreview.on") : t("appearance.sheetPreview.off")}</p>
          </div>

          <Switch checked={each} labelledBy="sheet-preview-label" onClick={() => setSheetPreviewEach(!each)} />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Taille des images du panneau du milieu (listes des personnages, lieux,
 * objets, faune et flore) : un seul réglage pour toutes, borné.
 */
function PanelImageCard() {
  const { t } = useTranslation(["settings", "common"]);
  const size = usePanelImageSize();
  /** Place de la plus grande image, en rem comme `--panel-thumb`. */
  const slot = `${PANEL_IMAGE_MAX / 16}rem`;
  const rows = [
    { key: "character", label: t("appearance.panelImage.sample.character") },
    { key: "location", label: t("appearance.panelImage.sample.location"), icon: MapPin },
    { key: "item", label: t("appearance.panelImage.sample.item"), icon: Package },
  ];

  return (
    <Card className={cardClass}>
      <CardHeader className={cardHeaderClass}>
        <TitleWithInfo info={t("appearance.panelImage.description")}>{t("appearance.panelImage.title")}</TitleWithInfo>

        {/* Retour à la taille par défaut : seulement après une modification. */}
        {size !== PANEL_IMAGE_DEFAULT && (
          // Une seule rangée : l'en-tête garde sa hauteur quand le bouton apparaît.
          <CardAction className={cn(cardHeaderActionClass, "row-span-1")}>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPanelImageSize(PANEL_IMAGE_DEFAULT)}>
              <RotateCcw />
              {t("appearance.panelImage.reset")}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="grid gap-6 px-6 py-6 sm:grid-cols-[1fr_14rem]">
        <div className="space-y-4">
          <NumberStepper
            value={size}
            min={PANEL_IMAGE_MIN}
            max={PANEL_IMAGE_MAX}
            step={PANEL_IMAGE_STEP}
            format={(value) => t("appearance.panelImage.value", { size: value })}
            aria-label={t("appearance.panelImage.title")}
            decreaseLabel={t("appearance.panelImage.smaller")}
            increaseLabel={t("appearance.panelImage.larger")}
            onChange={(value) => value !== null && setPanelImageSize(value)}
            valueClassName="w-24"
          />
          <p className="text-sm text-muted-foreground">
            {t("appearance.panelImage.value", { size })}
            {" · "}
            {t("appearance.panelImage.range", { min: PANEL_IMAGE_MIN, max: PANEL_IMAGE_MAX })}
          </p>
        </div>

        {/* Aperçu : trois lignes comme dans le panneau du milieu. Chacune garde la
            place de la plus grande image : seule l'image change de taille. */}
        <div className="rounded-lg border bg-sidebar p-2" aria-hidden="true">
          <p className="mb-1 px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("appearance.preview.title")}</p>
          {rows.map(({ key, label, icon: Icon }) => (
            <div key={key} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm">
              <span className="flex shrink-0 items-center justify-center" style={{ width: slot, height: slot }}>
                {Icon ? (
                  <span className="flex size-(--panel-thumb) shrink-0 items-center justify-center rounded-md bg-primary/70 text-white">
                    <Icon className="size-[calc(var(--panel-thumb)*0.6)]" />
                  </span>
                ) : (
                  <span className="inline-flex size-(--panel-thumb) shrink-0 items-center justify-center rounded-full bg-primary text-[length:calc(var(--panel-thumb)*0.4)] font-semibold text-white">
                    AB
                  </span>
                )}
              </span>
              <span className="truncate">{label}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
