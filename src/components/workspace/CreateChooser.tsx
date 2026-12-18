import { useTranslation } from "react-i18next";
import { Drama, Flag, ListTree, MapPin, NotebookText, Package, PawPrint, StickyNote, UserPlus, Zap, type LucideIcon } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { readStored, writeStored } from "@/lib/storage";
import { loose } from "@/i18n/loose";

/** Dernier type créé depuis cette fenêtre : proposé en premier la fois suivante. */
const LAST_KEY = "ganis.createChooser.last";

function readLast(): string | null {
  try {
    return readStored(LAST_KEY);
  } catch {
    return null;
  }
}

const CHOICES: Array<{ id: string; feature: string; icon: LucideIcon; key: string }> = [
  { id: "character", feature: "characters.create", icon: UserPlus, key: "1" },
  { id: "location", feature: "locations.create", icon: MapPin, key: "2" },
  { id: "structure", feature: "structure.plan", icon: ListTree, key: "3" },
  { id: "note", feature: "notes.create", icon: NotebookText, key: "4" },
  { id: "sticky", feature: "notes.wall", icon: StickyNote, key: "5" },
];

/** Modules facultatifs : proposés seulement s'ils sont activés. */
const WORLD_CHOICES = {
  item: { id: "item", feature: "items.create", icon: Package, key: "6" },
  species: { id: "species", feature: "species.create", icon: PawPrint, key: "7" },
  faction: { id: "faction", feature: "factions.create", icon: Flag, key: "8" },
  people: { id: "people", feature: "peoples.create", icon: Drama, key: "9" },
  magic: { id: "magic", feature: "magic.create", icon: Zap, key: "0" },
};

interface CreateChooserProps {
  /** Objets, faune et flore, factions activés pour le projet. */
  world?: { item?: boolean; species?: boolean; faction?: boolean; people?: boolean; magic?: boolean };
  open: boolean;
  onClose: () => void;
  onOpenFeature: (featureId: string) => void;
}

/**
 * « Que voulez-vous créer ? » : Ctrl+N dans un module sans création propre
 * (Détails, Recherche, paramètres). Touches 1 à 9, puis 0, pour choisir au clavier.
 */
export function CreateChooser({ world = {}, open, onClose, onOpenFeature }: CreateChooserProps) {
  const choices = [
    ...CHOICES,
    ...(world.item ? [WORLD_CHOICES.item] : []),
    ...(world.species ? [WORLD_CHOICES.species] : []),
    ...(world.faction ? [WORLD_CHOICES.faction] : []),
    ...(world.people ? [WORLD_CHOICES.people] : []),
    ...(world.magic ? [WORLD_CHOICES.magic] : []),
  ];
  const { t } = useTranslation("menus");
  const tt = loose(t);

  // Choix mis en avant (le dernier fait) : il a le focus, Entrée le valide.
  const last = readLast();
  const suggested = choices.some((choice) => choice.id === last) ? last : null;

  function choose(feature: string) {
    const choice = choices.find((item) => item.feature === feature);
    try {
      if (choice) writeStored(LAST_KEY, choice.id);
    } catch {
      /* stockage indisponible : pas de suggestion */
    }
    onClose();
    onOpenFeature(feature);
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} className="max-w-md">
      <div
        onKeyDown={(event) => {
          const choice = choices.find((item) => item.key === event.key);
          if (choice) {
            event.preventDefault();
            choose(choice.feature);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("create.title")}</DialogTitle>
          <DialogDescription>{t("create.description")}</DialogDescription>
        </DialogHeader>
        <ul className="mt-4 space-y-1">
          {choices.map((choice) => {
            const Icon = choice.icon;
            return (
              <li key={choice.id}>
                <button
                  type="button"
                  autoFocus={choice.id === suggested}
                  onClick={() => choose(choice.feature)}
                  className={cn(
                    "flex h-11 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm hover:border-primary/50 hover:bg-accent",
                    choice.id === suggested && "border-primary/60 bg-primary/5",
                  )}
                >
                  <Icon className={cn("size-4", choice.id === suggested ? "text-primary" : "text-muted-foreground")} />
                  <span className="flex-1">{tt(`create.${choice.id}`)}</span>
                  {choice.id === suggested && <span className="text-xs text-muted-foreground">{t("create.last")}</span>}
                  <kbd className="rounded border bg-muted px-1.5 text-xs text-muted-foreground">{choice.key}</kbd>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
