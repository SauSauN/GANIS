import { useEffect, useState } from "react";
import { create } from "zustand";
import i18n from "@/i18n";
import { errorText as sharedErrorText } from "@/lib/errors";
import { api, ApiError } from "@/lib/api";
import { askConfirm } from "@/stores/confirmStore";
import { toast } from "@/stores/toastStore";
import type { StructureDocument } from "@/types";
import { onSessionEnd } from "@/lib/sessionCache";
import { translate } from "@/i18n/loose";
import { ignoreError } from "@/lib/problemReport";
import { onTrashRestored } from "@/lib/trashEvents";

/*
 * Documents rangés dans le découpage : chapitre de manga, PDF, Word,
 * images, textes, sons, vidéos…
 *
 * - `documentKind` décide comment GANIS affiche un document ;
 * - `useDocumentStore` garde les documents de chaque élément du découpage
 *   et ceux qui sont ouverts dans une autre application (leurs
 *   modifications sont reprises dès qu'elles sont enregistrées, voir
 *   `ExternalDocumentsWatcher`).
 */

/** Façon d'afficher un document dans GANIS. */
export type DocumentKind = "pdf" | "image" | "word" | "text" | "audio" | "video" | "other";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const VIEWABLE_IMAGES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/avif", "image/svg+xml"]);
/** Formats lus par l'élément `<video>` de WebView2. */
const PLAYABLE_VIDEOS = new Set(["video/mp4", "video/webm"]);

export function documentKind(document: Pick<StructureDocument, "mime" | "name">): DocumentKind {
  const { mime } = document;
  if (mime === "application/pdf") return "pdf";
  if (VIEWABLE_IMAGES.has(mime)) return "image";
  if (mime === DOCX) return "word";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  if (mime.startsWith("audio/")) return "audio";
  if (PLAYABLE_VIDEOS.has(mime)) return "video";
  return "other";
}

/** Extension en majuscules (« PDF », « DOCX »), vide s'il n'y en a pas. */
export function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 && index < name.length - 1 ? name.slice(index + 1).toUpperCase() : "";
}

/** « Chapitre 1.pdf » → « Chapitre 1 ». */
export function stemOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(0, index) : name;
}

