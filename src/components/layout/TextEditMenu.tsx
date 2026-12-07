import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ClipboardPaste, Copy, Redo2, Scissors, TextSelect, Undo2 } from "lucide-react";
import { ContextMenu } from "@/components/common/ContextMenu";
import { isEditable, runEditAction, type EditAction } from "@/lib/editCommands";
import { toast } from "@/stores/toastStore";

interface Opened {
  x: number;
  y: number;
  /** Du texte est sélectionné (couper, copier). */
  selection: boolean;
}

/** Vrai si le champ a du texte sélectionné. */
function hasSelection(field: HTMLElement): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    try {
      return field.selectionStart !== null && field.selectionStart !== field.selectionEnd;
    } catch {
      return false; // champ sans sélection (nombre…)
    }
  }
  const selection = window.getSelection();
  return !!selection && !selection.isCollapsed && field.contains(selection.anchorNode);
}

/**
 * Clic droit dans un champ de saisie : le menu d'édition de GANIS
 * (annuler, rétablir, couper, copier, coller, tout sélectionner) à la place
 * du menu du navigateur (Émoji, Sens de l'écriture, Inspecter…).
 *
 * Les menus propres à un champ (mot mal orthographié, note…) passent avant :
 * ils appellent `preventDefault` et celui-ci ne s'ouvre pas.
 */
export function TextEditMenu() {
  const { t } = useTranslation("menus");
  const [opened, setOpened] = useState<Opened | null>(null);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const field = (event.target as Element | null)?.closest?.("input, textarea, [contenteditable]") ?? null;
      if (!isEditable(field)) return;
      event.preventDefault();
      field.focus({ preventScroll: true });
      setOpened({ x: event.clientX, y: event.clientY, selection: hasSelection(field) });
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  if (!opened) return null;

  function edit(action: EditAction) {
    void runEditAction(action).then((done) => {
      if (!done && action === "paste") toast({ message: t("edit.pasteEmpty") });
    });
  }

  return (
    <ContextMenu
      label={t("menus.edit")}
      x={opened.x}
      y={opened.y}
      onDismiss={() => setOpened(null)}
      items={[
        { id: "undo", label: t("edit.undo"), icon: Undo2, hint: "Ctrl+Z", run: () => edit("undo") },
        { id: "redo", label: t("edit.redo"), icon: Redo2, hint: "Ctrl+Y", run: () => edit("redo") },
        { id: "cut", label: t("edit.cut"), icon: Scissors, hint: "Ctrl+X", separated: true, disabled: !opened.selection, run: () => edit("cut") },
        { id: "copy", label: t("edit.copy"), icon: Copy, hint: "Ctrl+C", disabled: !opened.selection, run: () => edit("copy") },
        { id: "paste", label: t("edit.paste"), icon: ClipboardPaste, hint: "Ctrl+V", run: () => edit("paste") },
        { id: "selectAll", label: t("edit.selectAll"), icon: TextSelect, hint: "Ctrl+A", separated: true, run: () => edit("selectAll") },
      ]}
    />
  );
}
