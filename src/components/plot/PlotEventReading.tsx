import { fileNameOf } from "@/lib/notify";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, ChevronDown, ChevronRight, FileStack, KeyRound, ListTree, MapPin, NotebookPen, Repeat2, Users } from "lucide-react";
import { CharacterAvatar } from "@/components/characters/CharacterAvatar";
import { DocumentIcon } from "@/components/documents/DocumentIcon";
import { DocumentViewer } from "@/components/documents/DocumentViewer";
import { LocationThumb } from "@/components/locations/LocationVisuals";
import { KindIcon } from "@/components/plot/KindIcon";
import { type PlotLinks } from "@/components/plot/usePlotLinks";
import { api } from "@/lib/api";
import { characterTabId } from "@/lib/characters";
import { errorText, useNodeDocuments } from "@/lib/documents";
import { locationTabId } from "@/lib/locations";
import { noteTabId } from "@/lib/notes";
import { eventOf, laneOf, momentNumber, type PlotData, type PlotEvent } from "@/lib/plot";
import { ancestorsOf, structureNodeTabId } from "@/lib/structure";
import { cn } from "@/lib/utils";
import { useProjectLocations } from "@/stores/locationStore";
import { useStructureStore } from "@/stores/structureStore";
import type { StructureNode } from "@/types";
import { toast } from "@/stores/toastStore";
import { readStored, writeStored } from "@/lib/storage";

/** Acte en cours à un moment (le dernier qui commence avant ou à ce moment). */
function actAt(data: PlotData, row: number): string | null {
  let found: string | null = null;
  // Les actes peuvent aussi commencer dans le passé narratif (moments négatifs).
  let best = Number.NEGATIVE_INFINITY;
  for (const [key, value] of Object.entries(data.acts)) {
    const r = Number(key);
    if (r <= row && r > best) {
      best = r;
      found = value;
    }
  }
  return found;
}

// ----------------------------------------------------------------------------
// Un événement et tout ce qui s'y rattache
// ----------------------------------------------------------------------------

interface EventReadingProps {
  projectId: string;
  data: PlotData;
  links: PlotLinks;
  event: PlotEvent;
  onGo: (id: string) => void;
  onOpenFeature: (featureId: string) => void;
  compact?: boolean;
}

const NO_NODES: StructureNode[] = [];
const FOLD_KEY = "ganis.plot.reading.folds";

/** Sections ouvertes par défaut (le reste est replié). */
const DEFAULT_OPEN: Record<string, boolean> = { cast: true, place: true, node: true, notes: false, chain: false, mysteries: false, documents: false };