/** « 12,4 Mo », « 830 Ko », « 512 o » (unités françaises en français). */
export function formatSize(bytes: number, language = i18n.language): string {
  const fr = language.startsWith("fr");
  const units = fr ? ["o", "Ko", "Mo", "Go"] : ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value)} ${units[unit]}`;
}

/** Taille maximale d'un document (comme dans Rust). */
export const MAX_DOCUMENT_BYTES = 300 * 1024 * 1024;

/**
 * Types de documents qui peuvent être ouverts dans une autre application
 * (liste blanche, comme `OPENABLE_EXTENSIONS` dans document_service.rs).
 * Tout autre type (programmes, scripts, `.chm`, `.iso`, formats à macros,
 * pages web, SVG…) se garde avec « Enregistrer sous… » seulement.
 */
export const OPENABLE_EXTENSIONS = new Set([
  "doc",
  "docx",
  "odt",
  "ott",
  "rtf",
  "txt",
  "md",
  "markdown",
  "pdf",
  "epub",
  "fdx",
  "fountain",
  "celtx",
  "xls",
  "xlsx",
  "ods",
  "csv",
  "ppt",
  "pptx",
  "odp",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "tif",
  "tiff",
  "heic",
  "psd",
  "kra",
  "clip",
  "xcf",
  "ora",
  "mdp",
  "sai",
  "ai",
  "mp3",
  "wav",
  "ogg",
  "flac",
  "m4a",
  "aac",
  "mp4",
  "mov",
  "webm",
  "mkv",
  "avi",
  "m4v",
]);

export function canOpenExternally(name: string): boolean {
  const ext = extensionOf(name).toLowerCase();
  return ext !== "" && OPENABLE_EXTENSIONS.has(ext);
}

/** Ordre après avoir déplacé l'élément `index` de `delta` places. */
export function moveInList<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

/** Les pages d'un chapitre : les images, dans l'ordre du chapitre. */
export function readingPages(documents: StructureDocument[]): StructureDocument[] {
  return documents.filter((document) => documentKind(document) === "image");
}

// ----------------------------------------------------------------------------
// Store
// ----------------------------------------------------------------------------

/** Document ouvert dans une autre application. */
export interface ExternalEdit {
  projectId: string;
  documentId: string;
  nodeId: string;
  name: string;
}

/**
 * Clé de suivi d'un document ouvert ailleurs : projet **et** document (un
 * projet dupliqué garde les identifiants de ses documents).
 */
export function externalKey(projectId: string, documentId: string): string {
  return `${projectId}\u0000${documentId}`;
}

/** Demande de revérifier les modifications en attente (après un échec de reprise). */
export const PENDING_EXTERNAL_EVENT = "ganis:pending-external";

interface DocumentState {
  projectId: string | null;
  /** Documents de chaque élément du découpage déjà lus. */
  byNode: Record<string, StructureDocument[]>;
  /** Documents ouverts ailleurs, par `externalKey(projet, document)`. */
  external: Record<string, ExternalEdit>;

  fetchNode: (projectId: string, nodeId: string) => Promise<void>;
  setNode: (projectId: string, nodeId: string, documents: StructureDocument[]) => void;
  /** Ajoute ou remplace un document (et le retire d'un autre élément s'il a été déplacé). */
  upsert: (projectId: string, document: StructureDocument) => void;
  remove: (projectId: string, documentId: string) => void;
  /** Tout relire (restauration depuis la corbeille…). */
  invalidate: (projectId: string) => void;
  startExternal: (edit: ExternalEdit) => void;
  stopExternal: (projectId: string, documentId: string) => void;
}

export const useDocumentStore = create<DocumentState>((set, get) => ({
  projectId: null,
  byNode: {},
  external: {},

  fetchNode: async (projectId, nodeId) => {
    const documents = await api.listStructureDocuments(projectId, nodeId);
    get().setNode(projectId, nodeId, documents);
  },

  setNode: (projectId, nodeId, documents) => {
    const state = get();
    const byNode = state.projectId === projectId ? state.byNode : {};
    set({ projectId, byNode: { ...byNode, [nodeId]: documents } });
  },

  upsert: (projectId, document) => {
    const state = get();
    if (state.projectId !== projectId) return;
    const byNode: Record<string, StructureDocument[]> = {};
    for (const [nodeId, list] of Object.entries(state.byNode)) {
      byNode[nodeId] = list.filter((item) => item.id !== document.id || nodeId === document.nodeId);
    }
    const list = byNode[document.nodeId];
    if (list) {
      const index = list.findIndex((item) => item.id === document.id);
      byNode[document.nodeId] =
        index >= 0 ? list.map((item) => (item.id === document.id ? document : item)) : [...list, document].sort((a, b) => a.position - b.position);
    }
    set({ byNode });
  },

  remove: (projectId, documentId) => {
    const state = get();
    if (state.projectId !== projectId) return;
    const byNode: Record<string, StructureDocument[]> = {};
    for (const [nodeId, list] of Object.entries(state.byNode)) {
      byNode[nodeId] = list.filter((item) => item.id !== documentId);
    }
    set({ byNode });
  },

  invalidate: (projectId) => {
    const state = get();
    if (state.projectId !== projectId) return;
    // Les éléments affichés se relisent (voir `useNodeDocuments`).
    const nodes = Object.keys(state.byNode);
    set({ byNode: {} });
    for (const nodeId of nodes) void get().fetchNode(projectId, nodeId).catch(ignoreError);
  },

  startExternal: (edit) => set({ external: { ...get().external, [externalKey(edit.projectId, edit.documentId)]: edit } }),
  stopExternal: (projectId, documentId) => {
    const external = { ...get().external };
    delete external[externalKey(projectId, documentId)];
    set({ external });
  },
}));

/** Documents d'un élément du découpage (lus à la première demande). */
export function useNodeDocuments(
  projectId: string,
  nodeId: string,
): {
  documents: StructureDocument[] | null;
  reload: () => Promise<void>;
} {
  const documents = useDocumentStore((state) => (state.projectId === projectId ? (state.byNode[nodeId] ?? null) : null));
  const fetchNode = useDocumentStore((state) => state.fetchNode);

  useEffect(() => {
    if (documents === null) void fetchNode(projectId, nodeId).catch(ignoreError);
  }, [documents, fetchNode, projectId, nodeId]);

  return { documents, reload: () => fetchNode(projectId, nodeId) };
}

/** Lectures de listes de documents en parallèle. */
const LIST_BATCH = 8;

/**
 * Documents de plusieurs éléments (ceux qui en ont), relus quand un document
 * change. Sans passer par le store : une page peut en demander des centaines.
 */
export function useDocumentsOf(projectId: string, nodeIds: string[]): Map<string, StructureDocument[]> {
  const [documents, setDocuments] = useState(new Map<string, StructureDocument[]>());
  const changes = useDocumentStore((state) => state.byNode);
  const key = nodeIds.join();

  useEffect(() => {
    if (!key) return;
    let stale = false;
    const wanted = new Set(key.split(","));
    void (async () => {
      try {
        const counts = await api.countStructureDocuments(projectId);
        const ids = Object.keys(counts).filter((id) => counts[id] > 0 && wanted.has(id));
        const next = new Map<string, StructureDocument[]>();
        for (let start = 0; start < ids.length && !stale; start += LIST_BATCH) {
          const batch = ids.slice(start, start + LIST_BATCH);
          const lists = await Promise.all(batch.map((id) => api.listStructureDocuments(projectId, id)));
          batch.forEach((id, index) => next.set(id, lists[index]));
        }
        if (!stale) setDocuments(next);
      } catch (error) {
        if (!stale) toast({ message: errorText(error), tone: "error", key: "documents:list" });
      }
    })();
    return () => {
      stale = true;
    };
  }, [projectId, key, changes]);

  return documents;
}

// ----------------------------------------------------------------------------
// Contenu
// ----------------------------------------------------------------------------

/** Contenu d'un document (ou d'une version) sous forme de `Blob` typé. */
export async function loadDocumentBlob(projectId: string, document: Pick<StructureDocument, "id" | "mime">, versionId?: string): Promise<Blob> {
  const data = versionId ? await api.getDocumentVersionContent(projectId, versionId) : await api.getStructureDocumentContent(projectId, document.id);
  return new Blob([data], { type: document.mime });
}

/** Message d'erreur affichable. */
export function errorText(error: unknown): string {
  return sharedErrorText(error);
}

/**
 * Ouvre un document dans l'application associée à son type ; ses
 * modifications seront reprises dès qu'elles seront enregistrées.
 */
export async function openExternally(projectId: string, document: StructureDocument): Promise<boolean> {
  try {
    try {
      await api.openStructureDocumentExternally(projectId, document.id);
    } catch (error) {
      // Document arrivé avec un projet importé, ou format qui peut porter
      // des macros (.doc, .xls, .ppt, .rtf) : confirmation d'abord.
      const reason =
        error instanceof ApiError && error.key === "documents.confirmReceived"
          ? "received"
          : error instanceof ApiError && error.key === "documents.confirmActiveContent"
            ? "activeContent"
            : null;
      if (!reason) throw error;

      const t = translate;
      const confirmed = await askConfirm({
        title: t(`documents:${reason}.title`),
        description: t(`documents:${reason}.description`, { name: document.name }),
        confirmLabel: t(`documents:${reason}.confirm`),
        tone: "danger",
      });
      if (!confirmed) return false;

      await api.openStructureDocumentExternally(projectId, document.id, true);
    }
    useDocumentStore.getState().startExternal({ projectId, documentId: document.id, nodeId: document.nodeId, name: document.name });
    return true;
  } catch (error) {
    toast({ message: errorText(error), tone: "error" });
    return false;
  }
}

/**
 * Termine la modification ailleurs (dernière reprise, copie supprimée).
 * Si la reprise échoue, la copie est gardée par GANIS : le suivi continue
 * et l'auteur peut réessayer, l'enregistrer ailleurs ou l'abandonner.
 * Renvoie `true` quand le document n'est plus ouvert ailleurs.
 */
export async function finishExternal(projectId: string, documentId: string): Promise<boolean> {
  const t = translate;
  try {
    const updated = await api.closeStructureDocumentExternal(projectId, documentId);
    if (updated) {
      useDocumentStore.getState().upsert(projectId, updated);
      toast({ message: t("documents:external.synced", { name: updated.name }), tone: "success" });
    }
    useDocumentStore.getState().stopExternal(projectId, documentId);
    return true;
  } catch (error) {
    toast({ message: `${t("documents:external.keptCopy")} ${errorText(error)}`, tone: "error" });
    useDocumentStore.getState().stopExternal(projectId, documentId);
    window.dispatchEvent(new Event(PENDING_EXTERNAL_EVENT));
    return false;
  }
}

// Fin de session (déconnexion, autre compte) : plus rien de ce projet en mémoire.
onSessionEnd(() => useDocumentStore.setState(useDocumentStore.getInitialState(), true));

// Corbeille : documents (et ceux d'un élément du découpage restauré).
onTrashRestored((projectId, kind) => {
  if (kind === "document" || kind === "structureNode") useDocumentStore.getState().invalidate(projectId);
});
