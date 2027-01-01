import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { PackageOpen } from "lucide-react";
import type { PackageInfo } from "@/lib/ganixpkg";

const DATE_LOCALES = { fr, en: enUS } as const;

/** Nom, auteur, date et origine d'un paquet `.ganixpkg` ouvert. */
export function PackageIdentity({ info }: { info: PackageInfo }) {
  const { t, i18n } = useTranslation("projects");
  const language = i18n.resolvedLanguage === "en" ? "en" : "fr";
  const date = new Date(info.createdAt);
  const createdAt = Number.isNaN(date.getTime()) ? info.createdAt : format(date, "d MMM yyyy", { locale: DATE_LOCALES[language] });
  const sourceType = info.sourceProjectType;

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <PackageOpen className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {info.name}
          {info.author && <span className="font-normal text-muted-foreground"> · {t("ganixpkg.import.by", { author: info.author })}</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("ganixpkg.import.createdAt", { date: createdAt, app: info.createdWith })}
          {sourceType && ` · ${t("ganixpkg.import.from", { type: t(`types.${sourceType}`, { defaultValue: sourceType }) })}`}
        </p>
        {info.description && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{info.description}</p>}
      </div>
    </div>
  );
}
