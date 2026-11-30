import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetTabEmpty } from "@/components/common/SheetTabEmpty";
import { CollapsibleCard, useBareCards, useCollapsible } from "@/components/workspace/views/CollapsibleCard";
import { setFacts } from "@/lib/coherence/settings";
import { ITEM_GONE, PLACE_GONE } from "@/lib/coherence/rulesWorld";
import { factKey, type CoherenceTarget, type EntityFacts, type MomentRef } from "@/lib/coherence/types";
import { readYear, yearInText } from "@/lib/plot";
import { storyOrder } from "@/lib/relations";
import type { WorldModule } from "@/types";
import { Field } from "./Field";
import { IssueItem } from "./IssueItem";
import { useCoherenceAnalysis } from "./useCoherenceAnalysis";

type Analysis = ReturnType<typeof useCoherenceAnalysis>;
type Sheet = { kind: "character" | "location" | WorldModule; id: string };
type LooseT = (key: string, options?: Record<string, unknown>) => string;

const field = "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";

interface CoherenceFactsCardProps {
  projectId: string;
  target: Sheet;
  onOpenFeature: (featureId: string) => void;
}

/**
 * Carte « Cohérence » d'une fiche : les repères datés qui servent au moteur
 * (naissance et mort d'un personnage ; depuis quand un lieu ou un objet est
 * détruit, perdu… ; objet unique) et les points à vérifier qui concernent
 * cette fiche.
 */
export function CoherenceFactsCard({ projectId, target, onOpenFeature }: CoherenceFactsCardProps) {
  const { t } = useTranslation("coherence");
  const { t: tLoose } = useTranslation();
  const loose = tLoose as unknown as LooseT;
  const [open, setOpen] = useCollapsible(`ganis.sheet.coherence.${target.kind}.collapsed`);
  const analysis = useCoherenceAnalysis(projectId);
  const bare = useBareCards();
  const { settings, change, result, loading } = analysis;
  const key = factKey(target.kind, target.id);
  const facts: EntityFacts = settings.facts[key] ?? {};
  const update = (patch: Partial<EntityFacts>) => change((s) => setFacts(s, key, patch));

  const character = target.kind === "character" ? analysis.characters.find((c) => c.id === target.id) : undefined;
  const status =
    target.kind === "location"
      ? (analysis.locations.find((l) => l.id === target.id)?.status ?? "")
      : target.kind === "character"
        ? ""
        : (analysis.world[target.kind].find((e) => e.id === target.id)?.status ?? "");
  const statusLabel =
    target.kind === "location"
      ? loose(`locations:statuses.${status}`, { defaultValue: status })
      : loose(`world:${target.kind}.statuses.${status}`, { defaultValue: status });
  const gone = (target.kind === "location" && PLACE_GONE.has(status)) || (target.kind === "item" && ITEM_GONE.has(status));

  const self: CoherenceTarget = { kind: target.kind, id: target.id };
  const mine = (result?.active ?? []).filter((issue) => issue.targets.some((x) => x.kind === target.kind && x.id === target.id));
  const parsedBirth = character ? yearInText(character.fields.birthDate) : null;
  /** Rien à remplir pour cette fiche (ni dates, ni état, ni « unique ») et rien à signaler. */
  const empty = !loading && mine.length === 0 && target.kind !== "character" && target.kind !== "item" && !gone;

  // Sous-onglet du second affichage : le même cadre vide que les autres, sans bouton.
  if (bare && empty) return <SheetTabEmpty icon={ShieldCheck} text={t("facts.noIssues")} />;

  return (
    <CollapsibleCard open={open} onOpenChange={setOpen} icon={ShieldCheck} title={t("facts.title")} description={t("facts.description")} count={mine.length}>
      <div className="space-y-4">
        {target.kind === "character" && (
          <div className="space-y-4">
            <MomentPicker label={t("facts.birth")} value={facts.birth} analysis={analysis} onChange={(birth) => update({ birth })} />
            {!facts.birth && parsedBirth !== null && <p className="-mt-2 text-xs text-muted-foreground">{t("facts.birthFromText", { year: parsedBirth })}</p>}
            <MomentPicker label={t("facts.death")} value={facts.death} analysis={analysis} onChange={(death) => update({ death })} />
            <p className="text-xs text-muted-foreground">{t("facts.momentHint")}</p>
          </div>
        )}

        {gone && (
          <div className="space-y-1">
            <MomentPicker
              label={t("facts.statusSince", { status: statusLabel })}
              value={facts.statusSince}
              analysis={analysis}
              onChange={(statusSince) => update({ statusSince })}
            />
            <p className="text-xs text-muted-foreground">{t("facts.statusSinceHint", { status: statusLabel })}</p>
          </div>
        )}

        {target.kind === "item" && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(facts.unique)}
              onChange={(e) => update({ unique: e.target.checked || undefined })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              {t("facts.unique")}
              <span className="block text-xs text-muted-foreground">{t("facts.uniqueHint")}</span>
            </span>
          </label>
        )}

        {!loading && (
          <div className="space-y-2 border-t pt-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
              {mine.length ? t("facts.issues", { count: mine.length }) : t("facts.noIssues")}
            </p>
            {mine.length > 0 && (
              <ul className="space-y-2">
                {mine.slice(0, 8).map((issue) => (
                  <IssueItem key={issue.id} issue={issue} dismissed={false} analysis={analysis} onOpenFeature={onOpenFeature} self={self} compact />
                ))}
              </ul>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => onOpenFeature("plot.coherence")}>
              {t("facts.openAll")}
            </Button>
          </div>
        )}
      </div>
    </CollapsibleCard>
  );
}

interface MomentPickerProps {
  label: string;
  value: MomentRef | undefined;
  analysis: Analysis;
  onChange: (value: MomentRef | undefined) => void;
}

/** Moment de l'histoire : un événement de la trame, sinon une scène, sinon une année. */
function MomentPicker({ label, value, analysis, onChange }: MomentPickerProps) {
  const { t } = useTranslation("coherence");
  const { plot, structure, labelOf, snapshot } = analysis;
  const current: MomentRef = value ?? { eventId: null, nodeId: null, year: null };
  const [year, setYear] = useState(current.year === null ? "" : String(current.year));
  useEffect(() => setYear(current.year === null ? "" : String(current.year)), [current.year]);

  const emit = (patch: Partial<MomentRef>) => {
    const next = { ...current, ...patch };
    onChange(next.eventId || next.nodeId || next.year !== null ? next : undefined);
  };
  const commitYear = () => {
    const parsed = readYear(year.trim());
    if (parsed !== current.year) emit({ year: parsed });
    if (parsed === null) setYear("");
  };

  const events = plot?.events ?? [];
  const nodes = structure ? storyOrder(structure.nodes) : [];

  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_7rem]">
        <Field label={t("facts.event")}>
          {(id) => (
            <select id={id} value={current.eventId ?? ""} onChange={(e) => emit({ eventId: e.target.value || null })} className={field}>
              <option value="">{t("facts.none")}</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title.trim() || snapshot.untitled}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("facts.node")}>
          {(id) => (
            <select id={id} value={current.nodeId ?? ""} onChange={(e) => emit({ nodeId: e.target.value || null })} className={field}>
              <option value="">{t("facts.none")}</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {labelOf(n)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("facts.year")}>
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              value={year}
              placeholder={t("facts.yearPlaceholder")}
              onChange={(e) => setYear(e.target.value)}
              onBlur={commitYear}
              onKeyDown={(e) => e.key === "Enter" && commitYear()}
              className={field}
            />
          )}
        </Field>
      </div>
    </fieldset>
  );
}
