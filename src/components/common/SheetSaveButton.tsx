import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Save } from "lucide-react";
import { IconSwap } from "@/components/common/IconSwap";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { useInspectorSlot } from "@/components/ui/inspectorSlot";

/**
 * « Enregistrer » d'une fiche. Dans l'inspecteur, il enregistre aussi
 * l'action qui y est ouverte (nouvelle relation…) : elle n'a pas ses
 * propres boutons. Les modifications de la fiche sont enregistrées en même
 * temps, s'il y en a.
 */
export function SheetSaveButton({ dirty, saving, asForm = true, onSave }: { dirty: boolean; saving: boolean; asForm?: boolean; onSave?: () => void }) {
  const { t } = useTranslation("common");
  const pending = useInspectorSlot()?.pending ?? null;
  const busy = saving || Boolean(pending?.busy);

  function click(event: MouseEvent<HTMLButtonElement>) {
    if (!pending) {
      if (!asForm) onSave?.();
      return;
    }
    event.preventDefault();
    pending.save();
    if (!dirty) return;
    if (asForm) event.currentTarget.form?.requestSubmit();
    else onSave?.();
  }

  return (
    <>
      <Button type={asForm ? "submit" : "button"} disabled={(!dirty && !pending) || busy} onClick={click}>
        <IconSwap state={busy}>{busy ? <LoadingDots /> : <Save />}</IconSwap>
        {t("actions.save")}
      </Button>
      {/* Boutons de l'action ouverte dans l'inspecteur (« Rompre »…), à côté d'« Enregistrer ». */}
      {pending?.extra}
    </>
  );
}
