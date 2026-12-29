import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { draftFromScript, draftSignature, inputFromDraft, type PageDraft } from "@/lib/manga";
import { notifyMangaScriptChanged, onMangaScriptChanged } from "@/lib/mangaEvents";
import type { PageScript } from "@/types";

/** Le brouillon, avec les identifiants déjà enregistrés de ses cases et de ses textes. */
function withIds(draft: PageDraft, ids: Map<string, string>): PageDraft {
  return {
    ...draft,
    panels: draft.panels.map((panel) => ({
      ...panel,
      id: panel.id ?? ids.get(panel.key),
      texts: panel.texts.map((text) => ({ ...text, id: text.id ?? ids.get(text.key) })),
    })),
  };
}

/**
 * Scénario d'une page en cours d'édition : version enregistrée, brouillon,
 * enregistrement. Après un enregistrement, les identifiants des nouvelles
 * cases et des nouveaux textes sont reportés dans le brouillon, même si
 * l'auteur a continué d'écrire pendant ce temps.
 *
 * Un seul envoi à la fois : une case pas encore créée part sans identifiant,
 * et deux envois ensemble la créeraient deux fois (la première irait à la
 * corbeille). Le suivant attend donc de connaître les identifiants.
 */
export function usePageScript(projectId: string, pageId: string, enabled: boolean) {
  const [saved, setSaved] = useState<PageScript | null>(null);
  const [draft, setDraft] = useState<PageDraft | null>(null);
  const [failed, setFailed] = useState(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const savedSignature = useMemo(() => (saved ? draftSignature(draftFromScript(saved)) : null), [saved]);
  const signature = useMemo(() => (draft ? draftSignature(draft) : null), [draft]);
  const dirty = saved !== null && draft !== null && signature !== savedSignature;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  /** Dernier envoi demandé, tant qu'il n'est pas terminé. */
  const pending = useRef<{ signature: string; result: Promise<PageScript> } | null>(null);
  /** Identifiants enregistrés des cases et des textes créés ici, par clé locale. */
  const ids = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    try {
      const script = await api.getPageScript(projectId, pageId);
      setSaved(script);
      setDraft(draftFromScript(script));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [projectId, pageId]);

  useEffect(() => {
    if (!enabled) return;
    setSaved(null);
    setDraft(null);
    void load();
    // Case déplacée ou restaurée ailleurs : relue si rien n'est en cours ici.
    return onMangaScriptChanged(projectId, () => {
      if (!dirtyRef.current) void load();
    });
  }, [enabled, load, projectId]);

  /** Enregistre le brouillon ; renvoie le scénario enregistré (ou `null`). */
  const save = useCallback(
    async (pageLabel: string): Promise<PageScript | null> => {
      const sent = draftRef.current;
      if (!sent) return null;
      const before = pending.current;
      const sentSignature = draftSignature(sent);
      // La même page est déjà en route : rien de plus à envoyer.
      if (before?.signature === sentSignature) return before.result;

      const send = async () => {
        // Un envoi refusé a déjà prévenu son auteur ; celui-ci part quand même.
        await before?.result.catch(() => undefined);
        const result = await api.savePageScript(projectId, pageId, inputFromDraft(withIds(sent, ids.current), pageLabel));
        // Clés locales → identifiants enregistrés (même ordre que l'envoi).
        sent.panels.forEach((panel, i) => {
          const stored = result.panels[i];
          if (!stored) return;
          ids.current.set(panel.key, stored.id);
          panel.texts.forEach((text, j) => stored.texts[j] && ids.current.set(text.key, stored.texts[j].id));
        });
        setSaved(result);
        setDraft((current) => current && withIds(current, ids.current));
        notifyMangaScriptChanged(projectId);
        return result;
      };
      const request = { signature: sentSignature, result: send() };
      pending.current = request;
      try {
        return await request.result;
      } finally {
        if (pending.current === request) pending.current = null;
      }
    },
    [projectId, pageId],
  );

  return { saved, draft, setDraft, dirty, failed, signature, save, reload: load };
}
