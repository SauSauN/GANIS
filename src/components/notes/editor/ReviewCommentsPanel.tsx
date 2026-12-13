import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { Check, Crosshair, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMMENT_MAX_LENGTH, reviewComments } from "@/components/notes/editor/ReviewComment";
import { newId } from "@/lib/plotTypes";

interface ReviewCommentsPanelProps {
  editor: Editor;
  /** Passage à commenter (choisi au clic droit) ; `null` : aucun. */
  draft: { from: number; to: number } | null;
  onDraftDone: () => void;
}

const areaClass =
  "w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-50";

/**
 * Commentaires de relecture, sous le texte : le passage, la remarque
 * (modifiable), « Voir » pour sélectionner le passage, « Résolu » pour
 * retirer le commentaire. Rien n'est montré tant qu'il n'y en a aucun.
 */
export function ReviewCommentsPanel({ editor, draft, onDraftDone }: ReviewCommentsPanelProps) {
  const { t } = useTranslation("notes");
  const comments = useEditorState({ editor, selector: ({ editor: current }) => (current ? reviewComments(current) : []), equalityFn: sameComments });
  const [note, setNote] = useState("");
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const editable = editor.isEditable;

  useEffect(() => {
    if (!draft) return;
    setNote("");
    draftRef.current?.focus();
  }, [draft]);

  if (comments.length === 0 && !draft) return null;

  function add() {
    if (!draft || !note.trim()) return;
    editor.chain().setTextSelection(draft).setReviewComment({ id: newId(), note: note.trim() }).setTextSelection(draft.to).run();
    setNote("");
    onDraftDone();
  }

  function show(from: number, to: number) {
    editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
  }

  const excerptOf = (from: number, to: number) => editor.state.doc.textBetween(from, to, " ");

  return (
    <section aria-label={t("comments.title")} className="border-t px-6 py-4 sm:px-10">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <MessageSquareText className="size-4 text-muted-foreground" aria-hidden="true" />
        {t("comments.title")}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{comments.length}</span>
      </h3>
      <ul className="space-y-2">
        {comments.map((comment) => (
          <li key={comment.id} className="rounded-lg border bg-background/60 p-2">
            <p className="mb-1 line-clamp-2 border-l-2 border-warning pl-2 text-xs text-muted-foreground italic">{comment.excerpt}</p>
            <CommentNote
              value={comment.note}
              disabled={!editable}
              label={t("comments.note")}
              placeholder={t("comments.placeholder")}
              onCommit={(value) => value !== comment.note && editor.commands.updateReviewComment(comment.id, value)}
            />
            <div className="mt-1 flex justify-end gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => show(comment.from, comment.to)}>
                <Crosshair />
                {t("comments.show")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!editable}
                title={t("comments.resolveHint")}
                onClick={() => editor.chain().focus().removeReviewComment(comment.id).run()}
              >
                <Check />
                {t("comments.resolve")}
              </Button>
            </div>
          </li>
        ))}
        {draft && (
          <li className="rounded-lg border border-primary/40 bg-background/60 p-2">
            <p className="mb-1 line-clamp-2 border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">{excerptOf(draft.from, draft.to)}</p>
            <textarea
              ref={draftRef}
              rows={2}
              maxLength={COMMENT_MAX_LENGTH}
              value={note}
              aria-label={t("comments.note")}
              placeholder={t("comments.placeholder")}
              className={areaClass}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) add();
                if (event.key === "Escape") onDraftDone();
              }}
            />
            <div className="mt-1 flex justify-end gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={onDraftDone}>
                {t("comments.cancel")}
              </Button>
              <Button type="button" size="sm" disabled={!note.trim()} onClick={add}>
                {t("comments.add")}
              </Button>
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}

/** Remarque modifiable, enregistrée en quittant le champ. */
function CommentNote({
  value,
  disabled,
  label,
  placeholder,
  onCommit,
}: {
  value: string;
  disabled: boolean;
  label: string;
  placeholder: string;
  onCommit: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <textarea
      rows={Math.min(4, Math.max(1, text.split("\n").length))}
      maxLength={COMMENT_MAX_LENGTH}
      value={text}
      disabled={disabled}
      aria-label={label}
      placeholder={placeholder}
      className={areaClass}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => text.trim() && onCommit(text.trim())}
    />
  );
}

function sameComments(a: ReturnType<typeof reviewComments>, b: ReturnType<typeof reviewComments> | null): boolean {
  return (
    b !== null &&
    a.length === b.length &&
    a.every((x, i) => x.id === b[i].id && x.note === b[i].note && x.excerpt === b[i].excerpt && x.from === b[i].from && x.to === b[i].to)
  );
}
