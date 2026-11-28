import { readYear } from "@/lib/plot";
import { EMPTY_SETTINGS } from "./engine";
import {
  UNIVERSE_RULE_KINDS,
  type CoherenceSettings,
  type EntityFacts,
  type MomentRef,
  type UniverseRule,
} from "./types";

/*
 * Document de cohérence du projet : ce que l'auteur a décidé (signalements
 * ignorés, règles désactivées) et ce qu'il a saisi pour le moteur (repères
 * datés, règles de l'univers). Il est enregistré d'un bloc ; tout ce qui
 * arrive d'ailleurs (fichier abîmé, ancienne version) est remis en forme ici.
 */

/** Nombre maximal de signalements ignorés gardés (les plus anciens partent d'abord). */
export const MAX_DISMISSED = 2000;
export const MAX_FACTS = 5000;
export const MAX_UNIVERSE_RULES = 300;
const MAX_ID = 64;
const MAX_TEXT = 2000;

function cleanList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !item || item.length > 2000 || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out.slice(-max);
}

const id = (value: unknown): string | null => (typeof value === "string" && value && value.length <= MAX_ID ? value : null);
const text = (value: unknown): string => (typeof value === "string" ? value.slice(0, MAX_TEXT) : "");

function cleanMoment(value: unknown): MomentRef | undefined {
  if (!value || typeof value !== "object") return undefined;
  const o = value as Record<string, unknown>;
  const moment: MomentRef = { eventId: id(o.eventId), nodeId: id(o.nodeId), year: readYear(o.year) };
  return moment.eventId || moment.nodeId || moment.year !== null ? moment : undefined;
}

function cleanFacts(value: unknown): Record<string, EntityFacts> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, EntityFacts> = {};
  let count = 0;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (count >= MAX_FACTS) break;
    if (!/^[a-z]+:.{1,64}$/.test(key) || !raw || typeof raw !== "object") continue;
    const facts = cleanEntityFacts(raw as Record<string, unknown>);
    if (!facts) continue;
    out[key] = facts;
    count++;
  }
  return out;
}

/** Repères d'une fiche, sans les champs vides ; `null` s'il ne reste rien. */
export function cleanEntityFacts(o: Record<string, unknown>): EntityFacts | null {
  const facts: EntityFacts = {};
  const birth = cleanMoment(o.birth);
  const death = cleanMoment(o.death);
  const since = cleanMoment(o.statusSince);
  if (birth) facts.birth = birth;
  if (death) facts.death = death;
  if (since) facts.statusSince = since;
  if (o.unique === true) facts.unique = true;
  return Object.keys(facts).length ? facts : null;
}

/** Une règle de l'univers bien formée, ou `null`. */
export function cleanUniverseRule(value: unknown): UniverseRule | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  const ruleId = id(o.id);
  const kind = o.kind as UniverseRule["kind"];
  if (!ruleId || !UNIVERSE_RULE_KINDS.includes(kind)) return null;
  const note = text(o.note);
  switch (kind) {
    case "onlyGroup": {
      const subjectKind = o.subjectKind === "item" ? "item" : o.subjectKind === "magic" ? "magic" : null;
      const groupKind = o.groupKind === "people" ? "people" : o.groupKind === "faction" ? "faction" : null;
      const subjectId = id(o.subjectId);
      const groupId = id(o.groupId);
      return subjectKind && groupKind && subjectId && groupId ? { id: ruleId, kind, note, subjectKind, subjectId, groupKind, groupId } : null;
    }
    case "forbiddenPlace": {
      const magicId = id(o.magicId);
      const locationId = id(o.locationId);
      return magicId && locationId ? { id: ruleId, kind, note, magicId, locationId } : null;
    }
    case "forbiddenEra": {
      const magicId = id(o.magicId);
      const eraId = id(o.eraId);
      return magicId && eraId ? { id: ruleId, kind, note, magicId, eraId } : null;
    }
    case "cost": {
      const magicId = id(o.magicId);
      return magicId ? { id: ruleId, kind, note, magicId, cost: text(o.cost).slice(0, 300) } : null;
    }
    case "noEntryBefore": {
      const characterId = id(o.characterId);
      const locationId = id(o.locationId);
      const nodeId = id(o.nodeId);
      return characterId && locationId && nodeId ? { id: ruleId, kind, note, characterId, locationId, nodeId } : null;
    }
  }
}

