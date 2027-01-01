import { fileNameOf } from "@/lib/notify";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router-dom";
import { FileText, type LucideIcon } from "lucide-react";
import { GanisMark } from "@/components/common/GanisMark";

import { ActivityBar } from "@/components/layout/ActivityBar";
import { SEARCH_INPUT_ID } from "@/components/search/SideBarSearch";
import { ExternalDocumentsWatcher } from "@/components/documents/ExternalDocumentsWatcher";
import { UnsavedChangesDialog } from "@/components/layout/UnsavedChangesDialog";
import { useUnsavedQueue } from "@/components/layout/useUnsavedQueue";
import { SideBar } from "@/components/layout/SideBar";
import { hasSheetPreview, useSheetPreview, useSheetPreviewStore } from "@/stores/sheetPreviewStore";
import { StatusBar } from "@/components/layout/StatusBar";
import {
  HOME_TAB,
  SETTINGS_PREFIX,
  featureAvailable,
  findFeature,
  modulesFor,
  PROJECT_TYPE_MODULES,
  projectTypeModuleId,
  type ModuleId,
} from "@/components/workspace/modules";
import { WorkspaceScreenBar, WorkspaceTabs, type TabInfo } from "@/components/workspace/WorkspaceTabs";
import { WorkspaceView } from "@/components/workspace/WorkspaceView";
import { CreateChooser } from "@/components/workspace/CreateChooser";
import { useEmptyTabsReminder } from "@/components/workspace/useEmptyTabsReminder";
import { ProjectPrefetch } from "@/components/workspace/ProjectPrefetch";
import { TutorialDialog } from "@/components/workspace/TutorialDialog";
import { CommandPalette } from "@/components/search/CommandPalette";
import { GanixPackageExportDialog } from "@/components/projects/GanixPackageExportDialog";
import { GanixPackageImportDialog } from "@/components/projects/GanixPackageImportDialog";
import { GanixDataExportDialog } from "@/components/projects/GanixDataExportDialog";
import { GanixDataImportDialog } from "@/components/projects/GanixDataImportDialog";
import { PACKAGE_OPENED_HERE } from "@/components/projects/GanixPackageOpenListener";
import type { PackageFile } from "@/lib/ganixpkg";
import type { OpenedData, OpenedFile } from "@/lib/ganixpkgData";
import { WORKSPACE_MODULE, WORLD_MODULES, worldModuleOfWorkspace } from "@/lib/world";
import { useLocationStore } from "@/stores/locationStore";
import { useSheetDisplayStore } from "@/stores/sheetDisplayStore";
import { useGlossaryStore } from "@/stores/glossaryStore";
import { useCoherenceStore } from "@/stores/coherenceStore";
import { useMangaStore } from "@/stores/mangaStore";
import { useImageFrameStore } from "@/stores/imageFrameStore";
import { usePlaceLinkStore } from "@/stores/placeLinkStore";
import { useRelationStore } from "@/stores/relationStore";
import { useWorldLinkStore } from "@/stores/worldLinkStore";

import i18n from "@/i18n";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/useMediaQuery";
import {
  setRailExpanded,
  getPreviewTabsEnabled,
  getWorkspaceDisplay,
  usePreviewTabsEnabled,
  useModuleOrder,
  useRailExpanded,
  useWorkspaceDisplay,
} from "@/lib/preferences";
import {
  addTab,
  closeTabs as closeTabsInLayout,
  initialLayout,
  keepTab,
  loadOpenTabs,
  moveTab as moveTabInLayout,
  previewTab,
  saveOpenTabs,
  savePinnedTabs,
  shiftTab as shiftTabInLayout,
  tabsToClose,
  togglePin as togglePinInLayout,
  type CloseScope,
  type TabLayout,
} from "@/lib/tabLayout";
import { UnsavedTabContext, discardEntries, saveEntries, useUnsavedStore } from "@/lib/unsavedChanges";
import { api, isTauri } from "@/lib/api";
import { askGanixExport } from "@/lib/ganixExport";
import { useRegisterCommands } from "@/lib/commands";
import { showTutorialOnce, tutorialForModule, tutorialForProject, tutorialText, useTutorialStore } from "@/lib/tutorials";
import { toast } from "@/stores/toastStore";
import { useReloadStore } from "@/stores/reloadStore";
import { useCharacterStore } from "@/stores/characterStore";
import { useEnabledWorldModules, useWorldStore } from "@/stores/worldStore";
import { useTabLabelSources } from "@/pages/useTabLabelSources";
import { neighbourNodeId, structureNodeIdOfTab, structureNodeTabId } from "@/lib/structure";
import { useNoteStore } from "@/stores/noteStore";
import { noteTabId } from "@/lib/notes";
import { useStructureStore } from "@/stores/structureStore";
import { useProjectStore } from "@/stores/projectStore";
import { useWritingTracker } from "@/stores/writingStore";
import { errorText } from "@/lib/errors";
import { useHelpStore } from "@/lib/shortcuts";
import { useZoomStore } from "@/stores/zoomStore";
import { READING_FEATURES, readingFeatureFor } from "@/lib/storyReading";
import { usesMangaTools } from "@/types";

/**
 * Libellé et icône d'un onglet.
 *
 * Appelée pendant le rendu : le libellé suit donc la langue courante
 * (le composant se re-rend au changement de langue via `useTranslation`).
 */
function tabMeta(tabId: string): { label: string; icon: LucideIcon } | null {
  if (tabId === HOME_TAB) {
    return { label: i18n.t("workspace:homeTab"), icon: FileText };
  }

  const found = findFeature(tabId);

  return found ? { label: found.feature.label, icon: found.feature.icon } : null;
}

