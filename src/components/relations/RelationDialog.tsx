import { DisclosureIcon } from "@/components/common/DisclosureIcon";
import { NumberStepper } from "@/components/common/NumberStepper";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useReturnFocus } from "@/lib/useReturnFocus";
import { ArrowLeftRight, ArrowRight, Repeat, Unlink, X } from "lucide-react";
import { LoadingDots } from "@/components/common/LoadingDots";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AvatarFace } from "@/components/characters/CharacterAvatar";
import { fieldClass } from "@/components/workspace/views/PageShell";
import { RelationTypeSelect } from "@/components/relations/RelationTypeSelect";
import { useRelationColors } from "@/components/relations/useRelationColors";
import { useStory } from "@/components/relations/useStory";
import { fullName } from "@/lib/characters";
import { SENTIMENTS, emptyRelation } from "@/lib/relations";
import { cn } from "@/lib/utils";
import { usePortraitUrl, useProjectCharacters } from "@/stores/characterStore";
import { portraitFrameKey } from "@/lib/imageFrame";
import { useImageFrame } from "@/stores/imageFrameStore";
import { useRelationStore } from "@/stores/relationStore";
import type { RelationInput } from "@/types";
import { errorText } from "@/lib/errors";
import { InfoTip } from "@/components/common/InfoTip";
import { IconSwap } from "@/components/common/IconSwap";
import { PanelLeftEdge, usePanelWidth } from "@/components/common/PanelLeftEdge";
import { useInspectorSlot } from "@/components/ui/inspectorSlot";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle, keepFocusInside } from "@/components/ui/dialog";
import { FormErrorLine } from "@/components/common/ErrorLine";

interface RelationDialogProps {
  projectId: string;
  open: boolean;
  /** Relation modifiée (`null` : création). */
  relationId: string | null;
  /** Valeurs de départ (création : personnages déjà choisis, par exemple). */
  initial: RelationInput | null;
  onClose: () => void;
  /**
   * Vue en plein écran : le panneau couvre toute la fenêtre. Sinon, il
   * s'ouvre dans la zone des onglets, à la hauteur de la barre de gauche.
   */
  fullscreen?: boolean;
}

/** Zone de l'espace de travail où s'ouvrent les panneaux (voir Workspace.tsx). */