/** Document enregistré, remis en forme ; vide ou illisible : le document par défaut. */
export function normalizeCoherenceSettings(raw: unknown): CoherenceSettings {
  let value = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return structuredClone(EMPTY_SETTINGS);
    try {
      value = JSON.parse(raw);
    } catch {
      return structuredClone(EMPTY_SETTINGS);
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return structuredClone(EMPTY_SETTINGS);
  const data = value as Record<string, unknown>;
  const seen = new Set<string>();
  const universeRules: UniverseRule[] = [];
  for (const item of Array.isArray(data.universeRules) ? data.universeRules : []) {
    const rule = cleanUniverseRule(item);
    if (!rule || seen.has(rule.id)) continue;
    seen.add(rule.id);
    universeRules.push(rule);
    if (universeRules.length >= MAX_UNIVERSE_RULES) break;
  }
  return {
    version: 1,
    dismissed: cleanList(data.dismissed, MAX_DISMISSED),
    disabledRules: cleanList(data.disabledRules, 200),
    facts: cleanFacts(data.facts),
    universeRules,
  };
}

// ----------------------------------------------------------------------------
// Changements (chacun rend un nouveau document)
// ----------------------------------------------------------------------------

export function dismiss(settings: CoherenceSettings, issueId: string): CoherenceSettings {
  if (settings.dismissed.includes(issueId)) return settings;
  return { ...settings, dismissed: [...settings.dismissed, issueId].slice(-MAX_DISMISSED) };
}

/**
 * Retire les signalements ignorés qui ne correspondent plus à rien (la
 * contradiction a été corrigée, un élément en cause a disparu). `liveIds` :
 * les clés de tous les signalements actuels, règles désactivées comprises.
 * Même objet si rien ne change.
 */
export function pruneDismissed(settings: CoherenceSettings, liveIds: ReadonlySet<string>): CoherenceSettings {
  const kept = settings.dismissed.filter((id) => liveIds.has(id));
  return kept.length === settings.dismissed.length ? settings : { ...settings, dismissed: kept };
}

export function restore(settings: CoherenceSettings, issueId: string): CoherenceSettings {
  return { ...settings, dismissed: settings.dismissed.filter((item) => item !== issueId) };
}

export function setRuleEnabled(settings: CoherenceSettings, rule: string, enabled: boolean): CoherenceSettings {
  const others = settings.disabledRules.filter((item) => item !== rule);
  return { ...settings, disabledRules: enabled ? others : [...others, rule] };
}

/** Remplace les repères d'une fiche (`patch` fusionné aux repères actuels ; un champ `undefined` est retiré). */
export function setFacts(settings: CoherenceSettings, key: string, patch: Partial<EntityFacts>): CoherenceSettings {
  const merged = { ...settings.facts[key], ...patch } as Record<string, unknown>;
  const facts = { ...settings.facts };
  const clean = cleanEntityFacts(merged);
  if (clean) facts[key] = clean;
  else delete facts[key];
  return { ...settings, facts };
}

export function saveUniverseRule(settings: CoherenceSettings, rule: UniverseRule): CoherenceSettings {
  const clean = cleanUniverseRule(rule);
  if (!clean) return settings;
  const index = settings.universeRules.findIndex((r) => r.id === clean.id);
  const universeRules = [...settings.universeRules];
  if (index >= 0) universeRules[index] = clean;
  else if (universeRules.length < MAX_UNIVERSE_RULES) universeRules.push(clean);
  return { ...settings, universeRules };
}

export function deleteUniverseRule(settings: CoherenceSettings, ruleId: string): CoherenceSettings {
  return { ...settings, universeRules: settings.universeRules.filter((r) => r.id !== ruleId) };
}
