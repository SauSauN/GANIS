import type { PackageContent, PackageSectionId } from "@/lib/ganixpkg";
import { translate } from "@/i18n/loose";

/**
 * Nom d'une partie (« Fiches des personnages »). Les clés de traduction
 * s'écrivent « sheet-character » : i18next lit « : » comme la fin d'un
 * espace de noms et n'afficherait que « character ».
 */
export function sectionLabel(section: PackageSectionId): string {
  return translate(`projects:ganixpkg.sections.${section.replace(":", "-")}`);
}

/** Partie qui remplace le réglage du projet (sinon : elle s'y ajoute). */
export function sectionReplaces(section: PackageSectionId, content: PackageContent): boolean {
  if (section === "structure" || section === "manga") return true;
  if (section.startsWith("sheet:")) {
    const sheet = content.sheets.find((s) => `sheet:${s.module}` === section);
    return Boolean(sheet?.detailLevel || sheet?.display);
  }
  return false;
}

/** Résumé d'une partie du paquet (« 3 listes personnalisées, niveau complet… »). */
export function sectionSummary(section: PackageSectionId, content: PackageContent): string {
  const t = translate;
  const s = (key: string, options?: Record<string, unknown>) => t(`projects:ganixpkg.summary.${key}`, options);

  if (section === "structure" && content.structure) {
    const { levels, template, autoNumbering } = content.structure;
    const parts = [levels ? levels.map((level) => level.one).join(" › ") : s("template", { name: t(`structure:templates.${template}.name`) })];
    if (autoNumbering) parts.push(s("autoNumbering"));
    return parts.join(", ");
  }

  if (section.startsWith("sheet:")) {
    const sheet = content.sheets.find((item) => `sheet:${item.module}` === section);
    if (!sheet) return "";
    const parts: string[] = [];
    if (sheet.enabled) parts.push(s("enabled"));
    if (sheet.detailLevel) parts.push(s("detail", { level: s(`levelsNames.${sheet.detailLevel}`) }));
    if (sheet.powersEnabled) parts.push(s("powers"));
    if (sheet.lists.length > 0) parts.push(s("lists", { count: sheet.lists.length }));
    if (sheet.customTypes.length > 0) parts.push(s("types", { count: sheet.customTypes.length }));
    if (sheet.categories.length > 0) parts.push(s("categories", { count: sheet.categories.length }));
    if (sheet.display) parts.push(s("display"));
    return parts.length > 0 ? parts.join(", ") : s("defaults");
  }

  if (section === "glossary") return s("terms", { count: content.glossary.length });
  if (section === "coherence") return s("rules", { count: content.coherence?.disabledRules.length ?? 0 });
  if (section === "manga" && content.manga) {
    return s("manga", { panel: content.manga.panelWordsMax ?? s("none"), page: content.manga.pageWordsMax ?? s("none") });
  }
  return "";
}
