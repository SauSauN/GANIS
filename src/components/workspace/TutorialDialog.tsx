import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SameWidth } from "@/components/common/SameWidth";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { featureAvailable, findFeature } from "@/components/workspace/modules";
import { templateForProjectType } from "@/lib/structure";
import { TUTORIALS, tutorialText as text, useTutorialStore, type TutorialId } from "@/lib/tutorials";
import { cn } from "@/lib/utils";
import type { ProjectType } from "@/types";

interface TutorialDialogProps {
  projectType: ProjectType;
  onOpenFeature: (featureId: string) => void;
  /**
   * Vrai si le module facultatif de ce tutoriel est déjà activé dans le
   * projet : l'étape « Activez le module » est alors sautée.
   */
  isModuleEnabled?: (id: TutorialId) => boolean;
}

/**
 * Tutoriel d'un type de projet ou d'un module (voir `lib/tutorials.ts`) :
 * les étapes une à une ; une étape peut ouvrir la fonctionnalité dont elle
 * parle, et le tutoriel se reprend ensuite à la même étape.
 */
export function TutorialDialog({ projectType, onOpenFeature, isModuleEnabled }: TutorialDialogProps) {
  const { t } = useTranslation(["structure", "projects"]);
  const id = useTutorialStore((state) => state.open);
  const startStep = useTutorialStore((state) => state.step);
  const pause = useTutorialStore((state) => state.pause);
  const close = useTutorialStore((state) => state.close);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (id) setStep(startStep);
  }, [id, startStep]);

  const tutorial = id ? TUTORIALS[id] : null;
  // Étape « Activez le module » inutile quand on y est déjà.
  const steps = tutorial && id ? tutorial.steps.filter((item) => !(item.id === "enable" && isModuleEnabled?.(id))) : [];
  const current = steps[step] ?? steps[0];
  if (!id || !tutorial || !current) return null;

  const last = step === steps.length - 1;

  // Noms du découpage de ce type de projet : « Actes, séquences, scènes ».
  const template = templateForProjectType(projectType);
  const [first, ...others] = (["0", "1", "2"] as const).map((level) => t(`structure:templates.${template}.levels.${level}.other`));
  const options = {
    levels: [first, ...others.map((name) => name.toLowerCase())].join(", "),
    type: t(`projects:types.${projectType}`),
  };

  const title = text(`${id}.title`, options);
  // Fonctionnalité dont parle l'étape affichée (bouton « Ouvrir : … » du bas).
  const openId = current.open;
  const feature = openId && featureAvailable(openId, projectType) ? findFeature(openId)?.feature : undefined;

  return (
    <Dialog open onOpenChange={(value) => !value && close()} className="max-w-3xl" guardInput={false}>
      <DialogHeader>
        {/* Fermer : la croix en haut à droite, dans l'en-tête de la fenêtre. */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-primary">{text("progress", { current: step + 1, total: steps.length })}</p>
          <button
            type="button"
            onClick={close}
            aria-label={text("close")}
            title={text("close")}
            className="-mt-2 -mr-2 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text(`${id}.intro`, options)}</DialogDescription>
      </DialogHeader>

      {/* Toutes les étapes dans la même case, une seule visible : la fenêtre
          garde la hauteur de la plus longue, et les boutons ne bougent pas. */}
      <div className="mt-5 grid rounded-lg border bg-muted/30">
        {steps.map(({ id: stepId, icon: Icon }, index) => {
          const stepKey = `${id}.steps.${stepId}`;
          const points = text<unknown>(`${stepKey}.points`, { ...options, returnObjects: true });
          const pointList = Array.isArray(points) ? (points as string[]) : [];
          return (
            <div key={stepId} aria-hidden={index !== step} className={cn("col-start-1 row-start-1 flex gap-4 p-5", index !== step && "invisible")}>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-3">
                <h3 className="font-semibold">{text(`${stepKey}.title`, options)}</h3>
                <p className="text-sm leading-6 text-muted-foreground">{text(`${stepKey}.text`, options)}</p>

                {pointList.length > 0 && (
                  <ul className="space-y-1.5">
                    {pointList.map((point) => (
                      <li key={point} className="flex gap-2 text-sm leading-6">
                        <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Points de progression : un clic va directement à l'étape. */}
      <div className="mt-4 flex justify-center gap-1" role="tablist" aria-label={title}>
        {steps.map((item, index) => {
          const label = text(`${id}.steps.${item.id}.title`, options);
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={index === step}
              aria-label={label}
              title={label}
              onClick={() => setStep(index)}
              className="flex size-6 items-center justify-center"
            >
              <span className={cn("size-2 rounded-full bg-muted-foreground/30 transition-all", index === step && "w-5 bg-primary")} />
            </button>
          );
        })}
      </div>

      <DialogFooter className="mt-6 gap-2">
        {/* « Ouvrir : … » à gauche, loin de la navigation. Sans fonctionnalité
            à ouvrir, la place reste vide : les autres boutons ne bougent pas. */}
        {feature && openId ? (
          <Button
            variant="outline"
            className="sm:mr-auto"
            onClick={() => {
              pause(step);
              onOpenFeature(openId);
            }}
          >
            {text("open", { feature: feature.label })}
            <ArrowUpRight className="ml-1 size-3.5" aria-hidden="true" />
          </Button>
        ) : (
          <span className="hidden sm:mr-auto sm:block" />
        )}
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
          <ChevronLeft className="mr-1 size-4" />
          {text("previous")}
        </Button>
        <Button onClick={() => (last ? close() : setStep(step + 1))}>
          <SameWidth
            active={last ? 1 : 0}
            labels={[
              <>
                {text("next")}
                <ChevronRight className="ml-1 size-4" />
              </>,
              text("finish"),
            ]}
          />
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
