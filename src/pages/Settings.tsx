import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Bell, Code2, Palette, PenLine, Save, SlidersHorizontal, User as UserIcon, type LucideIcon } from "lucide-react";
import { StatusBar } from "@/components/layout/StatusBar";
import { AccountSection } from "@/components/settings/AccountSection";
import { AppearanceSection } from "@/components/settings/AppearanceSection";
import { DeveloperSection } from "@/components/settings/DeveloperSection";
import { GeneralSection } from "@/components/settings/GeneralSection";
import { NotificationsSection } from "@/components/settings/NotificationsSection";
import { SavingSection } from "@/components/settings/SavingSection";
import { WritingSection } from "@/components/settings/WritingSection";
import { Button } from "@/components/ui/button";
import { PageTitleWithInfo } from "@/components/common/TitleWithInfo";
import { clampPanelWidth, usePanelWidth } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";

type SectionId = "account" | "general" | "appearance" | "writing" | "saving" | "notifications" | "developer";

/** Sections, dans l'ordre du menu (libellés dans `settings.json`). */
const SECTIONS: { id: SectionId; icon: LucideIcon }[] = [
  { id: "account", icon: UserIcon },
  { id: "general", icon: SlidersHorizontal },
  { id: "appearance", icon: Palette },
  { id: "writing", icon: PenLine },
  { id: "saving", icon: Save },
  { id: "notifications", icon: Bell },
  { id: "developer", icon: Code2 },
];

/** Entrée du menu : même style que le panneau latéral de l'espace de travail. */
const navItemClass = (selected: boolean) =>
  cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-sidebar-accent", selected && "bg-sidebar-accent font-medium");

/** Sections ouvertes sans compte (espace public) : réglages de l'appareil. */
const GUEST_SECTIONS: SectionId[] = ["general", "appearance", "writing", "saving", "notifications"];

function isSectionId(value: string | null): value is SectionId {
  return SECTIONS.some((section) => section.id === value);
}

/**
 * Page des paramètres généraux.
 *
 * Reprend la direction artistique de l'espace de travail, sans en être
 * une vue : pas de barre d'activité ni d'onglets.
 * - à gauche, un panneau identique au panneau des fonctionnalités
 *   (`bg-sidebar`, même largeur que celle choisie dans l'espace de travail) ;
 * - au centre, la même mise en page que les paramètres du projet :
 *   grand titre, description, puis cartes.
 *
 * La section affichée est pilotée par l'adresse (`?section=appearance`),
 * ce qui permet d'y accéder directement depuis un autre écran.
 */
export default function Settings() {
  const navigate = useNavigate();
  const { t } = useTranslation("settings");
  const [params, setParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const panelWidth = clampPanelWidth(usePanelWidth());

  // Sans compte : ni « Compte » ni « Développeur », qui en dépendent.
  const sections = user ? SECTIONS : SECTIONS.filter(({ id }) => GUEST_SECTIONS.includes(id));
  const requested = params.get("section");
  const section: SectionId = isSectionId(requested) && sections.some(({ id }) => id === requested) ? requested : sections[0].id;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex min-h-0 flex-1">
        {/* =========================================================
            PANNEAU DE GAUCHE (sections)
            ========================================================= */}
        <aside
          aria-label={t("nav.label")}
          style={{ width: panelWidth }}
          className="flex shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
        >
          <div className="px-4 py-3">
            <p className="text-xs text-muted-foreground">{t("nav.title")}</p>
            <p className="truncate text-sm font-semibold">{user?.username ?? t("nav.guest")}</p>
          </div>

          <ul className="px-2">
            {sections.map(({ id, icon: Icon }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={section === id ? "page" : undefined}
                  onClick={() => setParams({ section: id }, { replace: true })}
                  className={navItemClass(section === id)}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", section === id ? "text-primary" : "text-muted-foreground")} />
                  <span className="flex-1 truncate text-left">{t(`sections.${id}.label`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* =========================================================
            ZONE CENTRALE
            ========================================================= */}
        <main className="screen-scroll flex min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-5xl 2xl:max-w-7xl min-[137.5rem]:max-w-[100rem] px-6 py-8 pb-24 lg:px-10">
            <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
              {/* Même taille que les titres des cartes ; l'explication est derrière le « i ». */}
              <PageTitleWithInfo info={t(`sections.${section}.description`)}>{t(`sections.${section}.label`)}</PageTitleWithInfo>

              <Button variant="outline" onClick={() => navigate(-1)}>
                <ArrowLeft />
                {t("back")}
              </Button>
            </header>

            <section aria-live="polite" className="min-w-0">
              {section === "account" && <AccountSection />}
              {section === "general" && <GeneralSection />}
              {section === "appearance" && <AppearanceSection />}
              {section === "writing" && <WritingSection />}
              {section === "saving" && <SavingSection />}
              {section === "notifications" && <NotificationsSection />}
              {section === "developer" && <DeveloperSection />}
            </section>
          </div>
        </main>
      </div>

      <StatusBar />
    </div>
  );
}
