import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { errorText, externalKey, PENDING_EXTERNAL_EVENT, useDocumentStore } from "@/lib/documents";
import { useAuthStore } from "@/stores/authStore";
import { askConfirm } from "@/stores/confirmStore";
import { toast } from "@/stores/toastStore";
import type { PendingExternalDocument } from "@/types";

/**
 * Modifications faites dans une autre application (Word, Acrobat…) qui
 * n'ont pas pu être reprises dans leur projet : document devenu trop lourd,
 * arrêt brutal, projet indisponible… GANIS les a gardées (chiffrées avec la
 * clé du compte à la fin de la session) ; leur propriétaire choisit ici de
 * les reprendre, de les enregistrer ailleurs ou de les abandonner.
 *
 * Vérifié à la connexion (ou à l'arrivée dans l'espace public) et après un
 * échec de reprise.
 */
export function PendingExternalDocuments() {
  const { t } = useTranslation("documents");
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [pending, setPending] = useState<PendingExternalDocument[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await api.listPendingExternalDocuments();
      // Documents encore suivis dans cette session : pas « en attente ».
      const external = useDocumentStore.getState().external;
      setPending(list.filter((item) => !external[externalKey(item.projectId, item.documentId)]));
      setDismissed(false);
    } catch {
      /* vérification de confort : réessayée à la prochaine connexion */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [userId, refresh]);

  useEffect(() => {
    const onRequest = () => void refresh();
    window.addEventListener(PENDING_EXTERNAL_EVENT, onRequest);
    return () => window.removeEventListener(PENDING_EXTERNAL_EVENT, onRequest);
  }, [refresh]);

  if (dismissed || pending.length === 0) return null;

  const keyOf = (item: PendingExternalDocument) => externalKey(item.projectId, item.documentId);
  const drop = (item: PendingExternalDocument) =>
    setPending((list) => list.filter((other) => keyOf(other) !== keyOf(item)));

  async function run(item: PendingExternalDocument, action: () => Promise<void>) {
    setBusy(keyOf(item));
    try {
      await action();
    } catch (error) {
      toast({ message: errorText(error), tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  const recover = (item: PendingExternalDocument) =>
    run(item, async () => {
      const document = await api.recoverExternalDocument(item.projectId, item.documentId);
      useDocumentStore.getState().upsert(item.projectId, document);
      drop(item);
      toast({ message: t("pending.recovered", { name: document.name }), tone: "success" });
    });

  const saveAs = (item: PendingExternalDocument) =>
    run(item, async () => {
      if (await api.saveExternalDocumentAs(item.projectId, item.documentId, t("pending.saveAsTitle"))) {
        toast({ message: t("pending.saved", { name: item.fileName }), tone: "success" });
      }
    });

  const discard = (item: PendingExternalDocument) =>
    run(item, async () => {
      const confirmed = await askConfirm({
        title: t("pending.discard"),
        description: t("pending.discardConfirm", { name: item.fileName }),
        confirmLabel: t("pending.discard"),
        tone: "danger",
      });
      if (!confirmed) return;
      await api.discardExternalDocument(item.projectId, item.documentId);
      drop(item);
    });

  return (
    <Dialog open onOpenChange={(open) => !open && setDismissed(true)} className="max-w-xl">
      <DialogHeader>
        <DialogTitle>{t("pending.title")}</DialogTitle>
        <DialogDescription>{t("pending.description")}</DialogDescription>
      </DialogHeader>

      <ul className="mt-4 space-y-2">
        {pending.map((item) => {
          const disabled = busy !== null;
          return (
            <li key={keyOf(item)} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
              <span className="min-w-0 flex-1 truncate font-medium" title={item.fileName}>
                {item.fileName}
              </span>
              <Button size="sm" disabled={disabled} onClick={() => void recover(item)}>
                <RotateCcw />
                {t("pending.recover")}
              </Button>
              <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void saveAs(item)}>
                <Download />
                {t("pending.saveAs")}
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => void discard(item)}>
                <Trash2 />
                {t("pending.discard")}
              </Button>
            </li>
          );
        })}
      </ul>

      <DialogFooter className="mt-5">
        <Button variant="ghost" onClick={() => setDismissed(true)}>
          {t("pending.later")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
