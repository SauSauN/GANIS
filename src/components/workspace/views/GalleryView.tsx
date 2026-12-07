import { ProjectGalleryBoard } from "@/components/gallery/ProjectGalleryBoard";
import type { WorkspaceFeature } from "@/components/workspace/modules";
import type { Project } from "@/types";

/**
 * Onglet « Galerie » du module Détails : les images de l'univers et de
 * l'histoire (affiches, cartes du monde, ambiances, croquis…), rangées en
 * dossiers. Le logo du projet (affiché sur l'accueil, à côté du nom) est
 * dans le dossier système « Logo ». Comme le mur de post-it, ses boutons
 * sont dans une barre collée en haut de la page.
 */
export function GalleryView({ project, feature }: { project: Project; feature: WorkspaceFeature }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{feature.label}</h1>
      <ProjectGalleryBoard projectId={project.id} info={feature.description} />
    </main>
  );
}
