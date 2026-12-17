// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { ReviewComment, reviewComments } from "@/components/notes/editor/ReviewComment";
import { htmlToBlocks } from "@/lib/novelExport";

let editor: Editor | null = null;
const make = (content: string) => (editor = new Editor({ extensions: [StarterKit, ReviewComment], content }));
afterEach(() => editor?.destroy());

describe("commentaires de relecture", () => {
  it("commente un passage, garde la remarque dans le texte et la relit", () => {
    const e = make("<p>Il pleuvait sur la ville.</p>");
    e.chain().setTextSelection({ from: 4, to: 12 }).setReviewComment({ id: "c1", note: "Cliché ?" }).run();
    expect(reviewComments(e)).toEqual([{ id: "c1", note: "Cliché ?", excerpt: "pleuvait", from: 4, to: 12 }]);
    const html = e.getHTML();
    expect(html).toContain('data-comment="c1"');
    // Relu depuis le HTML enregistré : le commentaire revient.
    const again = make(html);
    expect(reviewComments(again).map((c) => c.note)).toEqual(["Cliché ?"]);
  });

  it("modifie et retire un commentaire sans toucher au texte ni aux autres", () => {
    const e = make("<p>Il pleuvait sur la ville.</p>");
    e.chain().setTextSelection({ from: 1, to: 12 }).setReviewComment({ id: "a", note: "A" }).run();
    e.chain().setTextSelection({ from: 4, to: 21 }).setReviewComment({ id: "b", note: "B" }).run();
    expect(reviewComments(e).map((c) => [c.id, c.excerpt])).toEqual([
      ["a", "Il pleuvait"],
      ["b", "pleuvait sur la v"],
    ]);
    e.commands.updateReviewComment("a", "A2");
    expect(reviewComments(e).map((c) => c.note)).toEqual(["A2", "B"]);
    e.commands.removeReviewComment("a");
    expect(reviewComments(e).map((c) => [c.id, c.excerpt])).toEqual([["b", "pleuvait sur la v"]]);
    expect(e.getText()).toBe("Il pleuvait sur la ville.");
  });

  it("n'apparaît pas dans les exports", () => {
    const blocks = htmlToBlocks('<p>Il <span data-comment="c1" data-comment-note="Secret">pleuvait</span>.</p>');
    expect(JSON.stringify(blocks)).not.toContain("Secret");
    expect(JSON.stringify(blocks)).toContain("pleuvait");
  });
});
