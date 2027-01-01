import { BackupList } from "@/components/project-settings/BackupList";
import { Card, CardContent } from "@/components/ui/card";
import { useReloadStore, WORKSPACE_RELOAD } from "@/stores/reloadStore";

/**
 * Centre de restauration, dans les paramètres du projet ouvert : ses copies
 * de sécurité, une copie immédiate, et le retour à l'une d'elles.
 */
export function BackupsSection({ projectId }: { projectId: string }) {
  return (
    <Card className="gap-0 border py-0 shadow-sm ring-0">
      <CardContent className="px-6 py-6">
        <BackupList
          projectId={projectId}
          opened
          // L'espace de travail est recréé : le projet est refermé (ses données
          // en mémoire oubliées) puis relu depuis la base restaurée.
          onRestored={() => useReloadStore.getState().bump(WORKSPACE_RELOAD)}
        />
      </CardContent>
    </Card>
  );
}
