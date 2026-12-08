import { useEffect, useState } from "react";
import { useProjectCharacters } from "@/stores/characterStore";
import { useProjectGlossary } from "@/stores/glossaryStore";
import { useProjectLocations } from "@/stores/locationStore";
import { useProjectNotes, useProjectStickies } from "@/stores/noteStore";
import { useProjectPlot } from "@/stores/plotStore";
import { useProjectStructureData } from "@/stores/structureStore";

/*
 * Préchargement discret des modules principaux, une fois le projet ouvert :
 * l'un après l'autre, quand l'interface n'a rien d'autre à faire. Rien ne
 * s'affiche et rien n'attend : un écran ouvert avant reste servi d'abord
 * (son propre chargement passe devant), et les suivants trouvent leurs
 * données déjà là.
 *
 * Chaque étape utilise le crochet du module lui-même : il ne charge que si
 * les données manquent, et ne recharge pas ce qu'un écran a déjà chargé.
 */

function Structure({ projectId }: { projectId: string }) {
  useProjectStructureData(projectId);
  return null;
}
function Characters({ projectId }: { projectId: string }) {
  useProjectCharacters(projectId);
  return null;
}
function Locations({ projectId }: { projectId: string }) {
  useProjectLocations(projectId);
  return null;
}
function Notes({ projectId }: { projectId: string }) {
  useProjectNotes(projectId);
  return null;
}
function Plot({ projectId }: { projectId: string }) {
  useProjectPlot(projectId);
  return null;
}
function Glossary({ projectId }: { projectId: string }) {
  useProjectGlossary(projectId);
  return null;
}
function Stickies({ projectId }: { projectId: string }) {
  useProjectStickies(projectId);
  return null;
}

/** Ordre de préchargement : d'abord ce qui sert le plus souvent. */
const STEPS = [Structure, Characters, Locations, Notes, Plot, Glossary, Stickies];

/** Délai avant la première étape : l'ouverture du projet passe avant (ms). */
const FIRST_DELAY = 1500;

/** Attente maximale d'un moment calme, entre deux étapes (ms). */
const IDLE_TIMEOUT = 3000;

/** Rappel quand le navigateur est inactif (ou après un délai, à défaut). */
function whenIdle(callback: () => void, timeout: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(callback, { timeout });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(callback, Math.min(timeout, 200));
  return () => window.clearTimeout(handle);
}

export function ProjectPrefetch({ projectId }: { projectId: string }) {
  const [stage, setStage] = useState({ projectId, count: 0 });
  // Autre projet : on recommence depuis le début.
  const count = stage.projectId === projectId ? stage.count : 0;

  useEffect(() => {
    if (count >= STEPS.length) return;
    let cancelIdle: (() => void) | null = null;
    const timer = window.setTimeout(
      () => {
        cancelIdle = whenIdle(() => setStage({ projectId, count: count + 1 }), IDLE_TIMEOUT);
      },
      count === 0 ? FIRST_DELAY : 0,
    );
    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [projectId, count]);

  return (
    <>
      {STEPS.slice(0, count).map((Step, index) => (
        <Step key={index} projectId={projectId} />
      ))}
    </>
  );
}
