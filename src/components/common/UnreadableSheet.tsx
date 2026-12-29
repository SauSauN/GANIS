import { useTranslation } from "react-i18next";
import { FileWarning } from "lucide-react";
import { VersionsButton } from "@/components/history/VersionsDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageShell, cardClass, cardContentClass, cardHeaderClass } from "@/components/workspace/views/PageShell";
import type { ComponentProps } from "react";

/**
 * À la place d'une fiche dont les champs sont illisibles (données abîmées) :
 * un formulaire vide ferait croire que tout est perdu et inviterait à écrire
 * par-dessus. Le moteur refuse de toute façon l'enregistrement
 * (`sheet_fields.rs`). Une version précédente la répare.
 */
export function UnreadableSheet({ projectId, kind, itemId, name }: Pick<ComponentProps<typeof VersionsButton>, "projectId" | "kind" | "itemId" | "name">) {
  const { t } = useTranslation("errors");

  return (
    <PageShell title={name}>
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <CardTitle className="flex items-center gap-2">
            <FileWarning className="size-5 text-destructive" aria-hidden="true" />
            {t("sheet.unreadableTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className={cardContentClass}>
          <p role="alert" className="text-sm leading-6">
            {t("sheet.unreadable")} {t("hints.sheet.unreadable")}
          </p>
          <VersionsButton projectId={projectId} kind={kind} itemId={itemId} name={name} />
        </CardContent>
      </Card>
    </PageShell>
  );
}
