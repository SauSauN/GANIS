import type { PlotData } from "@/lib/plot";
import type { CoherenceContext } from "./context";
import type { CharacterLocation, Relation, StructureLinks, StructureNode, WorldLink, WorldModule } from "@/types";

/*
 * Moteur de cohérence : types partagés.
 *
 * Le moteur lit un instantané du projet (fiches, liens, découpage, trame),
 * passe chaque règle dessus et rend des signalements. Tout est local et
 * déterministe : aucune analyse du texte, aucune connexion. Un signalement
 * est une invitation à vérifier, jamais une correction : l'auteur peut
 * l'ignorer (voir `settings.ts`).
 */

/** Famille de règles, pour ranger les signalements à l'écran. */
export type CoherenceFamily = "data" | "time" | "characters" | "family" | "relations" | "places" | "items" | "powers" | "universe" | "plot";

export const COHERENCE_FAMILIES: CoherenceFamily[] = ["data", "time", "characters", "family", "relations", "places", "items", "powers", "universe", "plot"];

/** Gravité : `error` contredit les données, `warning` mérite un regard, `info` peut être voulu. */
export type CoherenceSeverity = "error" | "warning" | "info";

export const SEVERITIES: CoherenceSeverity[] = ["error", "warning", "info"];

/** Ce qu'un signalement montre : une fiche, un élément du découpage, un morceau de la trame, un lien. */
export type CoherenceTargetKind =
  "character" | "location" | WorldModule | "node" | "event" | "era" | "lane" | "plotLink" | "mystery" | "relation" | "worldLink" | "placeLink" | "universeRule";

export interface CoherenceTarget {
  kind: CoherenceTargetKind;
  id: string;
}

export interface CoherenceIssue {
  /**
   * Clé stable (règle + éléments en cause) : sert à ignorer le signalement.
   * Elle ne change pas quand on renomme une fiche.
   */
  id: string;
  rule: string;
  family: CoherenceFamily;
  severity: CoherenceSeverity;
  /** Clé de traduction complète (`coherence:rules.….message`, `plot:issues.…`). */
  message: string;
  params: Record<string, string | number>;
  /** Éléments en cause ; le premier est celui qu'on ouvre. */
  targets: CoherenceTarget[];
}

/** Fiche réduite à ce qui sert au moteur. */
export interface CoherenceEntry {
  id: string;
  name: string;
}

export interface CoherenceSnapshot {
  characters: Array<CoherenceEntry & { status: string; fields: Record<string, string> }>;
  locations: Array<CoherenceEntry & { parentId: string | null; status: string }>;
  /** Fiches du monde des modules chargés (un module absent : aucune fiche). */
  world: Partial<Record<WorldModule, Array<CoherenceEntry & { status?: string }>>>;
  /** Repères datés et règles de l'univers saisis par l'auteur (voir `CoherenceData`). */
  facts: Record<string, EntityFacts>;
  universeRules: UniverseRule[];
  relations: Relation[];
  worldLinks: WorldLink[];
  placeLinks: CharacterLocation[];
  nodes: StructureNode[];
  links: StructureLinks;
  plot: PlotData | null;
  /** Nom affiché d'un élément du découpage (« Chapitre 3 — Le départ »). */
  nodeLabel: (id: string) => string;
  /** Texte d'un élément sans nom. */
  untitled: string;
}

/** Ce qu'une règle rend : le moteur complète la famille, la clé et la gravité par défaut. */
export interface IssueDraft {
  targets: CoherenceTarget[];
  params?: Record<string, string | number>;
  /** Autre gravité que celle de la règle. */
  severity?: CoherenceSeverity;
  /** Autre message que `coherence:rules.<règle>.message`. */
  message?: string;
  /** Autre identifiant de règle (règles qui en regroupent plusieurs, comme celles de la trame). */
  rule?: string;
}

export interface CoherenceRule {
  id: string;
  family: CoherenceFamily;
  severity: CoherenceSeverity;
  check: (ctx: CoherenceContext) => IssueDraft[];
}

// ----------------------------------------------------------------------------
// Données saisies pour le moteur
// ----------------------------------------------------------------------------

/**
 * Moment de l'histoire, tel que l'auteur le désigne : un événement de la
 * trame (le plus précis : il a une date et une scène), une scène du
 * découpage, ou une année du calendrier de l'histoire. Le premier renseigné
 * l'emporte.
 */
export interface MomentRef {
  eventId: string | null;
  nodeId: string | null;
  year: number | null;
}

/** Repères d'une fiche (personnage, lieu, objet…), rangés par `kind:id`. */
export interface EntityFacts {
  /** Personnage : naissance. Sans elle, l'année est lue dans « Date de naissance ». */
  birth?: MomentRef;
  /** Personnage : mort. */
  death?: MomentRef;
  /** Lieu, objet : moment depuis lequel le statut actuel vaut (détruit, perdu…). */
  statusSince?: MomentRef;
  /** Objet : il n'en existe qu'un (deux propriétaires à la fois deviennent une contradiction). */
  unique?: boolean;
}

/** Groupe d'appartenance d'une règle : une faction ou un peuple. */
export type RuleGroupKind = "faction" | "people";

/**
 * Règle de l'univers, posée par l'auteur avec des listes (pas de code) :
 * - `onlyGroup` : seuls les membres d'un groupe maîtrisent une magie ou possèdent un objet ;
 * - `forbiddenPlace` : une magie ne peut pas être utilisée dans un lieu (ni dans les lieux qu'il contient) ;
 * - `forbiddenEra` : une magie ne peut pas être utilisée pendant une époque de la frise ;
 * - `cost` : chaque usage d'une magie se paie ; le coût se note dans l'état du personnage, scène par scène ;
 * - `noEntryBefore` : un personnage ne peut pas se trouver dans un lieu avant une scène.
 */
export type UniverseRule =
  | { id: string; kind: "onlyGroup"; note: string; subjectKind: "magic" | "item"; subjectId: string; groupKind: RuleGroupKind; groupId: string }
  | { id: string; kind: "forbiddenPlace"; note: string; magicId: string; locationId: string }
  | { id: string; kind: "forbiddenEra"; note: string; magicId: string; eraId: string }
  | { id: string; kind: "cost"; note: string; magicId: string; cost: string }
  | { id: string; kind: "noEntryBefore"; note: string; characterId: string; locationId: string; nodeId: string };

export type UniverseRuleKind = UniverseRule["kind"];

export const UNIVERSE_RULE_KINDS: UniverseRuleKind[] = ["onlyGroup", "forbiddenPlace", "forbiddenEra", "cost", "noEntryBefore"];

/** Document de cohérence du projet, enregistré d'un bloc (voir `settings.ts`). */
export interface CoherenceSettings {
  version: 1;
  /** Clés des signalements ignorés. */
  dismissed: string[];
  /** Règles du moteur désactivées. */
  disabledRules: string[];
  facts: Record<string, EntityFacts>;
  universeRules: UniverseRule[];
}

/** Clé des repères d'une fiche. */
export const factKey = (kind: string, id: string) => `${kind}:${id}`;
