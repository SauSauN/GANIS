import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Scale, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fullName } from "@/lib/characters";
import { cleanUniverseRule, deleteUniverseRule, saveUniverseRule } from "@/lib/coherence/settings";
import { UNIVERSE_RULE_KINDS, type UniverseRule, type UniverseRuleKind } from "@/lib/coherence/types";
import { newId } from "@/lib/plot";
import { storyOrder } from "@/lib/relations";
import { cn } from "@/lib/utils";
import { Field } from "./Field";
import type { useCoherenceAnalysis } from "./useCoherenceAnalysis";
import { moveKey, useMoveAnimation } from "@/components/common/useMoveAnimation";

type Analysis = ReturnType<typeof useCoherenceAnalysis>;

/** Champs du formulaire : même hauteur que ses boutons (et que « Ajouter une règle »). */
const field = "h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";

/** Brouillon d'une règle : tous les champs possibles, remplis au fil du formulaire. */
type Draft = { id: string; kind: UniverseRuleKind; note: string } & Partial<Record<string, string>>;

const blank = (kind: UniverseRuleKind = "onlyGroup"): Draft => ({ id: newId(), kind, note: "", subjectKind: "magic", groupKind: "faction" });

/**
 * Règles de l'univers : les lois du monde, posées avec des listes (voir
 * `UniverseRule`). Le moteur signale chaque scène ou événement qui les
 * enfreint (famille « Règles de l'univers »).
 */
