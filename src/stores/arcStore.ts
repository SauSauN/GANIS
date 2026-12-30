import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api";
import { normalizeArc, type CharacterArcData } from "@/lib/arcs";
import i18n from "@/i18n";
import { fullName } from "@/lib/characters";
import { errorText } from "@/lib/errors";
import { createSaveQueue } from "@/lib/saveQueue";
import { readStoredDocument } from "@/lib/storedDocument";
import { onSessionEnd } from "@/lib/sessionCache";
import { useCharacterStore } from "@/stores/characterStore";
import { readStored, writeStored } from "@/lib/storage";
import { createReader } from "@/stores/helpers";

/*
 * Arcs des personnages du projet ouvert (voir `lib/arcs.ts`). Chaque
 * modification est enregistrée 600 ms après le dernier geste, personnage
 * par personnage ; `flush` envoie tout de suite ce qui attend. Un texte
 * n'est oublié qu'une fois écrit (voir `lib/saveQueue.ts`).
 */

const SAVE_DELAY = 600;

interface ArcState {
  projectId: string | null;
  arcs: Record<string, CharacterArcData>;
  /** Personnages dont l'arc enregistré est illisible : signalés, jamais réécrits. */
  unreadable: string[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  /** Personnage affiché dans l'onglet Arcs (choisi dans le panneau du module Personnages). */
  selectedCharacterId: string | null;
  selectCharacter: (characterId: string) => void;
  load: (projectId: string) => Promise<void>;
  update: (projectId: string, characterId: string, fn: (arc: CharacterArcData) => void) => void;
  /** Écrit tout de suite ce qui attend ; `false` si une écriture a échoué. */
  flush: () => Promise<boolean>;
}

const SELECTED_KEY = "ganis.arcs.character";

function savedCharacter(): string | null {
  try {
    return readStored(SELECTED_KEY);
  } catch {
    return null;
  }
}
/** Écritures finies : une lecture commencée avant l'une d'elles est refaite. */
let written = 0;
const reader = createReader(() => [written]);

/** Arcs modifiés pas encore écrits : un par personnage. */
const queue = createSaveQueue<CharacterArcData>({
  prefix: "arc",
  delay: SAVE_DELAY,
  write: async (projectId, characterId, arc) => {
    await api.saveCharacterArc(projectId, characterId, JSON.stringify(arc));
    written++;
  },
  failed: (error) => errorText(error, "characters:arcs.saveFailed"),
});

/** Nom affiché si la fermeture de GANIS doit poser la question. */
function arcLabel(characterId: string): string {
  const character = useCharacterStore.getState().characters.find((item) => item.id === characterId);
  const name = character ? fullName(character) : "";
  return name ? i18n.t("unsaved:items.arcOf", { name }) : i18n.t("unsaved:items.arc");
}

export const useArcStore = create<ArcState>((set, get) => ({
  projectId: null,
  arcs: {},
  unreadable: [],
  loaded: false,
  loading: false,
  error: null,
  selectedCharacterId: savedCharacter(),

  selectCharacter: (characterId) => {
    set({ selectedCharacterId: characterId });
    try {
      writeStored(SELECTED_KEY, characterId);
    } catch {
      // Sans stockage : le choix vaut pour cette séance.
    }
  },

  load: async (projectId) => {
    const state = get();
    if (state.projectId === projectId && (state.loaded || state.loading)) return;
    await get().flush();
    set({ projectId, arcs: {}, unreadable: [], loaded: false, loading: true, error: null });
    await reader.read(
      () => api.listCharacterArcs(projectId),
      (rows) => {
        const arcs: Record<string, CharacterArcData> = {};
        const unreadable: string[] = [];
        for (const row of rows) {
          const raw = readStoredDocument(row.data);
          if (raw) arcs[row.characterId] = normalizeArc(raw);
          else unreadable.push(row.characterId);
        }
        // Ce qui n'a pas encore pu être écrit l'emporte sur la version lue.
        for (const [characterId, arc] of queue.waitingIn(projectId)) arcs[characterId] = structuredClone(arc);
        set({ arcs, unreadable: unreadable.filter((characterId) => !arcs[characterId]), loaded: true, loading: false });
      },
      (error) => {
        set({ loading: false, error: errorText(error, "characters:arcs.loadFailed") });
      },
    );
  },

  update: (projectId, characterId, fn) => {
    const state = get();
    // Arc illisible ou pas encore lu : jamais remplacé par un arc vide.
    if (state.projectId !== projectId || !state.loaded || state.unreadable.includes(characterId)) return;
    const current = state.arcs[characterId] ?? normalizeArc({});
    const draft = structuredClone(current);
    fn(draft);
    set({ arcs: { ...state.arcs, [characterId]: draft } });

    queue.push(projectId, characterId, draft, arcLabel(characterId));
  },

  flush: () => queue.flush(),
}));

// Fin de session : plus rien de ce projet en mémoire.
onSessionEnd(() => {
  reader.cancel();
  useArcStore.setState(useArcStore.getInitialState(), true);
});

/** Arcs du projet, chargés au premier besoin. */
export function useProjectArcs(projectId: string) {
  const arcs = useArcStore((s) => (s.projectId === projectId ? s.arcs : null));
  const unreadable = useArcStore((s) => (s.projectId === projectId ? s.unreadable : NONE));
  const loaded = useArcStore((s) => s.projectId === projectId && s.loaded);
  const error = useArcStore((s) => (s.projectId === projectId ? s.error : null));
  const load = useArcStore((s) => s.load);

  useEffect(() => {
    void load(projectId);
  }, [load, projectId]);

  // En quittant la vue : ce qui attend est envoyé tout de suite.
  useEffect(() => () => void useArcStore.getState().flush(), []);

  return { arcs: arcs ?? {}, unreadable, loaded, error };
}

const NONE: string[] = [];

/** Personnage affiché dans l'onglet Arcs : celui qui a été choisi, sinon le premier. */
export function arcCharacterOf<T extends { id: string }>(characters: T[], selectedId: string | null): T | undefined {
  return characters.find((c) => c.id === selectedId) ?? characters[0];
}
