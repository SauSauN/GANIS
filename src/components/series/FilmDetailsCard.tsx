import { UnreadableNotice } from "@/components/common/UnreadableNotice";
import { NumberStepper } from "@/components/common/NumberStepper";
import { InfoTip } from "@/components/common/InfoTip";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EMPTY_FILM } from "@/lib/series";
import type { FilmDetails } from "@/types";
import { fieldClass as sharedField } from "@/components/ui/field";

const input = sharedField("md");
const textarea =
  "w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

interface FilmDetailsCardProps {
  /** Fiche enregistrée (`null` pendant le chargement). */
  details: FilmDetails | null;
  /** Enregistre les champs changés (les enregistrements se suivent, voir `saveFilm`). */
  onSave: (changes: Partial<FilmDetails>) => void;
}

/** Textes du dossier du film, plus longs. */
const DOSSIER: Array<{ key: "pitch" | "intention"; rows: number }> = [
  { key: "pitch", rows: 3 },
  { key: "intention", rows: 6 },
];

/**
 * Fiche du film entier, premier onglet du Suivi du film, en deux cartes :
 * l'essentiel (logline, durée visée et scénariste, imprimés sur la page de
 * titre de l'export), puis les textes du dossier du film (pitch et note
 * d'intention, exportés avec le synopsis du projet, le séquencier et le
 * traitement). Chaque champ s'enregistre quand on le quitte.
 */
export function FilmDetailsCard({ details, onSave }: FilmDetailsCardProps) {
  const { t } = useTranslation("series");
  const baseId = useId();
  const saved = details ?? EMPTY_FILM;
  const [logline, setLogline] = useState(saved.logline);
  const [writer, setWriter] = useState(saved.writer);
  const [goal, setGoal] = useState(saved.runtimeGoal ? String(saved.runtimeGoal) : "");

  useEffect(() => setLogline(saved.logline), [saved.logline]);
  useEffect(() => setWriter(saved.writer), [saved.writer]);
  useEffect(() => setGoal(saved.runtimeGoal ? String(saved.runtimeGoal) : ""), [saved.runtimeGoal]);
  const [dossier, setDossier] = useState({ pitch: saved.pitch, intention: saved.intention });
  useEffect(() => setDossier({ pitch: saved.pitch, intention: saved.intention }), [saved.pitch, saved.intention]);

  // Dernières valeurs demandées, enregistrées ou non : un champ validé avec
  // Entrée puis quitté ne part pas deux fois.
  const latest = useRef<FilmDetails>(saved);
  useEffect(() => {
    if (details) latest.current = details;
  }, [details]);

  function save(changes: Partial<FilmDetails>) {
    latest.current = { ...latest.current, ...changes };
    onSave(changes);
  }

  function commitGoal(text = goal) {
    const value = text.trim() === "" ? null : Number.parseInt(text, 10);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setGoal(saved.runtimeGoal ? String(saved.runtimeGoal) : "");
      return;
    }
    if ((value || null) !== latest.current.runtimeGoal) save({ runtimeGoal: value || null });
  }

  // Les champs restent ouverts pendant un enregistrement : ils passent en file.
  const disabled = details === null;

  return (
    <div className="space-y-6">
      {details?.damaged && <UnreadableNotice />}

      <section className="rounded-xl border bg-card shadow-sm" aria-labelledby={`${baseId}-essentials`}>
        <header className="flex items-center gap-1.5 border-b px-5 py-4">
          <h2 id={`${baseId}-essentials`} className="font-semibold">
            {t("film.details.essentials")}
          </h2>
          <InfoTip>{t("film.details.description")}</InfoTip>
        </header>
        <div className="space-y-5 px-5 py-5">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t("episode.logline")}</span>
            <textarea
              rows={3}
              value={logline}
              disabled={disabled}
              placeholder={t("film.details.loglinePlaceholder")}
              onChange={(e) => setLogline(e.target.value)}
              onBlur={() => logline !== latest.current.logline && save({ logline })}
              className={textarea}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="block text-sm font-medium">{t("episode.writer")}</span>
              <input
                value={writer}
                maxLength={300}
                disabled={disabled}
                placeholder={t("film.details.writerPlaceholder")}
                onChange={(e) => setWriter(e.target.value)}
                onBlur={() => writer.trim() !== latest.current.writer && save({ writer })}
                onKeyDown={(e) => e.key === "Enter" && writer.trim() !== latest.current.writer && save({ writer })}
                className={input}
              />
            </label>
            <label className="space-y-1.5">
              <span className="block text-sm font-medium">{t("episode.runtimeGoal")}</span>
              <NumberStepper
                value={saved.runtimeGoal ?? null}
                min={0}
                step={5}
                allowEmpty
                disabled={disabled}
                placeholder={t("film.details.runtimeGoalPlaceholder")}
                aria-label={t("episode.runtimeGoal")}
                onChange={(value) => {
                  const text = value === null ? "" : String(Math.round(value));
                  setGoal(text);
                  commitGoal(text);
                }}
                valueClassName="w-16"
              />
            </label>
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card shadow-sm" aria-labelledby={`${baseId}-dossier`}>
        <header className="border-b px-5 py-4">
          <h2 id={`${baseId}-dossier`} className="font-semibold">
            {t("dossier.subtitle")}
          </h2>
        </header>
        <div className="space-y-5 px-5 py-5">
          {DOSSIER.map(({ key, rows }) => (
            <div key={key} className="space-y-1.5">
              {/* Le « i » est à côté de l'intitulé, pas dedans : cliquer sur l'intitulé doit aller dans le champ. */}
              <div className="flex items-center gap-1.5">
                <label htmlFor={`${baseId}-${key}`} className="text-sm font-medium">
                  {t(`dossier.fields.${key}`)}
                </label>
                <InfoTip>{t(`dossier.hints.${key}`)}</InfoTip>
              </div>
              <textarea
                id={`${baseId}-${key}`}
                rows={rows}
                value={dossier[key]}
                disabled={disabled}
                placeholder={t(`dossier.placeholders.${key}`)}
                onChange={(e) => setDossier((d) => ({ ...d, [key]: e.target.value }))}
                onBlur={() => dossier[key] !== latest.current[key] && save({ [key]: dossier[key] })}
                className={textarea}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
