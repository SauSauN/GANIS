import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, BadgeCheck, Folder, FolderPlus, ImagePlus, Images, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { LoadingDots } from "@/components/common/LoadingDots";
import { SEGMENTED_GROUP, SEGMENTED_ITEM, SEGMENTED_ON } from "@/components/common/segmented";
import { ActionMenu } from "@/components/documents/ActionMenu";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { errorText } from "@/lib/errors";
import { folderAndDescendants } from "@/lib/notes";
import { notifyError, notifySaved } from "@/lib/notify";
import { GALLERY_MAX_SIDE, PORTRAIT_ACCEPT, PortraitError, preparePortrait } from "@/lib/portraitImage";
import { cn } from "@/lib/utils";
import { useProjectLogo, useProjectLogoStore } from "@/stores/projectLogoStore";
import type { GalleryFolder, ProjectImage } from "@/types";
import { sessionMap } from "@/lib/sessionCache";
import { FolderCard, FolderNameDialog, GALLERY_MAX, GalleryImageDialog, GalleryLogoDialog, PhotoCaption, PhotoTile } from "@/components/gallery/GalleryParts";
import { IconSwap } from "@/components/common/IconSwap";
import { Skeleton, SkeletonLine, SkeletonStatus, widthAt } from "@/components/ui/skeleton";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";
import { readStored, writeStored } from "@/lib/storage";
import { ignoreError } from "@/lib/problemReport";
/** Nombre maximal d'images par dossier, « Sans dossier » compris (le même que côté Rust, `MAX_GALLERY_IMAGES`). */
export const MAX_PER_FOLDER = 30;

/** Onglet affiché : toutes les photos, ou les dossiers (comme l'app Photos de l'iPhone). */
type Tab = "photos" | "folders";
const TAB_KEY = "ganis.gallery.tab";

function loadTab(): Tab {
  try {
    return readStored(TAB_KEY) === "folders" ? "folders" : "photos";
  } catch {
    return "photos";
  }
}

/** Dossier ouvert dans l'onglet « Dossiers » : aucun (la liste), « Sans dossier », ou un dossier. */
const NO_FOLDER = "__none__";
/**
 * Dossier système « Logo » : le logo du projet (une seule image), affiché sur
 * l'accueil du projet à côté de son nom. Comme « Sans dossier », il ne se
 * renomme pas et ne se supprime pas.
 */
const LOGO = "__logo__";

/** Ce qu'on glisse : une image ou un dossier (identifiant). */
type Dragged = { kind: "image"; id: string } | { kind: "folder"; id: string };

/** Images déjà chargées (par identifiant), gardées le temps de la session. */
const urlCache = sessionMap<string, string>();
const inflight = new Set<string>();

/** Déplace `id` juste avant `beforeId` (ou à la fin si `beforeId` est nul). */
export function moveBefore(ids: string[], id: string, beforeId: string | null): string[] {
  const rest = ids.filter((other) => other !== id);
  const index = beforeId === null ? rest.length : rest.indexOf(beforeId);
  if (index < 0) return ids;
  return [...rest.slice(0, index), id, ...rest.slice(index)];
}

