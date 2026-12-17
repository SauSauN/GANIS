import { Mark, mergeAttributes, type Editor } from "@tiptap/core";
import type { Mark as ProseMirrorMark } from "@tiptap/pm/model";

/**
 * Commentaire de relecture : une remarque posée sur un passage du texte
 * (« à revoir », « répétition ? »). Le passage est souligné ; la remarque
 * est gardée dans le texte lui-même (attribut), donc chiffrée avec lui, et
 * n'apparaît dans aucun export : les exports ne lisent que le texte.
 *
 * Ce n'est pas une note : rien n'est créé dans le module Notes. Un
 * commentaire « résolu » est retiré ; le texte, lui, n'est jamais touché.
 */

/** Longueur maximale d'une remarque. */
export const COMMENT_MAX_LENGTH = 2_000;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    reviewComment: {
      /** Commente la sélection. */
      setReviewComment: (attributes: { id: string; note: string }) => ReturnType;
      /** Change la remarque d'un commentaire (tous ses morceaux). */
      updateReviewComment: (id: string, note: string) => ReturnType;
      /** Retire un commentaire (le texte reste). */
      removeReviewComment: (id: string) => ReturnType;
    };
  }
}

export const ReviewComment = Mark.create({
  name: "reviewComment",
  // Ce qui est tapé juste après le passage n'est pas commenté.
  inclusive: false,
  // Deux commentaires peuvent se chevaucher.
  excludes: "",

  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-comment") ?? "",
        renderHTML: (attributes) => ({ "data-comment": attributes.id }),
      },
      note: {
        default: "",
        parseHTML: (element) => (element.getAttribute("data-comment-note") ?? "").slice(0, COMMENT_MAX_LENGTH),
        // La remarque au survol du passage.
        renderHTML: (attributes) => ({ "data-comment-note": attributes.note, title: attributes.note }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-comment]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "review-comment" }), 0];
  },

  addCommands() {
    // Morceaux du commentaire `id`, avec la marque exacte : la retirer ne
    // touche pas aux autres commentaires du même passage.
    const pieces = (state: Editor["state"], id: string) => {
      const out: Array<{ from: number; to: number; mark: ProseMirrorMark }> = [];
      state.doc.descendants((node, pos) => {
        if (!node.isText) return;
        const mark = node.marks.find((m) => m.type.name === this.name && m.attrs.id === id);
        if (mark) out.push({ from: pos, to: pos + node.nodeSize, mark });
      });
      return out;
    };

    return {
      setReviewComment:
        ({ id, note }) =>
        ({ commands, state }) =>
          !state.selection.empty && commands.setMark(this.name, { id, note: note.slice(0, COMMENT_MAX_LENGTH) }),

      updateReviewComment:
        (id, note) =>
        ({ tr, state, dispatch }) => {
          const list = pieces(state, id);
          if (!list.length) return false;
          const next = state.schema.marks[this.name].create({ id, note: note.slice(0, COMMENT_MAX_LENGTH) });
          for (const { from, to, mark } of list) {
            tr.removeMark(from, to, mark);
            tr.addMark(from, to, next);
          }
          if (dispatch) dispatch(tr);
          return true;
        },

      removeReviewComment:
        (id) =>
        ({ tr, state, dispatch }) => {
          const list = pieces(state, id);
          if (!list.length) return false;
          for (const { from, to, mark } of list) tr.removeMark(from, to, mark);
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

export interface ReviewCommentEntry {
  id: string;
  note: string;
  /** Passage commenté (texte). */
  excerpt: string;
  from: number;
  to: number;
}

/** Commentaires du document, dans l'ordre du texte. */
export function reviewComments(editor: Pick<Editor, "state">): ReviewCommentEntry[] {
  const byId = new Map<string, ReviewCommentEntry>();
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (mark.type.name !== "reviewComment") continue;
      const id = String(mark.attrs.id);
      const entry = byId.get(id);
      if (entry) {
        entry.excerpt += node.text ?? "";
        entry.to = pos + node.nodeSize;
      } else {
        byId.set(id, { id, note: String(mark.attrs.note ?? ""), excerpt: node.text ?? "", from: pos, to: pos + node.nodeSize });
      }
    }
  });
  return [...byId.values()].sort((a, b) => a.from - b.from);
}