function readFolds(): Record<string, boolean> {
  try {
    const raw: unknown = JSON.parse(readStored(FOLD_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/** Section repliable, mémorisée pour tous les événements (on lit à son rythme). */
function useFold(id: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => readFolds()[id] ?? DEFAULT_OPEN[id] ?? false);
  const toggle = () =>
    setOpen((value) => {
      try {
        writeStored(FOLD_KEY, JSON.stringify({ ...readFolds(), [id]: !value }));
      } catch {
        // Préférence gardée pour cette séance.
      }
      return !value;
    });
  return [open, toggle];
}

function Block({ id, icon: Icon, title, summary, children }: { id: string; icon: typeof Users; title: string; summary?: ReactNode; children: ReactNode }) {
  const [open, toggle] = useFold(id);
  const bodyId = useId();
  return (
    <section className="rounded-xl border bg-card/60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={toggle}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-4 py-2.5 text-left hover:bg-muted/50"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="shrink-0 text-sm font-semibold">{title}</span>
        {!open && summary ? <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{summary}</span> : <span className="flex-1" />}
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden="true" />
      </button>
      {open && (
        // Séparé du titre par un trait ; le contenu prend toute la largeur de la carte.
        <div id={bodyId} className="min-w-0 border-t p-4">
          {children}
        </div>
      )}
    </section>
  );
}

export function EventReading({ projectId, data, links, event, onGo, onOpenFeature, compact }: EventReadingProps) {
  const { t } = useTranslation("plot");
  const { settings } = useProjectLocations(projectId);
  const structureNodes = useStructureStore((s) => (s.projectId === projectId ? (s.structure?.nodes ?? NO_NODES) : NO_NODES));

  const lane = laneOf(data, event.laneId);
  const act = actAt(data, event.row);
  const pov = links.character(event.povId);
  const present = event.characterIds.map((id) => links.character(id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const others = present.filter((c) => c.id !== pov?.id);
  const place = links.location(event.locationId);
  const placeParents: string[] = [];
  for (
    let parent = place?.parentId ? links.location(place.parentId) : undefined;
    parent && placeParents.length < 4;
    parent = parent.parentId ? links.location(parent.parentId) : undefined
  ) {
    placeParents.push(parent.name);
  }
  const node = links.node(event.nodeId);
  const nodePath = node
    ? ancestorsOf(structureNodes, node.id)
        .map((n) => links.nodeLabel(n.id))
        .filter((x): x is string => Boolean(x))
    : [];
  const notes = event.noteIds.map((id) => links.note(id)).filter((n): n is NonNullable<typeof n> => Boolean(n));
  const ins = data.links.filter((k) => k.to === event.id);
  const outs = data.links.filter((k) => k.from === event.id);
  const clues = data.clues.filter((c) => c.eventId === event.id);
  const revealed = data.mysteries.filter((m) => m.payoffEventId === event.id);
  const castNames = [pov, ...others]
    .filter(Boolean)
    .map((c) => links.characterName(c!.id))
    .join(", ");

  const chip = "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-xs";

  return (
    <article aria-label={event.title || t("untitled")} className="min-w-0 [overflow-wrap:anywhere]">
      {/* Repères : acte, trame et moment (la position est dans la barre du haut). */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {act && <span className="max-w-full truncate rounded bg-foreground px-2 py-0.5 font-semibold text-background">{act}</span>}
        <span className={chip}>
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: lane?.color }} />
          <span className="truncate">{lane?.name}</span>
        </span>
        <span className={chip}>
          <span className="truncate">
            {t("board.moment", { number: momentNumber(event.row) })}
            {data.rowLabels[event.row] ? ` · ${data.rowLabels[event.row]}` : ""}
          </span>
        </span>
      </div>

      <h2 className={cn("mt-3 leading-tight font-semibold text-balance", compact ? "text-2xl" : "text-3xl")}>
        {event.title || t("untitled")}
        {event.pivot && (
          <span
            className="ml-2 inline-flex translate-y-[-3px] items-center gap-1 rounded-full px-2 py-0.5 align-middle text-xs font-semibold text-white"
            style={{ backgroundColor: lane?.color }}
          >
            ◆ {t("board.pivot")}
          </span>
        )}
      </h2>

      {/* Le texte d'abord : ce qui se passe */}
      {event.note ? (
        <p className="mt-5 max-w-[68ch] font-serif text-[1.1rem] leading-8 whitespace-pre-line">{event.note}</p>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground italic">{t("reading.noNote")}</p>
      )}

      {/* Le contexte : sections repliables */}
      <div className="mt-8 space-y-2.5">
        {(pov || present.length > 0) && (
          <Block id="cast" icon={Users} title={t("reading.cast")} summary={castNames}>
            <div className="space-y-1.5">
              {pov && (
                <button
                  type="button"
                  onClick={() => onOpenFeature(characterTabId(pov.id))}
                  className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 py-1.5 pr-3 pl-1.5 text-left hover:border-primary"
                >
                  <CharacterAvatar projectId={projectId} character={pov} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{links.characterName(pov.id)}</span>
                    <span className="block text-xs text-muted-foreground">{t("reading.pov")}</span>
                  </span>
                </button>
              )}
              {others.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenFeature(characterTabId(c.id))}
                  className="flex w-full min-w-0 items-center gap-2 rounded-lg border bg-card py-1.5 pr-3 pl-1.5 text-left hover:border-foreground/30"
                >
                  <CharacterAvatar projectId={projectId} character={c} size="sm" />
                  <span className="truncate text-sm font-medium">{links.characterName(c.id)}</span>
                </button>
              ))}
            </div>
          </Block>
        )}

        {place && (
          <Block id="place" icon={MapPin} title={t("reading.place")} summary={place.name}>
            <button
              type="button"
              onClick={() => onOpenFeature(locationTabId(place.id))}
              className="flex w-full min-w-0 items-start gap-4 rounded-xl border bg-card p-3 text-left hover:border-foreground/30"
            >
              {/* Comme la carte d'un lieu : grande vignette, le lieu parent au-dessus du nom, puis la description. */}
              <LocationThumb
                projectId={projectId}
                location={place}
                customTypes={settings.customTypes}
                size="md"
                className="size-28 rounded-lg [&>svg]:size-10"
              />
              <span className="min-w-0 flex-1 py-1">
                {placeParents.length > 0 && (
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{placeParents.join(", ")}</span>
                  </span>
                )}
                <span className="block font-semibold">{place.name}</span>
                {place.fields.description && (
                  <span className="mt-1.5 line-clamp-3 block text-sm leading-6 text-muted-foreground">{place.fields.description}</span>
                )}
              </span>
            </button>
          </Block>
        )}

        {node && (
          <Block id="node" icon={ListTree} title={t("reading.node")} summary={links.nodeLabel(node.id)}>
            <NodeBlock
              projectId={projectId}
              nodeId={node.id}
              label={links.nodeLabel(node.id) ?? ""}
              color={links.nodeColor(node.id)}
              path={nodePath}
              summary={node.summary}
              onOpenFeature={onOpenFeature}
            />
            {event.alsoNodeIds.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground">
                <Repeat2 className="size-3.5" aria-hidden="true" />
                {t("reading.alsoTold")}
                {event.alsoNodeIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onOpenFeature(structureNodeTabId(id))}
                    className="rounded-full border bg-card px-2 py-0.5 text-foreground hover:border-foreground/30"
                  >
                    {links.nodeLabel(id) ?? "—"}
                  </button>
                ))}
              </p>
            )}
          </Block>
        )}

        {/* Notes : seulement s'il y en a (on les relie dans « Modifier », on les crée dans le module Notes). */}
        {notes.length > 0 && (
          <Block id="notes" icon={NotebookPen} title={t("reading.notes")} summary={notes.length ? t("reading.notesCount", { count: notes.length }) : undefined}>
            {notes.length > 0 && (
              <ul className="space-y-1.5">
                {notes.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => onOpenFeature(noteTabId(n.id))}
                      className="block w-full min-w-0 rounded-lg border bg-card px-3 py-2 text-left hover:border-foreground/30"
                    >
                      <span className="block truncate text-sm font-medium">{n.title || t("untitled")}</span>
                      {n.excerpt && <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-muted-foreground">{n.excerpt}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        )}

        {(ins.length > 0 || outs.length > 0) && (
          <Block id="chain" icon={ArrowRight} title={t("reading.chain")} summary={`${ins.length} ← · ${outs.length} →`}>
            {/* Seulement les côtés qui ont des liens ; un événement par ligne. */}
            <div className="space-y-4">
              {ins.length > 0 && (
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{t("tour.causedBy")}</p>
                  <div className="space-y-1.5">
                    {ins.map((k) => {
                      const other = eventOf(data, k.from);
                      return other ? <ChainItem key={k.id} data={data} event={other} kind={k.kind} label={k.label} note={k.note} onGo={onGo} /> : null;
                    })}
                  </div>
                </div>
              )}
              {outs.length > 0 && (
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{t("tour.triggers")}</p>
                  <div className="space-y-1.5">
                    {outs.map((k) => {
                      const other = eventOf(data, k.to);
                      return other ? <ChainItem key={k.id} data={data} event={other} kind={k.kind} label={k.label} note={k.note} onGo={onGo} /> : null;
                    })}
                  </div>
                </div>
              )}
            </div>
          </Block>
        )}

        {(clues.length > 0 || revealed.length > 0) && (
          <Block id="mysteries" icon={KeyRound} title={t("reading.mysteries")} summary={String(clues.length + revealed.length)}>
            <ul className="space-y-1.5 text-sm">
              {clues.map((c) => {
                const mystery = data.mysteries.find((m) => m.id === c.mysteryId);
                return (
                  <li key={c.id} className="rounded-lg border bg-card px-3 py-2">
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400">{t("reading.cluePlanted")}</span> {c.text}
                    {mystery?.question && (
                      <span className="block text-xs text-muted-foreground">{t("reading.forMystery", { question: mystery.question })}</span>
                    )}
                  </li>
                );
              })}
              {revealed.map((m) => (
                <li key={m.id} className="rounded-lg border bg-card px-3 py-2">
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{t("reading.revealed")}</span> {m.question || t("untitled")}
                  {m.answer && <span className="block text-xs">{m.answer}</span>}
                </li>
              ))}
            </ul>
          </Block>
        )}
      </div>
    </article>
  );
}

function ChainItem({
  data,
  event,
  kind,
  label,
  note,
  onGo,
}: {
  data: PlotData;
  event: PlotEvent;
  kind: "impact" | "influence" | "meeting";
  label: string;
  note: string;
  onGo: (id: string) => void;
}) {
  const { t } = useTranslation("plot");
  const lane = laneOf(data, event.laneId);
  return (
    <button
      type="button"
      onClick={() => onGo(event.id)}
      className="flex w-full min-w-0 items-start gap-2.5 rounded-lg border bg-card px-3 py-2 text-left hover:border-foreground/30"
    >
      <span className="mt-1" style={{ color: lane?.color }}>
        <KindIcon kind={kind} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{event.title || t("untitled")}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {t(`kinds.${kind}.name`)}
          {label ? ` · ${label}` : ""}
        </span>
        {note && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{note}</span>}
      </span>
    </button>
  );
}

/** Élément du découpage, son résumé et ses documents (repliés : on les ouvre au besoin). */
function NodeBlock({
  projectId,
  nodeId,
  label,
  color,
  path,
  summary,
  onOpenFeature,
}: {
  projectId: string;
  nodeId: string;
  label: string;
  color: string | null;
  path: string[];
  summary: string;
  onOpenFeature: (id: string) => void;
}) {
  const { t } = useTranslation(["plot", "documents"]);
  const { documents } = useNodeDocuments(projectId, nodeId);
  const [viewing, setViewing] = useState<string | null>(null);
  const [showDocs, toggleDocs] = useFold("documents");
  const list = documents ?? [];
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => onOpenFeature(structureNodeTabId(nodeId))}
        className="block w-full min-w-0 rounded-xl border bg-card px-4 py-3 text-left hover:border-foreground/30"
      >
        {/* Comme une carte de continuité : le chemin en haut, le nom, puis le résumé. */}
        {path.length > 0 && (
          <span className="mb-2 flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {path.map((part, index) => (
              <span key={index} className="flex min-w-0 items-center gap-1">
                {index > 0 && <ChevronRight className="size-3 shrink-0" aria-hidden="true" />}
                <span className="truncate">{part}</span>
              </span>
            ))}
          </span>
        )}
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-muted-foreground" style={color ? { backgroundColor: color } : undefined} />
          <span className="truncate font-semibold">{label}</span>
        </span>
        {summary && <span className="mt-1.5 block text-sm leading-6 whitespace-pre-line text-muted-foreground">{summary}</span>}
      </button>
      {list.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <button
            type="button"
            aria-expanded={showDocs}
            onClick={toggleDocs}
            className="flex min-h-8 items-center gap-1.5 rounded-md text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={cn("size-3.5 transition-transform", !showDocs && "-rotate-90")} aria-hidden="true" />
            <FileStack className="size-3.5" aria-hidden="true" />
            {t("plot:reading.documents", { count: list.length })}
          </button>
          {showDocs && (
            <ul className="mt-1.5 space-y-1.5">
              {list.map((doc) => (
                <li key={doc.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setViewing(doc.id)}
                    className="flex w-full min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-left hover:border-foreground/30"
                    title={t("documents:actions.openNamed", { name: doc.name })}
                  >
                    <DocumentIcon document={doc} className="size-7 shrink-0" />
                    <span className="min-w-0 truncate text-sm">{doc.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <DocumentViewer
        projectId={projectId}
        documents={list}
        documentId={viewing}
        onClose={() => setViewing(null)}
        onShowVersions={() => {
          setViewing(null);
          onOpenFeature(structureNodeTabId(nodeId));
        }}
        onSaveAs={(doc) =>
          void api
            .saveStructureDocumentAs(projectId, doc.id, null, t("documents:dialogs.saveAs"))
            .then((path) => path && toast({ message: t("documents:saved", { name: fileNameOf(path) }), tone: "success", reveal: path }))
            .catch((error) => toast({ message: errorText(error), tone: "error" }))
        }
      />
    </div>
  );
}