/** Chemin d'un dossier (« Cartes › Le Nord »), de la racine jusqu'à lui. */
export function folderPath(folders: Pick<GalleryFolder, "id" | "parentId" | "name">[], id: string | null): string[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: string[] = [];
  const seen = new Set<string>();
  let current = id ? byId.get(id) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

const byName = (a: GalleryFolder, b: GalleryFolder) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/**
 * Galerie du projet (Détails › Galerie), comme l'app Photos de l'iPhone :
 *
 * - « Photos » (par défaut) : toutes les images, en grille, sans rien
 *   d'autre que les images ;
 * - « Dossiers » : un dossier par carte (sa première photo en couverture,
 *   son nom, son nombre d'images). Un clic l'ouvre : ses sous-dossiers,
 *   puis ses photos ; « Retour » remonte d'un niveau.
 *
 * Un clic sur une photo l'ouvre en grand, avec son nom, sa description et
 * son dossier. On range en glissant une photo sur un dossier, ou sur une
 * autre photo pour la placer avant elle. Tout est enregistré tout de suite.
 */
/**
 * Galerie du projet, sur toute la page : une barre d'outils collée en haut
 * (comme le mur de post-it ou la lecture de l'histoire), puis les photos ou
 * les dossiers, seuls à défiler.
 */
export function ProjectGalleryBoard({ projectId, info }: { projectId: string; /** Explication de la page, derrière un « i ». */ info?: ReactNode }) {
  const { t } = useTranslation("workspaceHome");
  const { t: tc } = useTranslation("characters");

  const [images, setImages] = useState<ProjectImage[]>([]);
  const [folders, setFolders] = useState<GalleryFolder[]>([]);
  // Image déplacée : les autres glissent et elle s'éclaire (voir useMoveAnimation).
  const { ref: gridRef, capture } = useMoveAnimation<HTMLUListElement>(images.map((image) => image.id).join("|"));
  const [loaded, setLoaded] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>(loadTab);
  /** Onglet « Dossiers » : `null` = la liste des dossiers ; `NO_FOLDER` ; ou un dossier. */
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [fileOver, setFileOver] = useState(false);
  /** Fenêtre du nom d'un dossier : création (dans `parentId`) ou renommage. */
  const [naming, setNaming] = useState<{ kind: "new" } | { kind: "rename"; folder: GalleryFolder } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GalleryFolder | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const logo = useProjectLogo(projectId) ?? null;
  const fetchLogo = useProjectLogoStore((state) => state.fetchLogo);
  const storeLogo = useProjectLogoStore((state) => state.setLogo);
  const [viewingLogo, setViewingLogo] = useState(false);

  const showError = (e: unknown) => notifyError(e instanceof PortraitError ? tc(`portrait.errors.${e.code}`) : errorText(e), `gallery:${projectId}`);

  function chooseTab(next: Tab) {
    setTab(next);
    setOpenFolder(null);
    try {
      writeStored(TAB_KEY, next);
    } catch {
      // Pas de stockage : le choix vaut pour cette séance.
    }
  }

  // --- Chargement --------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    setImages([]);
    setFolders([]);
    setLoaded(false);
    Promise.all([api.listProjectGallery(projectId), api.listGalleryFolders(projectId)])
      .then(([list, folderList]) => {
        if (cancelled) return;
        setImages(list);
        setFolders(folderList);
        setLoaded(true);
      })
      .catch((e) => !cancelled && showError(e));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Contenu des images, une par une.
  useEffect(() => {
    for (const image of images) {
      if (urls[image.id] || inflight.has(image.id)) continue;

      const cached = urlCache.get(image.id);
      if (cached) {
        setUrls((current) => ({ ...current, [image.id]: cached }));
        continue;
      }

      inflight.add(image.id);
      api
        .getProjectGalleryImage(projectId, image.id)
        .then((data) => {
          const url = `data:${data.mime};base64,${data.data}`;
          urlCache.set(image.id, url);
          setUrls((current) => ({ ...current, [image.id]: url }));
        })
        .catch(ignoreError)
        .finally(() => inflight.delete(image.id));
    }
  }, [images, projectId, urls]);

  // Logo du projet (dossier « Logo »).
  useEffect(() => {
    fetchLogo(projectId).catch((e) => showError(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, fetchLogo]);

  // Dossier ouvert qui n'existe plus (supprimé) : retour à la liste des dossiers.
  useEffect(() => {
    if (openFolder && openFolder !== NO_FOLDER && openFolder !== LOGO && !folders.some((folder) => folder.id === openFolder)) setOpenFolder(null);
  }, [folders, openFolder]);

  // --- Contenu affiché ---------------------------------------------------------

  const current = openFolder && openFolder !== NO_FOLDER && openFolder !== LOGO ? (folders.find((folder) => folder.id === openFolder) ?? null) : null;
  const inLogo = tab === "folders" && openFolder === LOGO;
  /** Dossiers affichés en cartes (un seul niveau : pas de sous-dossiers), dans la liste des dossiers. */
  const folderCards = tab === "folders" && openFolder === null ? [...folders].sort(byName) : [];
  /** Photos affichées. */
  const visible =
    tab === "photos"
      ? images
      : openFolder === null || openFolder === LOGO
        ? []
        : openFolder === NO_FOLDER
          ? images.filter((image) => !image.folderId)
          : images.filter((image) => image.folderId === openFolder);
  const withoutFolder = images.filter((image) => !image.folderId);
  /** Nombre d'images d'un dossier (`null` : « Sans dossier »). */
  const countIn = (folderId: string | null) => images.filter((image) => (image.folderId ?? null) === folderId).length;
  /** Dossier où vont les photos ajoutées : celui qui est ouvert. */
  const addTarget = current?.id ?? null;
  /** Le dossier où vont les ajouts est plein (30 images par dossier). */
  const full = countIn(addTarget) >= MAX_PER_FOLDER;

  const title =
    tab === "photos"
      ? t("gallery.tabs.photos")
      : openFolder === null
        ? t("gallery.tabs.folders")
        : openFolder === NO_FOLDER
          ? t("gallery.root")
          : openFolder === LOGO
            ? t("gallery.logo")
            : (current?.name ?? "");

  /** « Retour » : au dossier parent, ou à la liste des dossiers. */
  function back() {
    setOpenFolder(null);
  }
  const backLabel = t("gallery.tabs.folders");

  // --- Actions : images --------------------------------------------------------

  async function add(files: File[]) {
    const room = MAX_PER_FOLDER - countIn(addTarget);
    if (room <= 0) {
      notifyError(t("gallery.full", { max: MAX_PER_FOLDER }), `gallery:${projectId}`);
      return;
    }
    setBusy(true);
    try {
      for (const file of files.filter((f) => f.type.startsWith("image/")).slice(0, room)) {
        const { data, mime } = await preparePortrait(file, GALLERY_MAX_SIDE);
        // Le nom du fichier, sans son extension, sert de nom tant qu'on ne le change pas.
        const name = file.name.replace(/\.[^.]+$/, "").slice(0, GALLERY_MAX.caption) || null;
        const image = await api.addProjectGalleryImage(projectId, data, name, addTarget);
        const url = `data:${mime};base64,${data}`;
        urlCache.set(image.id, url);
        setUrls((current) => ({ ...current, [image.id]: url }));
        setImages((current) => [...current, image]);
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function reorder(nextIds: string[]) {
    const previous = images;
    const byId = new Map(images.map((image) => [image.id, image]));
    setImages(nextIds.map((id) => byId.get(id)!).filter(Boolean));
    try {
      await api.reorderProjectGallery(projectId, nextIds);
    } catch (e) {
      setImages(previous);
      showError(e);
    }
  }

  /** Range une image dans un dossier (`null` : sans dossier). */
  async function moveImage(id: string, folderId: string | null) {
    const image = images.find((item) => item.id === id);
    if (!image || image.folderId === folderId) return;
    setImages((current) => current.map((item) => (item.id === id ? { ...item, folderId } : item)));
    try {
      await api.moveProjectGalleryImages(projectId, [id], folderId);
    } catch (e) {
      setImages((current) => current.map((item) => (item.id === id ? image : item)));
      showError(e);
    }
  }

  async function update(id: string, details: { caption: string | null; description: string | null; folderId: string | null }) {
    const saved = await api.updateProjectGalleryImage(projectId, id, { caption: details.caption, description: details.description });
    setImages((current) => current.map((image) => (image.id === id ? { ...saved, folderId: image.folderId } : image)));
    if (details.folderId !== (images.find((image) => image.id === id)?.folderId ?? null)) await moveImage(id, details.folderId);
    notifySaved(t("gallery.saved"), `gallery:${projectId}`);
  }

  async function remove(id: string) {
    try {
      await api.deleteProjectGalleryImage(projectId, id);
      urlCache.delete(id);
      setImages((current) => current.filter((image) => image.id !== id));
    } catch (e) {
      showError(e);
    }
  }

  // --- Actions : logo (une seule image) -----------------------------------------

  async function setLogoFile(file: File) {
    setBusy(true);
    try {
      const { data } = await preparePortrait(file, GALLERY_MAX_SIDE);
      const saved = await api.setProjectLogo(projectId, data);
      storeLogo(projectId, `data:${saved.mime};base64,${saved.data}`);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function removeLogo() {
    try {
      await api.removeProjectLogo(projectId);
      storeLogo(projectId, null);
    } catch (e) {
      showError(e);
    }
  }

  // --- Actions : dossiers ------------------------------------------------------

  async function saveFolderName(name: string) {
    if (!naming) return;
    try {
      if (naming.kind === "new") {
        const folder = await api.createGalleryFolder(projectId, null, name);
        setFolders((current) => [...current, folder]);
      } else {
        const folder = await api.renameGalleryFolder(projectId, naming.folder.id, name);
        setFolders((current) => current.map((item) => (item.id === folder.id ? folder : item)));
      }
      setNaming(null);
    } catch (e) {
      showError(e);
    }
  }

  async function deleteFolder(id: string) {
    const removed = folderAndDescendants(folders as never, id);
    try {
      await api.deleteGalleryFolder(projectId, id);
      setFolders((current) => current.filter((folder) => !removed.has(folder.id)));
      setImages((current) => current.map((image) => (image.folderId && removed.has(image.folderId) ? { ...image, folderId: null } : image)));
    } catch (e) {
      showError(e);
    }
  }

  // --- Glisser-déposer ---------------------------------------------------------

  const isFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  function onZoneDragOver(event: DragEvent) {
    if (!isFiles(event) || busy || (full && !inLogo)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setFileOver(true);
  }

  function onZoneDrop(event: DragEvent) {
    setFileOver(false);
    if (!isFiles(event)) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    if (inLogo) {
      const file = files.find((f) => f.type.startsWith("image/"));
      if (file) void setLogoFile(file);
      return;
    }
    void add(files);
  }

  // --- Affichage ---------------------------------------------------------------

  const openIndex = openId ? visible.findIndex((image) => image.id === openId) : -1;
  const opened = openIndex >= 0 ? visible[openIndex] : null;

  // Photo ouverte qui quitte la vue (rangée dans un autre dossier, supprimée) :
  // sa fenêtre est fermée pour de bon (elle ne se rouvrira pas plus tard).
  useEffect(() => {
    if (openId && openIndex < 0) setOpenId(null);
  }, [openId, openIndex]);
  const insideFolder = tab === "folders" && openFolder !== null;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-testid="project-gallery"
      onDragOver={onZoneDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setFileOver(false);
      }}
      onDrop={onZoneDrop}
    >
      {/* Barre d'outils collée en haut, sur une seule ligne : Photos / Dossiers, puis « i » et le titre
          (et le retour dans un dossier) avec le nombre d'images, puis les actions. */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-card/60 px-3 py-2">
        <div className={SEGMENTED_GROUP} role="tablist" aria-label={t("gallery.view")}>
          {(
            [
              ["photos", Images],
              ["folders", Folder],
            ] as const
          ).map(([value, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => chooseTab(value)}
              className={cn(SEGMENTED_ITEM, tab === value && SEGMENTED_ON)}
            >
              <Icon />
              {t(`gallery.tabs.${value}`)}
            </button>
          ))}
        </div>

        {/* Sur la même ligne : « ‹ Dossiers » (dans un dossier), le titre et le nombre d'images.
            Largeur minimale : s'il n'y a pas la place, ce groupe passe à la ligne au lieu d'être écrasé. */}
        <div className="flex min-w-[14rem] flex-1 items-center gap-2">
          {insideFolder && (
            <Button
              variant="ghost"
              size="sm"
              onClick={back}
              className="-ml-1 shrink-0 text-primary hover:text-primary"
              aria-label={t("gallery.backTo", { name: backLabel })}
            >
              <ChevronLeft />
              {backLabel}
            </Button>
          )}
          {/* Explication de la page, juste devant le titre (« Photos », « Dossiers »…). */}
          {info && <InfoTip>{info}</InfoTip>}
          <h2 className="min-w-0 truncate text-sm font-semibold" data-testid="gallery-place">
            {title}
          </h2>
          {/* Photos : le total ; dossier ouvert : son compte « 12 / 30 » (il n'est pas sur la carte). */}
          {tab === "photos" && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{t("gallery.total", { count: images.length })}</span>}
          {/* Liste des dossiers : leur nombre (sans le dossier système « Logo »). */}
          {tab === "folders" && openFolder === null && (
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums" data-testid="gallery-folder-total">
              {t("gallery.folderTotal", { count: folders.length })}
            </span>
          )}
          {insideFolder && (
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums" data-testid="gallery-folder-count">
              {inLogo ? t("gallery.logoCount", { count: logo ? 1 : 0 }) : t("gallery.folderCount", { count: visible.length, max: MAX_PER_FOLDER })}
            </span>
          )}
        </div>

        {tab === "folders" && openFolder === null && (
          <Button variant="outline" size="sm" onClick={() => setNaming({ kind: "new" })}>
            <FolderPlus />
            {t("gallery.newFolder")}
          </Button>
        )}
        {/* « Photos » ou un dossier ouvert : ajouter des images (dans ce dossier) ; liste des dossiers : seulement créer des dossiers. */}
        {/* Dossier « Logo » : une seule image, qu'on ajoute ou qu'on remplace. */}
        {inLogo && (
          <Button size="sm" onClick={() => logoInputRef.current?.click()} disabled={busy}>
            <IconSwap state={busy}>{busy ? <LoadingDots /> : <ImagePlus />}</IconSwap>
            {logo ? t("gallery.replaceLogo") : t("gallery.addLogo")}
          </Button>
        )}
        {(tab === "photos" || (insideFolder && !inLogo)) && (
          <Button
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={busy || full}
            title={full ? t("gallery.full", { max: MAX_PER_FOLDER }) : undefined}
          >
            <IconSwap state={busy}>{busy ? <LoadingDots /> : <ImagePlus />}</IconSwap>
            {t("gallery.add")}
          </Button>
        )}
      </div>

      {/* Seul le contenu défile, avec la même largeur et les mêmes marges que les autres pages. */}
      <div className="screen-scroll relative flex min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <div className="@container mx-auto w-full max-w-5xl 2xl:max-w-7xl min-[137.5rem]:max-w-[100rem] px-6 pt-8 pb-24 lg:px-10">
          {!loaded ? (
            // Même bloc que la galerie : vignettes carrées, nom en bas sur un dégradé.
            <SkeletonStatus label={t("gallery.loading")} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-5">
              {Array.from({ length: 12 }, (_, index) => (
                <div key={index} className="relative aspect-square overflow-hidden rounded-xl bg-muted/50 shadow-sm">
                  <Skeleton className="size-full rounded-none opacity-60" />
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 px-3 pb-2.5">
                    <Skeleton className="size-4 shrink-0 rounded" />
                    <SkeletonLine className="min-w-0 flex-1 text-sm" width={widthAt(index)} />
                  </div>
                </div>
              ))}
            </SkeletonStatus>
          ) : images.length === 0 && folders.length === 0 && tab === "photos" ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors hover:border-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                fileOver && "border-primary bg-primary/5",
              )}
            >
              <ImagePlus className="size-8 text-muted-foreground" aria-hidden="true" />
              <span className="font-medium">{t("gallery.emptyTitle")}</span>
              <span className="max-w-md text-sm text-muted-foreground">{t("gallery.emptyHint")}</span>
            </button>
          ) : (
            <div className={cn("space-y-6 rounded-xl transition-shadow", fileOver && "ring-2 ring-primary ring-offset-4 ring-offset-background")}>
              {/* Dossiers en cartes (onglet « Dossiers ») */}
              {tab === "folders" && openFolder === null && (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-5" aria-label={t("gallery.folders")}>
                  {/* « Logo » : dossier système, toujours là, en premier. */}
                  <li>
                    <FolderCard name={t("gallery.logo")} icon={BadgeCheck} onOpen={() => setOpenFolder(LOGO)} />
                  </li>
                  {/* « Sans dossier » : les photos pas encore rangées (liste des dossiers seulement), en premier. */}
                  {withoutFolder.length > 0 && (
                    <li>
                      <FolderCard name={t("gallery.root")} muted onOpen={() => setOpenFolder(NO_FOLDER)} />
                    </li>
                  )}
                  {folderCards.map((folder) => {
                    return (
                      <li key={folder.id}>
                        <FolderCard
                          name={folder.name}
                          onOpen={() => setOpenFolder(folder.id)}
                          menu={
                            <ActionMenu
                              label={t("gallery.folderActions", { name: folder.name })}
                              trigger={<MoreHorizontal className="size-4" />}
                              items={[
                                { id: "rename", label: t("gallery.rename"), icon: Pencil, run: () => setNaming({ kind: "rename", folder }) },
                                {
                                  id: "delete",
                                  label: t("gallery.deleteFolder"),
                                  icon: Trash2,
                                  danger: true,
                                  separated: true,
                                  run: () => setConfirmDelete(folder),
                                },
                              ]}
                            />
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              )}

              {tab === "folders" && openFolder === null && folders.length === 0 && (
                <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">{t("gallery.emptyFolders")}</p>
              )}

              {/* Dossier « Logo » : le logo seul, en tuile comme les autres photos, ou une invitation à l'ajouter. */}
              {inLogo &&
                (logo ? (
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-5" aria-label={t("gallery.logo")}>
                    <li>
                      <button
                        type="button"
                        onClick={() => setViewingLogo(true)}
                        aria-label={t("gallery.viewLogo")}
                        title={t("gallery.logo")}
                        className="relative block aspect-square w-full overflow-hidden rounded-xl bg-muted/50 shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
                      >
                        <img src={logo} alt="" draggable={false} className="size-full object-cover" data-testid="gallery-logo" />
                        <PhotoCaption name={t("gallery.logo")} />
                      </button>
                    </li>
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">{t("gallery.emptyLogo")}</p>
                ))}

              {/* Photos seules, dans la même grille que les dossiers (même taille). */}
              {(tab === "photos" || (openFolder !== null && openFolder !== LOGO)) &&
                (visible.length > 0 ? (
                  <ul ref={gridRef} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-5" aria-label={t("gallery.label")}>
                    {visible.map((image) => {
                      const marked = overId === image.id && dragged?.kind === "image" && dragged.id !== image.id;
                      return (
                        <li
                          key={image.id}
                          {...moveKey(image.id)}
                          draggable
                          onDragStart={(event) => {
                            setDragged({ kind: "image", id: image.id });
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", image.id);
                          }}
                          onDragEnd={() => {
                            setDragged(null);
                            setOverId(null);
                          }}
                          onDragOver={(event) => {
                            if (dragged?.kind !== "image" || isFiles(event)) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = "move";
                            if (overId !== image.id) setOverId(image.id);
                          }}
                          onDrop={(event) => {
                            if (dragged?.kind !== "image" || isFiles(event)) return;
                            event.preventDefault();
                            event.stopPropagation();
                            if (dragged.id !== image.id) {
                              capture(dragged.id);
                              void reorder(
                                moveBefore(
                                  images.map((item) => item.id),
                                  dragged.id,
                                  image.id,
                                ),
                              );
                            }
                            setDragged(null);
                            setOverId(null);
                          }}
                          className={cn(
                            "group relative transition-opacity",
                            dragged?.kind === "image" && dragged.id === image.id && "opacity-40",
                            // Repère : la photo glissée se placera avant celle-ci.
                            marked && "before:absolute before:inset-y-0 before:-left-2.5 before:z-10 before:w-1 before:rounded-full before:bg-primary",
                          )}
                        >
                          <PhotoTile image={image} url={urls[image.id] ?? null} position={images.indexOf(image) + 1} onOpen={() => setOpenId(image.id)} />
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
                    {current ? t("gallery.emptyFolder") : t("gallery.emptyRoot")}
                  </p>
                ))}
            </div>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={PORTRAIT_ACCEPT}
        multiple
        data-testid="gallery-images-input"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void add(files);
        }}
      />

      <input
        ref={logoInputRef}
        type="file"
        accept={PORTRAIT_ACCEPT}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="gallery-logo-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void setLogoFile(file);
        }}
      />

      {viewingLogo && logo && (
        <GalleryLogoDialog
          onClose={() => setViewingLogo(false)}
          url={logo}
          name={t("gallery.logo")}
          onReplace={(file) => void setLogoFile(file)}
          onRemove={() => removeLogo()}
        />
      )}

      {opened && (
        <GalleryImageDialog
          key={opened.id}
          image={opened}
          url={urls[opened.id] ?? null}
          folders={folders}
          isFull={(folderId) => countIn(folderId) >= MAX_PER_FOLDER}
          index={openIndex}
          total={visible.length}
          onClose={() => setOpenId(null)}
          onNavigate={(direction) => setOpenId(visible[openIndex + direction]?.id ?? opened.id)}
          onSave={(details) => update(opened.id, details)}
          onRemove={async () => {
            const next = visible[openIndex + 1] ?? visible[openIndex - 1] ?? null;
            await remove(opened.id);
            setOpenId(next?.id ?? null);
          }}
        />
      )}

      {naming && (
        <FolderNameDialog
          title={naming.kind === "new" ? t("gallery.newFolder") : t("gallery.renameFolder")}
          initial={naming.kind === "rename" ? naming.folder.name : ""}
          submitLabel={naming.kind === "new" ? t("gallery.create") : t("gallery.rename")}
          onCancel={() => setNaming(null)}
          onSubmit={(name) => saveFolderName(name)}
        />
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title={t("gallery.deleteFolderTitle", { name: confirmDelete?.name ?? "" })}
        description={t("gallery.deleteFolderBody")}
        confirmLabel={t("gallery.deleteFolder")}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await deleteFolder(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