export function UniverseRulesCard({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation("coherence");
  const tAny = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const { settings, change, characters, locations, world, plot, structure, labelOf, snapshot } = analysis;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState(false);

  const untitled = snapshot.untitled;
  const nameIn = (list: Array<{ id: string; name: string }>, id: string | undefined) => list.find((x) => x.id === id)?.name || untitled;
  const characterName = (id: string | undefined) => {
    const c = characters.find((x) => x.id === id);
    return c ? fullName(c) || untitled : untitled;
  };
  const nodes = structure ? storyOrder(structure.nodes) : [];
  const eras = plot?.eras ?? [];

  const summary = (rule: UniverseRule) => {
    switch (rule.kind) {
      case "onlyGroup":
        return t("universe.kinds.onlyGroup.summary", {
          subject: nameIn(world[rule.subjectKind], rule.subjectId),
          group: nameIn(world[rule.groupKind], rule.groupId),
        });
      case "forbiddenPlace":
        return t("universe.kinds.forbiddenPlace.summary", { magic: nameIn(world.magic, rule.magicId), place: nameIn(locations, rule.locationId) });
      case "forbiddenEra":
        return t("universe.kinds.forbiddenEra.summary", {
          magic: nameIn(world.magic, rule.magicId),
          era: eras.find((e) => e.id === rule.eraId)?.name || untitled,
        });
      case "cost":
        return t("universe.kinds.cost.summary", { magic: nameIn(world.magic, rule.magicId), cost: rule.cost || "—" });
      case "noEntryBefore": {
        const node = structure?.nodes.find((n) => n.id === rule.nodeId);
        return t("universe.kinds.noEntryBefore.summary", {
          name: characterName(rule.characterId),
          place: nameIn(locations, rule.locationId),
          scene: node ? labelOf(node) : untitled,
        });
      }
    }
  };

  const set = (patch: Partial<Draft>) => {
    setError(false);
    setDraft((d) => (d ? ({ ...d, ...patch } as Draft) : d));
  };

  const submit = () => {
    if (!draft) return;
    const rule = cleanUniverseRule(draft);
    if (!rule) {
      setError(true);
      return;
    }
    change((s) => saveUniverseRule(s, rule));
    setDraft(null);
  };

  const pick = (label: string, key: string, options: Array<{ id: string; name: string }>) => (
    <Field key={key} label={label}>
      {(id) => (
        <select id={id} value={draft?.[key] ?? ""} onChange={(e) => set({ [key]: e.target.value })} className={field}>
          <option value="">—</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name || untitled}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  const characterOptions = characters.map((c) => ({ id: c.id, name: fullName(c) }));
  const nodeOptions = nodes.map((n) => ({ id: n.id, name: labelOf(n) }));

  const form = draft && (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("universe.kind")}>
          {(id) => (
            <select
              id={id}
              value={draft.kind}
              onChange={(e) => setDraft({ ...blank(e.target.value as UniverseRuleKind), id: draft.id, note: draft.note })}
              className={field}
            >
              {UNIVERSE_RULE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {tAny(`universe.kinds.${kind}.label`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {draft.kind === "onlyGroup" && (
          <>
            <Field label={t("universe.fields.subjectKind")}>
              {(id) => (
                <select id={id} value={draft.subjectKind} onChange={(e) => set({ subjectKind: e.target.value, subjectId: "" })} className={field}>
                  <option value="magic">{t("universe.subjectKinds.magic")}</option>
                  <option value="item">{t("universe.subjectKinds.item")}</option>
                </select>
              )}
            </Field>
            {pick(t("universe.fields.subject"), "subjectId", world[draft.subjectKind === "item" ? "item" : "magic"])}
            <Field label={t("universe.fields.groupKind")}>
              {(id) => (
                <select id={id} value={draft.groupKind} onChange={(e) => set({ groupKind: e.target.value, groupId: "" })} className={field}>
                  <option value="faction">{t("universe.groupKinds.faction")}</option>
                  <option value="people">{t("universe.groupKinds.people")}</option>
                </select>
              )}
            </Field>
            {pick(t("universe.fields.group"), "groupId", world[draft.groupKind === "people" ? "people" : "faction"])}
          </>
        )}
        {(draft.kind === "forbiddenPlace" || draft.kind === "forbiddenEra" || draft.kind === "cost") &&
          pick(t("universe.fields.magic"), "magicId", world.magic)}
        {draft.kind === "forbiddenPlace" && pick(t("universe.fields.location"), "locationId", locations)}
        {draft.kind === "forbiddenEra" && pick(t("universe.fields.era"), "eraId", eras)}
        {draft.kind === "cost" && (
          <Field label={t("universe.fields.cost")}>
            {(id) => (
              <input
                id={id}
                value={draft.cost ?? ""}
                maxLength={300}
                placeholder={t("universe.fields.costPlaceholder")}
                onChange={(e) => set({ cost: e.target.value })}
                className={field}
              />
            )}
          </Field>
        )}
        {draft.kind === "noEntryBefore" && (
          <>
            {pick(t("universe.fields.character"), "characterId", characterOptions)}
            {pick(t("universe.fields.location"), "locationId", locations)}
            {pick(t("universe.fields.node"), "nodeId", nodeOptions)}
          </>
        )}
      </div>
      <Field label={t("universe.note")}>
        {(id) => (
          <textarea
            id={id}
            value={draft.note}
            maxLength={2000}
            rows={4}
            placeholder={t("universe.notePlaceholder")}
            onChange={(e) => set({ note: e.target.value })}
            className={cn(field, "h-auto min-h-24 resize-y py-2 leading-6")}
          />
        )}
      </Field>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {t("universe.incomplete")}
        </p>
      )}
      <div className="flex gap-2 pt-1">
        <Button type="button" onClick={submit}>
          {t("universe.save")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
          {t("universe.cancel")}
        </Button>
      </div>
    </div>
  );

  const addButton = (
    <Button type="button" onClick={() => setDraft(blank())} disabled={Boolean(draft)}>
      <Plus className="size-4" aria-hidden="true" />
      {t("universe.add")}
    </Button>
  );

  const rules = settings.universeRules;
  // Règle ajoutée : l'écran défile jusqu'à elle (voir useMoveAnimation).
  const { ref: listRef } = useMoveAnimation<HTMLUListElement>(rules.map((rule) => rule.id).join("|"));

  // Même présentation que la liste des notes : le nombre et le bouton de
  // création en haut, puis une grille de cartes (ou le cadre en tirets).
  return (
    <section aria-labelledby="universe-rules-title">
      <h2 id="universe-rules-title" className="sr-only">
        {t("universe.title")}
      </h2>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{t("universe.count", { count: rules.length })}</p>
        {addButton}
      </header>

      {form && <div className="mb-5">{form}</div>}

      {rules.length === 0 ? (
        !draft && (
          <div className="rounded-xl border border-dashed px-6 py-14 text-center text-sm text-muted-foreground">
            <Scale className="mx-auto mb-3 size-8 opacity-40" aria-hidden="true" />
            {t("universe.emptyText")}
          </div>
        )
      ) : (
        <ul ref={listRef} className="grid auto-rows-fr gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[112.5rem]:grid-cols-4">
          {rules.map((rule) => (
            <li key={rule.id} {...moveKey(rule.id)} className="relative rounded-xl">
              <span className="absolute top-2 right-2 z-10 flex">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("universe.delete")}
                  title={t("universe.delete")}
                  onClick={() => change((s) => deleteUniverseRule(s, rule.id))}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </span>
              <button
                type="button"
                title={t("universe.edit")}
                onClick={() => setDraft({ ...(rule as unknown as Draft) })}
                className={cn(
                  "flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-4 pr-10 text-left shadow-sm transition-colors hover:border-primary/50 hover:bg-accent/40",
                  draft?.id === rule.id && "border-primary/60 bg-accent/60",
                )}
              >
                <span className="font-medium">{summary(rule)}</span>
                <p className="line-clamp-3 flex-1 text-sm whitespace-pre-line text-muted-foreground">
                  {rule.note || <span className="italic">{t("universe.noNote")}</span>}
                </p>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Scale className="size-3 shrink-0" aria-hidden="true" />
                  {tAny(`universe.kinds.${rule.kind}.label`)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