/** Un des deux personnages : grand avatar et liste de choix. */
function PersonPicker({
  projectId,
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  projectId: string;
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("relations");
  const { characters } = useProjectCharacters(projectId);
  const character = characters.find((c) => c.id === value);
  const url = usePortraitUrl(projectId, character);
  const frame = useImageFrame(projectId, character ? portraitFrameKey("character", character.id) : null);

  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
      <AvatarFace
        colorKey={character?.id ?? "none"}
        name={character ? fullName(character) : ""}
        url={url}
        frame={frame}
        size="xl"
        className={cn("size-14 text-lg", !character && "opacity-40")}
      />
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(fieldClass, "h-8 px-2 text-center text-sm font-medium")}
      >
        <option value="">{t("form.choose")}</option>
        {characters.map((c) => (
          <option key={c.id} value={c.id}>
            {fullName(c)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Création ou modification d'une relation, dans un grand panneau à droite
 * (le graphe reste visible à gauche).
 *
 * L'essentiel d'abord : les deux personnages, le sens, le type et le nom.
 * L'intensité, la tonalité, la période et la description sont repliées
 * dans « Plus de détails ».
 */
export function RelationDialog({ projectId, open, relationId, initial, onClose, fullscreen = false }: RelationDialogProps) {
  const { t } = useTranslation(["relations", "common"]);
  useReturnFocus(open);
  const story = useStory(projectId);
  const createRelation = useRelationStore((state) => state.createRelation);
  const updateRelation = useRelationStore((state) => state.updateRelation);
  const deleteRelation = useRelationStore((state) => state.deleteRelation);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Repère dans la page : sert à trouver l'onglet qui ouvre le panneau. */
  const anchorRef = useRef<HTMLSpanElement>(null);
  /** Contenu de l'onglet (`undefined` : pas encore cherché ; `null` : hors onglet). */
  const [tabPanel, setTabPanel] = useState<HTMLElement | null | undefined>(undefined);
  /** Second affichage des fiches : le panneau va dans l'inspecteur, à droite, au lieu de flotter sur la fiche. */
  const slot = useInspectorSlot();
  const inPanel = !fullscreen && slot !== null;
  /** Largeur du panneau flottant, tirée par son bord gauche (l'inspecteur a la sienne). */
  const panelWidth = usePanelWidth("ganis.relation.panelWidth", 368, 800);

  // Inspecteur fermé : on l'ouvre, le panneau s'y affiche au rendu suivant.
  // Inspecteur fermé par sa croix une fois le panneau affiché : la relation est abandonnée.
  const shown = useRef(false);
  useEffect(() => {
    if (!open || !inPanel) {
      shown.current = false;
      return;
    }
    if (slot?.element) shown.current = true;
    else if (shown.current) onClose();
    else slot?.open();
  }, [open, inPanel, slot, onClose]);

  // Hors plein écran, le panneau s'ouvre dans le contenu de son onglet (sous
  // la barre d'onglets) : il se cache avec lui quand on passe à un autre onglet.
  useLayoutEffect(() => {
    if (!open || fullscreen || inPanel) return;
    setTabPanel(anchorRef.current?.closest<HTMLElement>('[role="tabpanel"]') ?? null);
  }, [open, fullscreen, inPanel]);
  const relationColors = useRelationColors();

  // Panneau modal (hors inspecteur) : Tab reste dans le panneau.
  useEffect(() => {
    if (!open || inPanel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab" && panelRef.current) keepFocusInside(event, panelRef.current);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, inPanel]);

  const { characters: cast } = useProjectCharacters(projectId);
  const [draft, setDraft] = useState<RelationInput>(emptyRelation());
  const [showDetails, setShowDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Dans l'inspecteur : pas de boutons propres, c'est « Enregistrer » de la fiche qui crée la
  // relation ; « Rompre » se range à côté, dans la barre du bas, et l'inspecteur s'ouvre en grand.
  const setPending = slot?.setPending;
  useEffect(() => {
    if (!open || !inPanel || !setPending) return;
    const extra = relationId ? (
      <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
        <Unlink />
        {t("form.delete")}
      </Button>
    ) : undefined;
    setPending({ save: () => formRef.current?.requestSubmit(), busy, extra, wide: true });
    return () => setPending(null);
  }, [open, inPanel, setPending, busy, relationId, t]);

  // Formulaire rempli à chaque ouverture.
  useEffect(() => {
    if (!open) return;

    const start = initial ?? emptyRelation();
    setDraft(start);
    // Détails toujours repliés à l'ouverture.
    setShowDetails(false);
    setError(null);
    setConfirmDelete(false);
    window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>("select, input")?.focus(), 50);
  }, [open, initial]);

  // Échap ferme le panneau.
  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  /** Nom d'un personnage, pour les choix du lien familial. */
  const nameOf = (id: string) => {
    const found = cast.find((c) => c.id === id);
    return found ? fullName(found) : t("family.someone");
  };

  const set = <K extends keyof RelationInput>(key: K, value: RelationInput[K]) => setDraft((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Dans l'inspecteur, le panneau est rendu hors de la fiche (portail) mais
    // l'évènement remonte quand même au formulaire de la fiche.
    event.stopPropagation();

    if (!draft.sourceId || !draft.targetId) {
      setError(t("form.missingCharacters"));
      return;
    }
    if (draft.sourceId === draft.targetId) {
      setError(t("form.sameCharacter"));
      return;
    }

    setBusy(true);
    setError(null);

    try {
      if (relationId) await updateRelation(projectId, relationId, draft);
      else await createRelation(projectId, draft);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!relationId) return;

    setBusy(true);
    try {
      await deleteRelation(projectId, relationId);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const nodeSelect = (id: string, value: string | null, onChange: (value: string | null) => void, none: string) => (
    <select
      id={id}
      value={value ?? ""}
      disabled={busy || story.order.length === 0}
      onChange={(e) => onChange(e.target.value || null)}
      className={cn(fieldClass, "h-10")}
    >
      <option value="">{none}</option>
      {story.order.map((node) => (
        <option key={node.id} value={node.id}>
          {"  ".repeat(node.level)}
          {story.labelOf(node)}
        </option>
      ))}
    </select>
  );

  const color = relationColors[draft.type];

  // Dans le contenu de l'onglet (voir plus haut) ; en plein écran ou hors
  // d'un onglet, toute la fenêtre.
  const host = fullscreen ? null : (tabPanel ?? null);

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={inPanel ? undefined : "true"}
      aria-labelledby={inPanel ? undefined : "relation-panel-title"}
      aria-label={inPanel ? (relationId ? t("form.editTitle") : t("form.createTitle")) : undefined}
      className={cn("flex flex-col", inPanel ? "" : "relative h-full max-w-full shrink-0 border-l bg-card shadow-2xl")}
      style={inPanel ? undefined : { width: panelWidth.width }}
    >
      <form ref={formRef} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        {/* En-tête (pas dans l'inspecteur : il a déjà son titre et sa croix) */}
        <div className={cn("flex items-center gap-2 border-b px-4 py-2.5", inPanel && "hidden")}>
          <h2 id="relation-panel-title" className="flex-1 text-base font-semibold">
            {relationId ? t("form.editTitle") : t("form.createTitle")}
          </h2>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} disabled={busy} aria-label={t("form.cancel")}>
            <X />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {/* Les deux personnages et le sens */}
          <section className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-start gap-2">
              <PersonPicker
                projectId={projectId}
                id="relation-source"
                label={t("form.source")}
                value={draft.sourceId}
                onChange={(value) => set("sourceId", value)}
                disabled={busy}
              />

              <div className="flex shrink-0 flex-col items-center gap-1 pt-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => set("directed", !draft.directed)}
                  title={draft.directed ? t("form.oneWay") : t("form.mutual")}
                  className="flex size-9 items-center justify-center rounded-full border-2 bg-background transition-colors hover:bg-muted"
                  style={{ borderColor: color, color }}
                >
                  <IconSwap state={draft.directed}>{draft.directed ? <ArrowRight className="size-4" /> : <ArrowLeftRight className="size-4" />}</IconSwap>
                </button>
                <span className="text-xs font-medium text-muted-foreground">{draft.directed ? t("form.oneWay") : t("form.mutual")}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={busy}
                  title={t("form.swap")}
                  aria-label={t("form.swap")}
                  onClick={() => setDraft((current) => ({ ...current, sourceId: current.targetId, targetId: current.sourceId }))}
                >
                  <Repeat />
                </Button>
              </div>

              <PersonPicker
                projectId={projectId}
                id="relation-target"
                label={t("form.target")}
                value={draft.targetId}
                onChange={(value) => set("targetId", value)}
                disabled={busy}
              />
            </div>
          </section>

          {/* Type : liste déroulante, chaque type avec sa couleur */}
          <div className="space-y-1.5">
            <Label htmlFor="relation-type" className="text-sm font-semibold">
              {t("form.type")}
            </Label>
            <RelationTypeSelect
              id="relation-type"
              value={draft.type}
              onChange={(type) => setDraft((current) => ({ ...current, type, familyLink: type === "family" ? current.familyLink : null }))}
              disabled={busy}
            />
          </div>

          {/* Famille : lien précis, pour l'arbre généalogique. « Enfant de »
                inverse les deux personnages : le parent est toujours la source. */}
          {draft.type === "family" && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label htmlFor="relation-family" className="text-sm font-semibold">
                  {t("family.label")}
                </Label>
                <InfoTip>{t("family.hint")}</InfoTip>
              </div>
              <select
                id="relation-family"
                value={draft.familyLink ?? ""}
                disabled={busy}
                onChange={(e) => {
                  const value = e.target.value;
                  // « Enfant de », « petit-enfant de », « neveu de » : on inverse
                  // les deux personnages, l'aîné est toujours la source.
                  const reversed: Record<string, RelationInput["familyLink"]> = { child: "parent", grandchild: "grandparent", nephew: "auntUncle" };
                  const oriented = ["parent", "grandparent", "auntUncle"];
                  setDraft((current) =>
                    reversed[value]
                      ? { ...current, sourceId: current.targetId, targetId: current.sourceId, familyLink: reversed[value], directed: true }
                      : {
                          ...current,
                          familyLink: (value || null) as RelationInput["familyLink"],
                          directed: oriented.includes(value) ? true : value ? false : current.directed,
                        },
                  );
                }}
                className={cn(fieldClass, "h-9")}
              >
                <option value="">{t("family.none")}</option>
                <option value="parent">{t("family.parent", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                <option value="child">{t("family.child", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                <option value="partner">{t("family.partner")}</option>
                <option value="sibling">{t("family.sibling")}</option>
                <optgroup label={t("family.direct")}>
                  <option value="grandparent">{t("family.grandparent", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                  <option value="grandchild">{t("family.grandchild", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                  <option value="auntUncle">{t("family.auntUncle", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                  <option value="nephew">{t("family.nephew", { source: nameOf(draft.sourceId), target: nameOf(draft.targetId) })}</option>
                  <option value="cousin">{t("family.cousin")}</option>
                </optgroup>
              </select>
            </div>
          )}

          {/* Nom */}
          <div className="space-y-1.5">
            <Label htmlFor="relation-label" className="text-sm font-semibold">
              {t("form.label")}
            </Label>
            <Input
              id="relation-label"
              value={draft.label}
              maxLength={100}
              disabled={busy}
              placeholder={t("form.labelPlaceholder")}
              onChange={(e) => set("label", e.target.value)}
              className="h-9 text-sm"
            />
          </div>

          {/* Détails : « > Plus de détails », repliés par défaut, sans cadre. */}
          <section>
            <button
              type="button"
              aria-expanded={showDetails}
              onClick={() => setShowDetails((value) => !value)}
              className="-ml-1 flex items-center gap-1 rounded-md px-1 py-1 text-left text-sm font-semibold hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <DisclosureIcon open={showDetails} />
              {t("form.moreDetails")}
            </button>

            {showDetails && (
              <div className="space-y-4 pt-3">
                {/* Chaque champ sous son titre. */}
                <div className="space-y-2">
                  <Label htmlFor="relation-intensity">
                    {t("intensity.label")} · {t(`intensity.${draft.intensity}` as "intensity.1")}
                  </Label>
                  <NumberStepper
                    id="relation-intensity"
                    value={draft.intensity}
                    min={1}
                    max={5}
                    disabled={busy}
                    format={(value) => `${value} / 5`}
                    onChange={(value) => value !== null && set("intensity", Math.round(value) as typeof draft.intensity)}
                    size="sm"
                    valueClassName="w-14"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="relation-sentiment">{t("form.sentiment")}</Label>
                  <select
                    id="relation-sentiment"
                    value={draft.sentiment}
                    disabled={busy}
                    onChange={(e) => set("sentiment", e.target.value as typeof draft.sentiment)}
                    className={cn(fieldClass, "h-9")}
                  >
                    {SENTIMENTS.map((sentiment) => (
                      <option key={sentiment} value={sentiment}>
                        {t(`sentiments.${sentiment}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{t("form.period")}</legend>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <Label htmlFor="relation-since" className="text-xs text-muted-foreground">
                        {t("form.since")}
                      </Label>
                      {nodeSelect("relation-since", draft.sinceNode, (value) => set("sinceNode", value), t("form.start"))}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="relation-until" className="text-xs text-muted-foreground">
                        {t("form.until")}
                      </Label>
                      {nodeSelect("relation-until", draft.untilNode, (value) => set("untilNode", value), t("form.end"))}
                    </div>
                  </div>
                </fieldset>

                <div className="space-y-2">
                  <Label htmlFor="relation-description">{t("form.description")}</Label>
                  <textarea
                    id="relation-description"
                    rows={3}
                    value={draft.description}
                    maxLength={5000}
                    disabled={busy}
                    placeholder={t("form.descriptionPlaceholder")}
                    onChange={(e) => set("description", e.target.value)}
                    className={cn(fieldClass, "resize-y py-2 leading-6")}
                  />
                </div>
              </div>
            )}
          </section>

          <FormErrorLine message={error} className="my-0" />
        </div>

        {/* Pied, hors de l'inspecteur seulement : là, « Enregistrer » et « Rompre » sont dans la barre du bas de la fiche. */}
        {!inPanel && (
          <div className="flex items-center gap-2 border-t px-4 py-2.5">
            {relationId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mr-auto text-destructive hover:text-destructive"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                <Unlink />
                {t("form.delete")}
              </Button>
            )}

            {!relationId && <span className="mr-auto" />}

            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
              {t("form.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy && <LoadingDots />}
              {relationId ? t("form.save") : t("form.create")}
            </Button>
          </div>
        )}
      </form>
      {!inPanel && <PanelLeftEdge panel={panelWidth} />}
    </div>
  );

  const drawer = (
    <div className={cn("z-(--z-dialog) flex justify-end", host ? "absolute inset-0" : "fixed inset-0")}>
      {/* Voile léger : un clic à côté ferme le panneau. */}
      <button type="button" aria-label={t("form.cancel")} tabIndex={-1} onClick={() => !busy && onClose()} className="flex-1 cursor-default bg-background/30" />
      {panel}
    </div>
  );

  // « Rompre » : la petite fenêtre de confirmation, comme pour supprimer une fiche.
  const confirm = (
    <Dialog role="alertdialog" open={open && confirmDelete} onOpenChange={(next) => !next && !busy && setConfirmDelete(false)}>
      <DialogHeader>
        <DialogTitle>{t("form.deleteConfirm")}</DialogTitle>
        <DialogDescription>{t("form.deleteDescription")}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
          {t("form.cancel")}
        </Button>
        <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
          {busy && <LoadingDots />}
          {t("form.delete")}
        </Button>
      </DialogFooter>
    </Dialog>
  );

  if (inPanel)
    return (
      <>
        {slot?.element ? createPortal(panel, slot.element) : null}
        {confirm}
      </>
    );

  return (
    <>
      <span ref={anchorRef} hidden />
      {confirm}
      {host ? createPortal(drawer, host) : fullscreen || tabPanel === null ? drawer : null}
    </>
  );
}
