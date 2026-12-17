/** Galerie du projet : cartes de dossier, tuiles de photo et boîtes de dialogue (voir `ProjectGalleryBoard.tsx`). */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Folder, Image as ImageIcon, ImagePlus, Pencil, Trash2, X } from "lucide-react";
import { PORTRAIT_ACCEPT } from "@/lib/portraitImage";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Skeleton } from "@/components/ui/skeleton";
import { ImageDownloadButton } from "@/components/common/ImageDownloadButton";
import { useConfirmImageRemoval } from "@/components/common/useConfirmImageRemoval";
import { useFolderOptions } from "@/components/notes/FolderSelect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { cn } from "@/lib/utils";
import type { GalleryFolder, ProjectImage } from "@/types";

/** Longueurs maximales (les mêmes que côté Rust). */
export const GALLERY_MAX = { caption: 200, description: 2000, folder: 100 } as const;

// ----------------------------------------------------------------------------
// Cartes et tuiles
// ----------------------------------------------------------------------------

/** Nombre tiré d'un texte (toujours le même pour un même texte). */
export function hashOf(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Une forme de l'image d'un dossier (dans un carré de 100 × 100). */
export interface FolderShape {
  kind: "circle" | "square" | "ring";
  x: number;
  y: number;
  size: number;
  rotate: number;
  hue: number;
  opacity: number;
}

/**
 * Image par défaut d'un dossier, générée à partir de son nom : un dégradé
 * et quelques formes (cercles, carrés, anneaux), avec des couleurs et des
 * positions tirées du nom. Deux dossiers aux noms différents ont des
 * images différentes ; un même nom donne toujours la même image.
 */
export function folderArt(name: string): { hue: number; shapes: FolderShape[] } {
  let seed = hashOf(name.trim().toLowerCase()) || 1;
  // Suite pseudo-aléatoire déterministe (xorshift).
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  // Teintes proches du thème (bleus, indigos, violets), jamais criardes.
  const hue = 215 + Math.floor(next() * 70);
  const kinds: FolderShape["kind"][] = ["circle", "square", "ring"];
  const shapes = Array.from({ length: 4 }, (_, index) => ({
    kind: kinds[Math.floor(next() * kinds.length)],
    x: 10 + next() * 80,
    y: 8 + next() * 70,
    size: 18 + next() * (index === 0 ? 42 : 26),
    rotate: Math.floor(next() * 90),
    hue: hue + Math.floor(next() * 40) - 20,
    opacity: 0.35 + next() * 0.4,
  }));
  return { hue, shapes };
}

/** Image générée d'un dossier (voir `folderArt`) ; grise pour « Sans dossier ». */
export function FolderArt({ name, muted }: { name: string; muted?: boolean }) {
  const { hue, shapes } = folderArt(name);
  // Peu saturées : elles accompagnent le thème sans s'en éloigner.
  const color = (h: number, l: number) => (muted ? `hsl(220 8% ${l}%)` : `hsl(${h} 32% ${l}%)`);
  const gradientId = `folder-art-${hashOf(name)}${muted ? "-muted" : ""}`;

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={color(hue, 62)} />
          <stop offset="1" stopColor={color(hue + 15, 46)} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${gradientId})`} />
      {shapes.map((shape, index) => {
        const fill = color(shape.hue, 78);
        const common = { opacity: shape.opacity, transform: `rotate(${shape.rotate} ${shape.x} ${shape.y})` };
        if (shape.kind === "circle") return <circle key={index} cx={shape.x} cy={shape.y} r={shape.size / 2} fill={fill} {...common} />;
        if (shape.kind === "ring")
          return <circle key={index} cx={shape.x} cy={shape.y} r={shape.size / 2} fill="none" stroke={fill} strokeWidth={shape.size / 7} {...common} />;
        return (
          <rect
            key={index}
            x={shape.x - shape.size / 2}
            y={shape.y - shape.size / 2}
            width={shape.size}
            height={shape.size}
            rx={shape.size / 6}
            fill={fill}
            {...common}
          />
        );
      })}
    </svg>
  );
}

/**
 * Carte d'un dossier (onglet « Dossiers ») : une image générée à partir de
 * son nom, et son nom écrit dedans, en bas. Un clic l'ouvre (le nombre
 * d'images s'affiche alors à côté de son titre) ; le menu … le renomme ou
 * le supprime.
 */
export function FolderCard({
  name,
  icon: Icon = Folder,
  muted,
  menu,
  onOpen,
}: {
  name: string;
  /** Icône à côté du nom (dossier par défaut ; « Logo » a la sienne). */
  icon?: typeof Folder;
  muted?: boolean;
  menu?: ReactNode;
  onOpen: () => void;
}) {
  const { t } = useTranslation("workspaceHome");
  return (
    <div className="group/folder relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={t("gallery.openFolder", { name })}
        className={cn(
          "relative block aspect-square w-full overflow-hidden rounded-xl text-left shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
        )}
      >
        <FolderArt name={name} muted={muted} />
        {/* Le nom, dans la carte, sur un léger dégradé pour rester lisible. */}
        <span className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-3 pt-8 pb-2.5 text-white">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate text-sm font-semibold drop-shadow-sm">{name}</span>
        </span>
      </button>
      {menu && (
        <div className="absolute top-1.5 right-1.5 rounded-full bg-background/90 opacity-0 shadow-sm transition-opacity group-hover/folder:opacity-100 group-focus-within/folder:opacity-100">
          {menu}
        </div>
      )}
    </div>
  );
}

/** Une photo seule (carrée), avec une icône d'image et son nom en bas (coupé s'il est trop long). Un clic l'ouvre. */
export function PhotoTile({ image, url, position, onOpen }: { image: ProjectImage; url: string | null; position: number; onOpen: () => void }) {
  const { t } = useTranslation("workspaceHome");
  const name = image.caption || t("gallery.untitled");

  return (
    <button
      type="button"
      onClick={onOpen}
      title={name}
      aria-label={t("gallery.openImage", { name, position })}
      className="relative block aspect-square w-full overflow-hidden rounded-xl bg-muted/50 shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      {url ? (
        <>
          <img src={url} alt="" draggable={false} className="size-full object-cover transition-opacity group-hover:opacity-90" />
          <PhotoCaption name={name} />
        </>
      ) : (
        <Skeleton className="size-full rounded-none" />
      )}
    </button>
  );
}

/**
 * Icône et nom en bas d'une photo, comme sur les cartes des dossiers (même
 * rendu dans « Photos » et dans chaque dossier, « Logo » compris). Le nom
 * tient sur une ligne, coupé par « … » : il ne sort jamais de l'image (le
 * nom complet est dans l'info-bulle).
 */
export function PhotoCaption({ name }: { name: string }) {
  return (
    <span
      className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 items-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-3 pt-8 pb-2.5 text-white"
      aria-hidden="true"
    >
      <ImageIcon className="size-4 shrink-0 drop-shadow-sm" data-testid="gallery-photo-icon" />
      <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold drop-shadow-sm" data-testid="gallery-photo-name">
        {name}
      </span>
    </span>
  );
}

/** Nom d'un dossier (création ou renommage), dans une petite fenêtre. */
export function FolderNameDialog({
  title,
  initial,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  title: string;
  initial: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const { t } = useTranslation("workspaceHome");
  const { t: tc } = useTranslation("common");
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSubmit(name.trim());
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <Dialog open onOpenChange={(next) => !next && !saving && onCancel()} className="w-[min(92vw,26rem)]">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="gallery-folder-name">{t("gallery.folderName")}</Label>
          <Input
            id="gallery-folder-name"
            autoFocus
            value={name}
            maxLength={GALLERY_MAX.folder}
            placeholder={t("gallery.folderPlaceholder")}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {tc("actions.cancel")}
          </Button>
          <Button type="submit" disabled={!name.trim() || saving}>
            {saving && <LoadingDots />}
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>,
    document.body,
  );
}

// ----------------------------------------------------------------------------
// Fenêtre d'une image
// ----------------------------------------------------------------------------

export interface GalleryImageDialogProps {
  image: ProjectImage;
  url: string | null;
  folders: GalleryFolder[];
  /** Le dossier est plein (`null` : « Sans dossier ») : on ne peut pas y ranger l'image. */
  isFull: (folderId: string | null) => boolean;
  /** Place de l'image parmi celles affichées (0 = première). */
  index: number;
  total: number;
  onClose: () => void;
  onNavigate: (direction: -1 | 1) => void;
  onSave: (details: { caption: string | null; description: string | null; folderId: string | null }) => Promise<void>;
  onRemove: () => Promise<void>;
}

/**
 * Une image en grand avec ses informations : nom, dossier et description,
 * modifiables (« Modifier ») ; précédente / suivante (← →) ; supprimer. Passer à une autre image enregistre ce qui a été modifié.
 */
export function GalleryImageDialog({ image, url, folders, isFull, index, total, onClose, onNavigate, onSave, onRemove }: GalleryImageDialogProps) {
  const { t } = useTranslation("workspaceHome");
  const { t: tc } = useTranslation("common");
  const [caption, setCaption] = useState(image.caption ?? "");
  const [folderId, setFolderId] = useState(image.folderId ?? "");
  const [description, setDescription] = useState(image.description ?? "");
  const [saving, setSaving] = useState(false);
  /** Formulaire (nom, dossier, description) : caché par défaut, la photo prend toute la place. */
  const [editing, setEditing] = useState(false);
  const removal = useConfirmImageRemoval(() => onRemove());
  const folderOptions = useFolderOptions(folders as never);
  const name = image.caption || t("gallery.untitled");

  const dirty = caption.trim() !== (image.caption ?? "") || folderId !== (image.folderId ?? "") || description.trim() !== (image.description ?? "");

  /** Enregistre ce qui a changé ; `false` si l'enregistrement a échoué. */
  async function save(): Promise<boolean> {
    if (!dirty) return true;
    setSaving(true);
    try {
      await onSave({ caption: caption.trim() || null, description: description.trim() || null, folderId: folderId || null });
      return true;
    } catch (e) {
      notifyError(errorText(e), "gallery:image");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function go(direction: -1 | 1) {
    if (await save()) onNavigate(direction);
  }

  // ← → : image précédente / suivante (hors saisie).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable) return;
      if (event.key === "ArrowLeft" && index > 0) void go(-1);
      if (event.key === "ArrowRight" && index < total - 1) void go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save();
  }

  return createPortal(
    <>
      <GalleryDialogFrame
        name={name}
        url={url}
        position={t("gallery.position", { index: index + 1, total })}
        busy={saving}
        onClose={onClose}
        actions={
          /* Afficher le formulaire pour modifier (nom, dossier, description). */
          <Button
            type="button"
            variant={editing ? "secondary" : "outline"}
            size="sm"
            aria-pressed={editing}
            onClick={() => setEditing((value) => !value)}
            className={cn("shrink-0", !url && "ml-auto")}
          >
            <Pencil />
            {editing ? t("gallery.hideDetails") : t("gallery.edit")}
          </Button>
        }
      >
        <div className={cn("mt-4 grid gap-6", editing && "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
          {/* Image et navigation */}
          <div className="flex flex-col gap-3">
            <GalleryDialogImage url={url} name={name}>
              <button
                type="button"
                onClick={() => void go(-1)}
                disabled={index === 0 || saving}
                aria-label={t("gallery.previous")}
                title={`${t("gallery.previous")} (←)`}
                className="absolute top-1/2 left-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 shadow-sm hover:bg-background disabled:hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                type="button"
                onClick={() => void go(1)}
                disabled={index === total - 1 || saving}
                aria-label={t("gallery.next")}
                title={`${t("gallery.next")} (→)`}
                className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 shadow-sm hover:bg-background disabled:hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ChevronRight className="size-5" />
              </button>
            </GalleryDialogImage>
          </div>

          {/* Informations (affichées par « Modifier ») */}
          {editing && (
            <form onSubmit={onSubmit} className="flex max-h-[min(calc(100vh-9.5rem),56rem)] min-w-0 flex-col gap-4 overflow-y-auto">
              <div className="space-y-2">
                <Label htmlFor="gallery-image-name">{t("gallery.name")}</Label>
                <Input
                  id="gallery-image-name"
                  value={caption}
                  maxLength={GALLERY_MAX.caption}
                  placeholder={t("gallery.namePlaceholder")}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="gallery-image-folder">{t("gallery.folder")}</Label>
                <select
                  id="gallery-image-folder"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {/* Un dossier plein (sauf celui de l'image) ne peut pas être choisi. */}
                  <option value="" disabled={image.folderId !== null && isFull(null)}>
                    {t("gallery.root")}
                    {image.folderId !== null && isFull(null) ? ` (${t("gallery.folderFull")})` : ""}
                  </option>
                  {folderOptions.map((option) => {
                    const blocked = option.id !== image.folderId && isFull(option.id);
                    return (
                      <option key={option.id} value={option.id} disabled={blocked}>
                        {option.label}
                        {blocked ? ` (${t("gallery.folderFull")})` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex min-h-0 flex-1 flex-col space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <Label htmlFor="gallery-image-description">{t("gallery.description")}</Label>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {description.length} / {GALLERY_MAX.description}
                  </span>
                </div>
                <textarea
                  id="gallery-image-description"
                  rows={7}
                  maxLength={GALLERY_MAX.description}
                  value={description}
                  placeholder={t("gallery.descriptionPlaceholder")}
                  onChange={(e) => setDescription(e.target.value)}
                  className="min-h-32 w-full flex-1 resize-y rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-border/30"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => removal.ask()}>
                  <Trash2 />
                  {t("gallery.delete")}
                </Button>
                <Button type="submit" disabled={!dirty || saving}>
                  {saving && <LoadingDots />}
                  {tc("actions.save")}
                </Button>
              </div>
            </form>
          )}
        </div>
      </GalleryDialogFrame>
      {removal.dialog}
    </>,
    document.body,
  );
}

/**
 * Cadre commun des fenêtres d'image de la galerie (photos et logo) : titre,
 * position, téléchargement, actions propres à la fenêtre, et bouton Fermer.
 */
function GalleryDialogFrame({
  name,
  url,
  position,
  busy,
  onClose,
  actions,
  children,
}: {
  name: string;
  url: string | null;
  position: string;
  busy: boolean;
  onClose: () => void;
  actions: ReactNode;
  children: ReactNode;
}) {
  const { t: tc } = useTranslation("common");
  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()} className="relative w-[min(96vw,84rem)] max-w-[min(96vw,84rem)] overflow-hidden">
      <DialogHeader>
        <div className="flex min-h-6 items-center gap-3 pr-10">
          <DialogTitle className="truncate">{name}</DialogTitle>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{position}</span>
          {/* Télécharger l'image (fenêtre « Enregistrer sous », avec son nom). */}
          {url && <ImageDownloadButton url={url} name={name} className="ml-auto shrink-0" />}
          {actions}
        </div>
      </DialogHeader>
      <button
        type="button"
        onClick={onClose}
        aria-label={tc("actions.close")}
        title={tc("actions.close")}
        className="absolute top-4 right-4 flex size-8 items-center justify-center rounded-full hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X className="size-4" />
      </button>
      {children}
    </Dialog>
  );
}

/** L'image en grand, entière, sans fond derrière (seule l'image se détache sur la fenêtre). */
function GalleryDialogImage({ url, name, children }: { url: string | null; name: string; children?: ReactNode }) {
  return (
    <div className="relative flex h-[min(calc(100vh-9.5rem),56rem)] items-center justify-center">
      {url ? (
        <img src={url} alt={name} className="block size-full rounded-md object-contain" data-testid="gallery-dialog-image" />
      ) : (
        <LoadingDots className="size-6 text-muted-foreground" />
      )}
      {children}
    </div>
  );
}

/**
 * Le logo du projet en grand, dans la même fenêtre que les autres photos de
 * la galerie, avec en plus : le remplacer et le retirer.
 */
export function GalleryLogoDialog({
  url,
  name,
  onClose,
  onReplace,
  onRemove,
}: {
  url: string;
  name: string;
  onClose: () => void;
  onReplace: (file: File) => void;
  onRemove: () => Promise<void>;
}) {
  const { t } = useTranslation("workspaceHome");
  const inputRef = useRef<HTMLInputElement>(null);
  const removal = useConfirmImageRemoval(async () => {
    await onRemove();
    onClose();
  });

  return createPortal(
    <>
      <GalleryDialogFrame
        name={name}
        url={url}
        position={t("gallery.position", { index: 1, total: 1 })}
        busy={false}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => inputRef.current?.click()}>
              <ImagePlus />
              {t("gallery.replaceLogo")}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="shrink-0 text-destructive hover:text-destructive" onClick={() => removal.ask()}>
              <Trash2 />
              {t("logo.remove")}
            </Button>
          </>
        }
      >
        <div className="mt-4">
          <GalleryDialogImage url={url} name={name} />
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={PORTRAIT_ACCEPT}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onReplace(file);
          }}
        />
      </GalleryDialogFrame>
      {removal.dialog}
    </>,
    document.body,
  );
}