/** Ctrl+N : ce qui se crée dans chaque module (ailleurs : « Que voulez-vous créer ? »). */
const NEW_TARGETS: Partial<Record<ModuleId, string>> = {
  characters: "characters.create",
  locations: "locations.create",
  structure: "structure.plan",
  notes: "notes.create",
  items: "items.create",
  species: "species.create",
  factions: "factions.create",
  peoples: "peoples.create",
  magic: "magic.create",
};

/** En dessous : barre de gauche en icônes, panneau du milieu par-dessus. */
const NARROW_QUERY = "(max-width: 899px)";

/** En dessous (demi-écran…) : barre de gauche en icônes, pour laisser la place à la page. */
const COMPACT_QUERY = "(max-width: 1279px)";

export default function Workspace() {
  const { t } = useTranslation(["workspace", "unsaved", "menus", "projects", "titlebar"]);

  const { projectId } = useParams<{
    projectId: string;
  }>();

  /**
   * Projet actuellement ouvert.
   */
  const project = useProjectStore((state) => state.projects.find((item) => item.id === projectId));

  /**
   * Charge le projet depuis Rust si nécessaire.
   */
  const openProject = useProjectStore((state) => state.openProject);

  /**
   * Réinitialise le projet courant lorsqu'on quitte le workspace.
   */
  const closeProject = useProjectStore((state) => state.closeProject);

  // Roman : mots écrits aujourd'hui et séance (barre d'état, suivi de rédaction).
  useWritingTracker(projectId ?? "", Boolean(projectId) && project?.type === "novel");

  /**
   * Barre de gauche : icônes + noms (vrai) ou icônes seules (faux).
   * Le choix est mémorisé sur l'appareil.
   */
  const railExpanded = useRailExpanded();
  const moduleOrder = useModuleOrder();

  /**
   * Onglet actif à l'arrivée : celui qu'on avait quitté plus tôt dans la
   * session (retour du tableau de bord, des paramètres…), sinon l'accueil.
   */
  const [startTab] = useState<string | null>(() => {
    const session = loadOpenTabs(projectId ?? "", (id) => tabMeta(id) !== null);
    return session ? session.active : HOME_TAB;
  });

  /**
   * Module sélectionné dans la barre de gauche.
   *
   * Au départ, c'est le module qui contient l'onglet ouvert à l'arrivée
   * (l'accueil du projet, donc « Détails ») : la barre de gauche et la
   * zone centrale restent ainsi toujours cohérentes.
   */
  const [activeModule, setActiveModule] = useState<ModuleId>(() => findFeature(startTab ?? HOME_TAB)?.module.id ?? "details");

  /**
   * État d'ouverture du panneau du milieu.
   */
  const [panelOpen, setPanelOpen] = useState(true);

  /**
   * Fenêtre étroite (petite fenêtre, ou zoom à 200 %) : la barre de gauche
   * passe en icônes et le panneau du milieu se ferme, puis s'ouvre par-dessus
   * la zone centrale au lieu de la réduire. Le texte garde ainsi sa place.
   * Revenue à une largeur normale, la disposition habituelle revient.
   */
  const narrow = useMediaQuery(NARROW_QUERY);
  const compact = useMediaQuery(COMPACT_QUERY);
  useEffect(() => {
    setPanelOpen(!narrow);
  }, [narrow]);

  /**
   * Onglet agrandi (double-clic sur un onglet) : le contenu occupe tout
   * l'espace de travail, la barre des modules et le panneau du milieu sont
   * masqués. Mode temporaire, jamais enregistré : la disposition revient
   * telle quelle au double-clic suivant.
   */
  const [maximized, setMaximized] = useState(false);

  /**
   * Indique qu'un projet demandé n'a pas pu être chargé.
   */
  const [missing, setMissing] = useState(false);

  /**
   * Onglets ouverts dans la zone centrale : leur ordre et ceux qui
   * sont épinglés (toujours regroupés au début).
   *
   * Chaque onglet est identifié par l'identifiant d'une
   * fonctionnalité (voir `modules.ts`), ou par `home`.
   * Les onglets épinglés sont mémorisés par projet et retrouvés
   * à la prochaine ouverture.
   */
  const [layout, setLayout] = useState<TabLayout>(() => initialLayout(projectId ?? "", HOME_TAB, (id) => tabMeta(id) !== null));

  /**
   * Onglet actuellement actif.
   *
   * null = aucun onglet ouvert.
   */
  const [activeTab, setActiveTab] = useState<string | null>(() => (startTab && layout.tabs.includes(startTab) ? startTab : (layout.tabs[0] ?? null)));

  // L'aide s'ouvre sur la rubrique de l'onglet affiché (voir `helpSectionOfTab`).
  useEffect(() => {
    useHelpStore.getState().setTab(activeTab);
    return () => useHelpStore.getState().setTab(null);
  }, [activeTab]);

  // Le zoom affiché dans la barre d'état est celui de l'onglet affiché (voir `zoomStore`).
  useEffect(() => {
    useZoomStore.getState().setActiveTab(activeTab);
    return () => useZoomStore.getState().setActiveTab(null);
  }, [activeTab]);

  /**
   * Devient vrai dès que le projet a été vu dans le store.
   *
   * Si le projet disparaît ensuite du store, cela signifie
   * généralement qu'il a été supprimé : on retourne alors
   * au tableau de bord.
   */
  const seenRef = useRef(false);

  // Onglets de fiche renommés dès que l'élément l'est.
  useTabLabelSources();

  /**
   * Objets, faune et flore : modules facultatifs, dans la barre de gauche
   * seulement s'ils sont activés (Paramètres du projet). Désactivés pendant
   * qu'on les parcourt : retour aux détails du projet.
   */
  const worldModules = useEnabledWorldModules(projectId ?? "");
  /** Module facultatif du monde (objets, faune et flore…) désactivé ; `false` pour les autres modules. */
  const worldModuleDisabled = (id: string) => {
    const module = worldModuleOfWorkspace(id);
    return module !== null && !worldModules[module];
  };
  /** Module facultatif du monde activé ; `false` pour les autres modules. */
  const worldModuleEnabled = (id: string) => {
    const module = worldModuleOfWorkspace(id);
    return module !== null && worldModules[module];
  };
  useEffect(() => {
    if (!worldModules.loaded) return;
    setActiveModule((current) => (worldModuleDisabled(current) ? "details" : current));
    // Les drapeaux des modules suffisent : `worldModuleDisabled` les lit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldModules.loaded, worldModules.item, worldModules.species, worldModules.faction, worldModules.people, worldModules.magic]);

  /** Onglets avec des modifications non enregistrées (point ● sur l'onglet). */
  const unsavedEntries = useUnsavedStore((state) => state.entries);

  // Un aperçu modifié devient définitif : il ne sera pas remplacé. De même
  // si les aperçus sont désactivés dans les paramètres.
  const previewTabsEnabled = usePreviewTabsEnabled();
  useEffect(() => {
    const preview = layout.preview;
    if (preview && (!previewTabsEnabled || preview in unsavedEntries)) {
      setLayout((current) => keepTab(current, preview));
    }
  }, [layout.preview, unsavedEntries, previewTabsEnabled]);

  /** Palette de commandes (Ctrl+K) et « Que voulez-vous créer ? ». */
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** Palette limitée aux noms des éléments (Ctrl+P). */
  const [paletteNames, setPaletteNames] = useState(false);
  /** Paquet de modèles `.ganixpkg` : fenêtre d'export, paquet à appliquer. */
  const [packageExportOpen, setPackageExportOpen] = useState(false);
  const [packageToApply, setPackageToApply] = useState<PackageFile | null>(null);
  const [sheetsExportOpen, setSheetsExportOpen] = useState(false);
  const [dataToImport, setDataToImport] = useState<OpenedData | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);

  /** Écrans à recréer (restauration d'une version). */
  const reloadCounts = useReloadStore((state) => state.counts);

  /**
   * Question « Enregistrer ? » avant de fermer des onglets modifiés,
   * posée pour chaque onglet, l'un après l'autre.
   */
  const closeQueue = useUnsavedQueue();

  /**
   * Dernière disposition et dernier onglet actif : une fermeture qui suit un
   * enregistrement (asynchrone) doit partir de l'état à jour.
   */
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  /** Onglets fermés, du plus ancien au plus récent : Ctrl+Maj+T rouvre le dernier. */
  const [closedTabs, setClosedTabs] = useState<string[]>([]);
  useEffect(() => setClosedTabs([]), [projectId]);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  /**
   * Écran unique (Paramètres › Apparence › Affichage des écrans) : l'écran
   * qu'on affiche remplace les autres. Ceux qui ont des modifications non
   * enregistrées passent par la question « Enregistrer ? » ; « Annuler » les
   * garde. Rien n'est fermé tant que la question est affichée. Les onglets
   * épinglés sont désépinglés : on ne pourrait plus les afficher.
   */
  const singleScreen = useWorkspaceDisplay() === "single";
  useEffect(() => {
    if (!singleScreen || !activeTab || closeQueue.question) return;
    // Pas d'épinglage en écran unique : un onglet épinglé resterait ouvert sans qu'on puisse le voir.
    const current = layoutRef.current;
    if (current.pinned.some((id) => id !== activeTab)) {
      const unpinned = { ...current, pinned: current.pinned.filter((id) => id === activeTab) };
      layoutRef.current = unpinned;
      setLayout(unpinned);
    }
    if (layoutRef.current.tabs.length > 1) closeTabs(activeTab, "others");
    // Seulement quand l'écran affiché ou le réglage change : après « Annuler », pas de nouvelle question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singleScreen, activeTab]);

  if (project) {
    seenRef.current = true;
  }

  /**
   * Charge le projet depuis Rust s'il n'est pas encore
   * présent dans le store.
   *
   * Rust vérifie que le projet appartient bien au compte connecté.
   */
  useEffect(() => {
    if (!projectId || project || seenRef.current) {
      return;
    }

    let cancelled = false;

    openProject(projectId).catch(() => {
      if (!cancelled) {
        setMissing(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [projectId, project, openProject]);

  /**
   * Mémorise les onglets épinglés de ce projet.
   */
  useEffect(() => {
    if (projectId) {
      savePinnedTabs(projectId, layout.pinned);
    }
  }, [projectId, layout.pinned]);

  /**
   * Mémorise les onglets ouverts et l'onglet actif jusqu'à la déconnexion :
   * en revenant dans le projet, on les retrouve tels quels.
   */
  useEffect(() => {
    if (projectId) {
      saveOpenTabs(projectId, { tabs: layout.tabs, active: activeTab });
    }
  }, [projectId, layout.tabs, activeTab]);

  /**
   * Le projet courant est réinitialisé lorsqu'on quitte
   * l'espace de travail.
   */
  useEffect(() => {
    return () => {
      closeProject();
    };
  }, [closeProject]);

  /**
   * Commandes des menus et des raccourcis clavier (voir `commands.ts`).
   * Les fonctions appelées sont définies plus bas : elles ne servent
   * qu'au moment où la commande est exécutée.
   */
  /** Fiche du découpage affichée (chapitre, scène…). */
  const activeNodeId = activeTab ? structureNodeIdOfTab(activeTab) : null;
  const activeDirty = activeTab !== null && activeTab in unsavedEntries;
  /** Onglet actif sur une fiche (personnage, lieu, monde) : bouton livre / crayon, aperçu dans la fiche. */
  const previewSheetId = hasSheetPreview(activeTab) ? activeTab : null;
  const previewActive = useSheetPreview(previewSheetId);
  const togglePreview = useSheetPreviewStore((state) => state.toggle);
  /** Lecture complète en cours : son onglet est affiché seul (bouton ▶ enfoncé). */
  const reading = maximized && activeTab !== null && READING_FEATURES.has(activeTab);
  const createTarget = NEW_TARGETS[activeModule] ?? null;
  const tutorial = tutorialForModule(activeModule) ?? tutorialForProject(project?.type);

  useRegisterCommands({
    openTutorial: {
      disabled: !project,
      label: tutorialText("menu", {
        name: tutorialText(`${tutorial}.name`, { type: project ? t(`projects:types.${project.type}`) : "" }),
      }),
      run: () => useTutorialStore.getState().show(tutorial),
    },
    new: {
      label: createTarget ? t(`menus:file.newIn.${createTarget}` as never) : t("menus:file.newChoose"),
      run: () => (createTarget ? openFeature(createTarget) : setChooserOpen(true)),
    },
    palette: {
      run: () => {
        setPaletteNames(false);
        setPaletteOpen(true);
      },
    },
    quickOpen: {
      run: () => {
        setPaletteNames(true);
        setPaletteOpen(true);
      },
    },
    quickNote: { disabled: !project, run: () => void createQuickNote() },
    // Comme le double-clic sur un onglet : même disposition, même retour (Échap).
    focusMode: {
      disabled: activeTab === null,
      active: maximized && activeTab !== null,
      label: maximized && activeTab !== null ? t("menus:view.leaveFocusMode") : t("menus:view.focusMode"),
      run: () => setMaximized((current) => !current),
    },
    // Loupe de la barre de titre et Ctrl+F : la recherche s'ouvre dans le
    // panneau du milieu (elle n'est plus dans la barre de gauche). Déjà
    // ouverte : le curseur revient dans le champ, texte sélectionné.
    search: {
      active: panelOpen && !(maximized && activeTab !== null) && activeModule === "search",
      label: t("titlebar:search"),
      run: () => {
        setMaximized(false);
        setActiveModule("search");
        setPanelOpen(true);
        requestAnimationFrame(() => {
          const input = document.getElementById(SEARCH_INPUT_ID) as HTMLInputElement | null;
          input?.focus();
          input?.select();
        });
      },
    },
    openHistory: { run: () => openFeature("history") },
    save: {
      disabled: !activeDirty,
      run: () => {
        const tab = activeTabRef.current;
        if (tab) void saveEntries([tab]);
      },
    },
    saveAll: {
      disabled: Object.keys(unsavedEntries).length === 0,
      run: () => void saveEntries(Object.keys(useUnsavedStore.getState().entries)),
    },
    closeTab: {
      disabled: activeTab === null,
      run: () => {
        const tab = activeTabRef.current;
        if (tab) closeTab(tab);
      },
    },
    reopenTab: {
      disabled: !closedTabs.some((id) => !layout.tabs.includes(id)),
      run: () => {
        const open = layoutRef.current.tabs;
        const index = closedTabs.map((id) => !open.includes(id)).lastIndexOf(true);
        if (index < 0) return;
        const id = closedTabs[index];
        setClosedTabs(closedTabs.slice(0, index));
        openFeature(id);
      },
    },
    nextTab: { disabled: layout.tabs.length < 2, run: () => cycleTab(1) },
    previousTab: { disabled: layout.tabs.length < 2, run: () => cycleTab(-1) },
    goToTab: {
      disabled: layout.tabs.length < 2,
      run: (rank = 1) => {
        const tabs = layoutRef.current.tabs;
        const tab = rank === 9 ? tabs[tabs.length - 1] : tabs[rank - 1];
        if (tab) activate(tab);
      },
    },
    nextNode: { disabled: activeNodeId === null, run: () => openNeighbourNode(1) },
    previousNode: { disabled: activeNodeId === null, run: () => openNeighbourNode(-1) },
    replace: { disabled: project?.type !== "novel", run: () => openFeature("manuscript.replace") },
    togglePanel: {
      label: panelOpen ? t("menus:view.hidePanel") : t("menus:view.showPanel"),
      run: () => {
        setMaximized(false);
        setPanelOpen((open) => !open);
      },
    },
    toggleRail: {
      label: railExpanded ? t("menus:view.railIcons") : t("menus:view.railNames"),
      run: () => {
        setMaximized(false);
        setRailExpanded(!railExpanded);
      },
    },
    openHome: { run: () => openFeature(HOME_TAB) },
    openSynopsis: { run: () => openFeature("synopsis.edit") },
    openProjectSettings: { run: () => openFeature(`${SETTINGS_PREFIX}info`) },
    openTrash: { run: () => openFeature("trash") },
    exportProject: { disabled: !project, run: () => void exportCurrentProject() },
    exportPackage: { disabled: !project, run: () => setPackageExportOpen(true) },
    exportSheets: { disabled: !project, run: () => setSheetsExportOpen(true) },
    importPackage: { disabled: !project, run: () => void openPackageFile() },
    // Bouton ▶ (barre de titre) et F5 : « lance » le projet. L'histoire est
    // compilée dans l'ordre du découpage (manuscrit pour un roman, scénario
    // pour un manga, lecture complète sinon) et s'affiche seule, en plein
    // espace. Un second appui rend la disposition d'édition.
    readStory: {
      disabled: !project,
      active: reading,
      label: reading ? t("titlebar:reading.stop") : t("titlebar:reading.play"),
      run: () => {
        if (reading) {
          setMaximized(false);
          return;
        }
        if (!project) return;
        openFeature(readingFeatureFor(project.type));
        setMaximized(true);
      },
    },
  });

  /**
   * Outils du romancier : réservés aux projets de roman. Si le type du
   * projet change (paramètres), leurs onglets se ferment et le module
   * disparaît de la barre de gauche.
   */
  /**
   * Paquet `.ganixpkg` ouvert par double-clic : montré ici, pour le projet
   * ouvert (au chargement du projet, ou tout de suite s'il est déjà ouvert).
   */
  const hasProject = Boolean(project);
  /** Montre un paquet ouvert : modèles à appliquer, ou fiches à ajouter. */
  const showPackage = useCallback((opened: OpenedFile | null) => {
    if (opened?.kind === "templates") setPackageToApply(opened.package);
    else if (opened) setDataToImport(opened);
  }, []);
  useEffect(() => {
    if (!hasProject || !isTauri()) return;
    const take = () => {
      api
        .takeOpenedPackage()
        .then(showPackage)
        .catch((e) => toast({ message: errorText(e, "projects:ganixpkg.import.failed"), tone: "error" }));
    };
    take();
    window.addEventListener(PACKAGE_OPENED_HERE, take);
    return () => window.removeEventListener(PACKAGE_OPENED_HERE, take);
  }, [hasProject, showPackage]);

  const projectType = project?.type;
  useEffect(() => {
    if (!projectType) return;
    // Outils du manga / de la BD : même règle.
    const reserved = (id: string) => !featureAvailable(id, projectType);
    for (const tabId of layoutRef.current.tabs.filter(reserved)) forceCloseTab(tabId);
    setActiveModule((current) => (PROJECT_TYPE_MODULES.has(current) && current !== projectTypeModuleId(projectType) ? "details" : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectType]);

  /**
   * Tutoriels : le mode de démarrage du type de projet s'ouvre seul la
   * première fois, puis ceux d'Objets et de Faune et flore à la première
   * visite de ces modules facultatifs, une fois activés.
   */
  useEffect(() => {
    if (projectType) showTutorialOnce(tutorialForProject(projectType));
  }, [projectType]);

  useEffect(() => {
    if (!projectType) return;
    const module = worldModuleOfWorkspace(activeModule);
    if (module && worldModules[module]) showTutorialOnce(WORKSPACE_MODULE[module]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectType, activeModule, worldModules.item, worldModules.species, worldModules.faction, worldModules.people, worldModules.magic]);

  /**
   * Plein écran (double-clic sur un onglet, lecture ▶) : Échap rend la
   * disposition habituelle, comme partout ailleurs. Sauf pendant une saisie
   * (Échap y a son propre rôle) ou quand une fenêtre, un menu ou une liste
   * ouverte l'utilise déjà.
   */
  useEffect(() => {
    if (!maximized || activeTab === null) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']")) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu']")) return;
      setMaximized(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maximized, activeTab]);

  /** Aucun onglet ouvert depuis 45 s : rappel « Ne plus revoir ». */
  useEmptyTabsReminder(Boolean(project) && layout.tabs.length === 0);

  /**
   * Si le projet est inexistant ou a été supprimé,
   * retour au tableau de bord.
   */
  if (!projectId || missing || (!project && seenRef.current)) {
    return <Navigate to="/dashboard" replace />;
  }

  /**
   * Affichage pendant le chargement du projet.
   */
  if (!project) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-background">
        <p className="loading-delayed text-sm text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }

  /**
   * Sélection d'un module dans la barre de gauche.
   */
  function selectModule(id: ModuleId) {
    // Choisir un module rétablit la disposition (barre et panneau visibles).
    setMaximized(false);

    /**
     * Si on clique une seconde fois sur le même module
     * alors que le panneau est ouvert, on le ferme.
     */
    if (id === activeModule && panelOpen) {
      setPanelOpen(false);
      return;
    }

    setActiveModule(id);
    setPanelOpen(true);
  }

  /**
   * Active un onglet et synchronise la barre de gauche : le module qui le
   * contient est sélectionné et son panneau affiche l'élément correspondant.
   *
   * Tous les changements d'onglet actif passent par ici (clic sur un onglet,
   * ouverture d'une fonctionnalité, fermeture de l'onglet actif), pour que
   * la gauche et la zone centrale ne se désynchronisent jamais.
   *
   * Le panneau du milieu n'est pas rouvert s'il a été fermé : le module
   * reste alors repéré dans la barre (voir `linked`).
   */
  function activate(tabId: string | null) {
    // Mis à jour tout de suite : une fermeture enchaînée (questions
    // successives) doit voir le nouvel onglet actif sans attendre le rendu.
    activeTabRef.current = tabId;
    setActiveTab(tabId);

    const owner = tabId ? findFeature(tabId)?.module.id : undefined;

    if (owner) {
      setActiveModule(owner);
    }
  }

  /**
   * Ouvre une fonctionnalité dans un onglet de la zone centrale
   * (ou revient sur son onglet s'il est déjà ouvert).
   */
  function openFeature(featureId: string) {
    setLayout((current) => addTab(current, featureId));

    activate(featureId);
  }

  /**
   * Simple clic dans le panneau du milieu (comme VS Code) : ouvre l'élément
   * en aperçu. L'aperçu précédent est remplacé, sauf s'il a des
   * modifications non enregistrées ; un onglet déjà ouvert est simplement
   * affiché. Le double-clic (`openFeature`) le rend définitif.
   */
  function previewFeature(featureId: string) {
    // Aperçus désactivés (Paramètres › Apparence), ou écran unique : onglet définitif.
    if (!getPreviewTabsEnabled() || getWorkspaceDisplay() === "single") {
      openFeature(featureId);
      return;
    }

    const isUnsaved = (id: string) => id in useUnsavedStore.getState().entries;
    setLayout((current) => previewTab(current, featureId, (id) => !isUnsaved(id)));

    activate(featureId);
  }

  /** Rend l'aperçu définitif (double-clic sur l'onglet, modification…). */
  function keepPreview(tabId: string) {
    setLayout((current) => keepTab(current, tabId));
  }

  /**
   * Ferme un ou plusieurs onglets, relativement à l'onglet `tabId`
   * (voir `CloseScope` : cet onglet, les autres, ceux à gauche, à droite,
   * ou tous).
   *
   * On ne ferme PAS le projet : seuls les onglets sont fermés.
   * Les onglets épinglés restent toujours ouverts : il faut d'abord
   * les désépingler.
   *
   * Si l'onglet actif est fermé :
   * - l'onglet `tabId` devient actif s'il est resté ouvert
   *   (« fermer les autres », « à gauche », « à droite ») ;
   * - sinon on passe au voisin le plus proche encore ouvert
   *   (d'abord à droite, puis à gauche) ;
   * - s'il n'en reste aucun, la zone centrale est vide.
   */
  function closeTabs(tabId: string, scope: CloseScope) {
    const closing = tabsToClose(layoutRef.current, tabId, scope);
    const isUnsaved = (id: string) => id in useUnsavedStore.getState().entries;

    const unsaved = closing.filter(isUnsaved);
    const clean = closing.filter((id) => !isUnsaved(id));

    // Les onglets sans modification se ferment tout de suite.
    closeTabIds(clean, tabId);

    if (unsaved.length === 0) {
      return;
    }

    // Les onglets modifiés : un par un. Chaque onglet est affiché, la
    // question est posée pour lui seul, puis il est fermé (s'il est
    // enregistré ou abandonné) avant de passer au suivant. « Annuler »
    // laisse ouverts celui-ci et les suivants.
    closeQueue.start(unsaved, {
      onShow: (id) => activate(id),
      onResolved: (id) => closeTabIds([id], tabId),
    });
  }

  /**
   * Ferme réellement ces onglets (aucune question).
   *
   * Si l'onglet actif en fait partie, `anchor` devient actif s'il est
   * resté ouvert, sinon le voisin le plus proche.
   */
  function closeTabIds(closing: string[], anchor: string) {
    const layout = layoutRef.current;
    const activeTab = activeTabRef.current;
    const next = closeTabsInLayout(layout, closing);

    if (next === layout) {
      return;
    }

    layoutRef.current = next;
    setLayout(next);
    // Mémorisés pour Ctrl+Maj+T (les 20 derniers).
    const closed = closing.filter((id) => layout.tabs.includes(id) && !next.tabs.includes(id));
    if (closed.length) setClosedTabs((list) => [...list.filter((id) => !closed.includes(id)), ...closed].slice(-20));

    if (!activeTab || !closing.includes(activeTab)) {
      return;
    }

    if (next.tabs.includes(anchor)) {
      activate(anchor);
      return;
    }

    const index = layout.tabs.indexOf(activeTab);
    const isOpen = (id: string) => next.tabs.includes(id);

    const after = layout.tabs.slice(index + 1).find(isOpen);
    const before = layout.tabs.slice(0, index).reverse().find(isOpen);

    activate(after ?? before ?? null);
  }

  /**
   * Ferme un onglet sans poser de question : ses modifications éventuelles
   * sont abandonnées (ex. le personnage de la fiche vient d'être supprimé).
   */
  function forceCloseTab(tabId: string) {
    discardEntries([tabId]);
    closeTabIds([tabId], tabId);
    // Élément supprimé : rien à rouvrir.
    setClosedTabs((list) => list.filter((id) => id !== tabId));
  }

  /**
   * Ferme un seul onglet (croix de l'onglet).
   */
  function closeTab(tabId: string) {
    closeTabs(tabId, "this");
  }

  /** Onglet suivant (`1`) ou précédent (`-1`), en boucle. */
  function cycleTab(delta: 1 | -1) {
    const tabs = layoutRef.current.tabs;
    if (tabs.length === 0) return;
    const index = activeTabRef.current ? tabs.indexOf(activeTabRef.current) : -1;
    activate(tabs[(index + delta + tabs.length) % tabs.length]);
  }

  /** Fiche du chapitre ou de la scène voisine, en aperçu : les onglets ne s'accumulent pas. */
  function openNeighbourNode(delta: 1 | -1) {
    const nodeId = activeTabRef.current ? structureNodeIdOfTab(activeTabRef.current) : null;
    const { projectId: loaded, structure } = useStructureStore.getState();
    if (!nodeId || !structure || loaded !== projectId) return;
    const neighbour = neighbourNodeId(structure.nodes, nodeId, delta);
    if (neighbour) previewFeature(structureNodeTabId(neighbour));
  }

  /** Note vide, hors dossier, ouverte tout de suite. */
  async function createQuickNote() {
    if (!project) return;
    try {
      const note = await useNoteStore.getState().createNote(project.id, null, "");
      openFeature(noteTabId(note.id));
    } catch (e) {
      toast({ message: errorText(e), tone: "error" });
    }
  }

  /** Exporte le projet ouvert en `.ganix` (menu Fichier ou Projet). */
  /** Fait choisir un `.ganixpkg` ; son aperçu s'affiche avant d'appliquer quoi que ce soit. */
  async function openPackageFile() {
    try {
      showPackage(await api.openPackage(t("projects:ganixpkg.import.dialogTitle")));
    } catch (e) {
      toast({ message: errorText(e, "projects:ganixpkg.import.failed"), tone: "error" });
    }
  }

  /** Après un paquet appliqué : réglages relus, onglets ouverts recréés. */
  async function refreshAfterPackage() {
    if (!project) return;
    const id = project.id;
    await Promise.allSettled([
      useStructureStore.getState().fetchStructure(id),
      useCharacterStore.getState().fetchCharacters(id),
      useLocationStore.getState().fetchLocations(id),
      ...WORLD_MODULES.map((module) => useWorldStore.getState().fetchEntries(id, module)),
      useSheetDisplayStore.getState().fetch(id),
      useGlossaryStore.getState().fetchTerms(id),
      useCoherenceStore.getState().load(id),
      ...(usesMangaTools(project.type) ? [useMangaStore.getState().fetchSettings(id)] : []),
    ]);
    const bump = useReloadStore.getState().bump;
    for (const tab of layoutRef.current.tabs) bump(tab);
  }

  /** Après un import de fiches : listes, liens et cadrages relus (les onglets ouverts ne changent pas). */
  async function refreshAfterImport() {
    if (!project) return;
    const id = project.id;
    await Promise.allSettled([
      useCharacterStore.getState().fetchCharacters(id),
      useLocationStore.getState().fetchLocations(id),
      ...WORLD_MODULES.map((module) => useWorldStore.getState().fetchEntries(id, module)),
      useRelationStore.getState().fetchRelations(id),
      usePlaceLinkStore.getState().fetchLinks(id),
      useWorldLinkStore.getState().fetchLinks(id),
      useImageFrameStore.getState().fetchFrames(id, true),
    ]);
  }

  async function exportCurrentProject() {
    if (!project) return;
    const choice = await askGanixExport(project);
    if (!choice) return;
    try {
      const path = await api.exportProject(project.id, t("projects:ganix.export.dialogTitle"), choice.password);
      if (path) {
        toast({
          message: `${t("projects:ganix.export.done", { file: fileNameOf(path) })} ${t(choice.password ? "projects:ganix.export.protected" : "projects:ganix.export.notEncrypted")}`,
          tone: "success",
          duration: 10000,
          reveal: path,
        });
      }
    } catch (e) {
      toast({ message: errorText(e, "projects:ganix.export.failed"), tone: "error" });
    }
  }

  /**
   * Épingle ou désépingle un onglet.
   */
  function togglePin(tabId: string) {
    setLayout((current) => togglePinInLayout(current, tabId));
  }

  /**
   * Glisser-déposer : `activeId` est déposé sur `overId`.
   */
  function moveTab(activeId: string, overId: string) {
    setLayout((current) => moveTabInLayout(current, activeId, overId));
  }

  /**
   * Déplacement au clavier (Alt + flèches).
   */
  function shiftTab(tabId: string, delta: -1 | 1) {
    setLayout((current) => shiftTabInLayout(current, tabId, delta));
  }

  /**
   * Onglets tels qu'affichés dans la barre (ceux dont l'identifiant
   * n'est plus connu sont ignorés).
   */
  const tabInfos: TabInfo[] = layout.tabs.flatMap((id) => {
    const meta = tabMeta(id);

    return meta
      ? [
          {
            id,
            label: meta.label,
            icon: meta.icon,
            pinned: layout.pinned.includes(id),
            preview: layout.preview === id,
            dirty: id in unsavedEntries,
          },
        ]
      : [];
  });

  /**
   * Module qui contient l'onglet actif (repéré dans la barre de gauche).
   */
  const linkedModule = activeTab ? (findFeature(activeTab)?.module.id ?? null) : null;

  /**
   * Ordre de rendu du contenu : indépendant de l'ordre des onglets,
   * pour que déplacer un onglet ne déplace jamais son contenu dans la page.
   */
  const contentIds = [...layout.tabs].sort();

  /** Agrandi seulement s'il reste un onglet à montrer. */
  const isMaximized = maximized && activeTab !== null;

  /**
   * Double-clic sur un onglet : l'agrandit (en le choisissant), ou rétablit
   * la disposition si c'est déjà l'onglet agrandi. Le contenu n'est pas
   * recréé : il garde son état (saisie, défilement…).
   */
  function toggleMaximize(tabId: string) {
    // Double-clic sur un aperçu : il devient définitif (comme VS Code).
    if (layout.preview === tabId) {
      keepPreview(tabId);
      activate(tabId);
      return;
    }
    if (isMaximized && activeTab === tabId) {
      setMaximized(false);
      return;
    }
    activate(tabId);
    setMaximized(true);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="relative flex min-h-0 flex-1">
        {/* =========================================================
            BARRE DE GAUCHE (modules)
            ========================================================= */}
        {!isMaximized && (
          <ActivityBar
            modules={modulesFor(project.type, worldModules, moduleOrder).filter((module) => module.id !== "search")}
            active={activeModule}
            linked={linkedModule}
            panelOpen={panelOpen}
            expanded={railExpanded && !compact}
            onToggleExpanded={compact ? undefined : () => setRailExpanded(!railExpanded)}
            onSelect={selectModule}
          />
        )}

        {/* =========================================================
            PANNEAU DU MILIEU (fonctionnalités du module)

            Redimensionnable par son bord droit. Tiré vers la gauche
            au-delà de sa largeur minimale, il se ferme ; un clic sur
            un module de la barre de gauche le rouvre à sa largeur
            précédente.
            ========================================================= */}
        {panelOpen && !isMaximized && (
          <div
            className={narrow ? "absolute inset-y-0 left-12 z-40 flex shadow-xl" : "contents"}
            onKeyDown={narrow ? (event) => event.key === "Escape" && setPanelOpen(false) : undefined}
          >
            <SideBar
              module={activeModule}
              projectId={project.id}
              projectName={project.name}
              activeTab={activeTab}
              onOpenFeature={(id) => {
                openFeature(id);
                if (narrow) setPanelOpen(false);
              }}
              onPreviewFeature={(id) => {
                previewFeature(id);
                if (narrow) setPanelOpen(false);
              }}
              onClose={() => setPanelOpen(false)}
            />
          </div>
        )}

        {/* =========================================================
            ZONE CENTRALE
            ========================================================= */}
        {/* Zone centrale : onglets et leur contenu. Les panneaux latéraux (relation…)
            s'ouvrent dans le contenu de leur onglet (`role="tabpanel"`, en position
            relative) : ils se cachent avec lui quand on change d'onglet. */}
        {/* Pas de <main> ici : chaque écran ouvert porte le sien (un seul repère principal). */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          {/* =======================================================
              ONGLETS (épinglables et déplaçables)

              Clic droit (ou appui à deux doigts sur le pavé tactile)
              sur un onglet : menu pour l'épingler ou fermer cet
              onglet, les autres, ceux à gauche, à droite, ou tous.
              ======================================================= */}
          {singleScreen ? (
            <WorkspaceScreenBar
              tab={tabInfos.find((tab) => tab.id === activeTab) ?? null}
              maximized={isMaximized}
              onToggleMaximize={toggleMaximize}
              onRestore={() => setMaximized(false)}
              onPreview={previewSheetId ? () => togglePreview(previewSheetId) : undefined}
              previewActive={previewActive}
            />
          ) : (
            <WorkspaceTabs
              tabs={tabInfos}
              activeTab={activeTab}
              onSelect={activate}
              onClose={closeTab}
              onCloseTabs={closeTabs}
              onTogglePin={togglePin}
              onMove={moveTab}
              onShift={shiftTab}
              maximized={isMaximized}
              onToggleMaximize={toggleMaximize}
              onRestore={() => setMaximized(false)}
              onPreview={previewSheetId ? () => togglePreview(previewSheetId) : undefined}
              previewActive={previewActive}
            />
          )}

          {/* =======================================================
              CONTENU DES ONGLETS

              Tous les onglets ouverts restent montés (seul l'actif
              est visible) : un formulaire en cours de saisie n'est
              pas perdu quand on change d'onglet.
              ======================================================= */}
          {layout.tabs.length > 0 ? (
            contentIds.map((tabId) => (
              <div
                key={tabId}
                role="tabpanel"
                data-workspace-tab=""
                aria-label={tabMeta(tabId)?.label ?? tabId}
                className={cn("relative flex min-h-0 flex-1 flex-col", activeTab !== tabId && "hidden")}
              >
                {/* L'onglet est connu des écrans qui signalent leurs
                    modifications non enregistrées. */}
                <UnsavedTabContext.Provider value={{ id: tabId, label: tabMeta(tabId)?.label ?? tabId }}>
                  <WorkspaceView
                    // Recréé après une restauration de version (voir `reloadStore`).
                    key={reloadCounts[tabId] ?? 0}
                    tabId={tabId}
                    project={project}
                    onOpenFeature={openFeature}
                    onCloseTab={forceCloseTab}
                  />
                </UnsavedTabContext.Provider>
              </div>
            ))
          ) : (
            /* -----------------------------------------------------
               AUCUN ONGLET OUVERT
               ----------------------------------------------------- */
            <main className="flex flex-1 items-center justify-center p-6">
              {/* Cadre vide : le logo de GANIS au trait (sans le « G ») et un
                  titre, sans bouton. La consigne arrive en rappel au bout de
                  45 s (`useEmptyTabsReminder`). */}
              <div className="flex select-none flex-col items-center gap-4 text-center">
                {/* Couleur des icônes de la barre de gauche, un tout petit peu plus
                    foncée ; elle suit le thème. */}
                <GanisMark letter={false} className="size-32 text-[color-mix(in_oklab,var(--muted-foreground)_88%,black)] sm:size-40" />
                <p className="text-base font-medium">{t("empty.title")}</p>
              </div>
            </main>
          )}
        </div>
      </div>

      {/* =========================================================
          « ENREGISTRER LES MODIFICATIONS ? » (fermeture d'onglets)
          ========================================================= */}
      <UnsavedChangesDialog
        reason="closeTabs"
        question={closeQueue.question}
        busy={closeQueue.busy}
        failed={closeQueue.failed}
        onSave={closeQueue.save}
        onDiscard={closeQueue.discard}
        onCancel={closeQueue.cancel}
      />

      {/* Palette de commandes (Ctrl+K) et choix de création (Ctrl+N) */}
      <CommandPalette
        modules={modulesFor(project.type, worldModules, moduleOrder)}
        open={paletteOpen}
        namesOnly={paletteNames}
        onClose={() => setPaletteOpen(false)}
        projectId={project.id}
        onOpenFeature={openFeature}
      />
      <CreateChooser world={worldModules} open={chooserOpen} onClose={() => setChooserOpen(false)} onOpenFeature={openFeature} />

      {/* Paquets de modèles (.ganixpkg) */}
      <GanixPackageExportDialog project={packageExportOpen ? project : null} onClose={() => setPackageExportOpen(false)} />
      <GanixPackageImportDialog project={project} pkg={packageToApply} onClose={() => setPackageToApply(null)} onApplied={refreshAfterPackage} />
      <GanixDataExportDialog project={sheetsExportOpen ? project : null} onClose={() => setSheetsExportOpen(false)} />
      <GanixDataImportDialog project={project} data={dataToImport} onClose={() => setDataToImport(null)} onImported={refreshAfterImport} />

      {/* Mode de démarrage du type de projet et tutoriels des modules */}
      <TutorialDialog
        projectType={project.type}
        isModuleEnabled={worldModuleEnabled}
        onOpenFeature={(id) => {
          setMaximized(false);
          openFeature(id);
        }}
      />

      {/* Documents ouverts dans une autre application : modifications reprises */}
      <ExternalDocumentsWatcher projectId={project.id} />

      {/* Modules principaux chargés en arrière-plan, sans écran d'attente */}
      <ProjectPrefetch projectId={project.id} />

      {/* =========================================================
          STATUS BAR
          ========================================================= */}
      <StatusBar />
    </div>
  );
}
