import { NumberStepper } from "@/components/common/NumberStepper";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flame, PenLine, RotateCcw } from "lucide-react";
import { ProgressBar } from "@/components/novel/NovelSheetCards";
import { errorText } from "@/lib/errors";
import { notifyError } from "@/lib/notify";
import { goalPercent } from "@/lib/novel";
import { cn } from "@/lib/utils";
import { sessionWords, useWritingStore } from "@/stores/writingStore";

/*
 * Mots écrits aujourd'hui (roman) : barre d'état, en-tête du texte agrandi
 * et carte « Aujourd'hui » du suivi de rédaction. Les chiffres viennent de
 * `writingStore`, relus après chaque enregistrement d'un texte.
 */

function useToday() {
  const projectId = useWritingStore((s) => s.projectId);
  const stats = useWritingStore((s) => s.stats);
  const session = useWritingStore((s) => s.session);
  return { projectId, stats, session, sessionWords: sessionWords(stats, session) };
}

/** Barre d'état : « 640 / 1 000 aujourd'hui ». */
export function WritingTodayStatus() {
  const { t } = useTranslation("novel");
  const { stats, sessionWords: session } = useToday();
  if (!stats) return null;
  const words = Math.max(0, stats.wordsToday);
  const reached = stats.dailyGoal !== null && words >= stats.dailyGoal;
  return (
    <span className={cn("flex items-center gap-1 tabular-nums", reached && "text-success")} title={t("today.sessionHint", { count: session })}>
      <PenLine className="h-3 w-3" aria-hidden="true" />
      {stats.dailyGoal
        ? t("today.statusGoal", { words: words.toLocaleString(), goal: stats.dailyGoal.toLocaleString() })
        : t("today.status", { count: words, words: words.toLocaleString() })}
    </span>
  );
}

/** En-tête du texte agrandi : mots du jour et barre vers l'objectif. */
export function WritingTodayInline() {
  const { t } = useTranslation("novel");
  const { stats } = useToday();
  if (!stats) return null;
  const words = Math.max(0, stats.wordsToday);
  const percent = goalPercent(words, stats.dailyGoal);
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
      {stats.dailyGoal
        ? t("today.statusGoal", { words: words.toLocaleString(), goal: stats.dailyGoal.toLocaleString() })
        : t("today.status", { count: words, words: words.toLocaleString() })}
      {percent !== null && <ProgressBar percent={percent} className="w-20" />}
    </span>
  );
}

/** Heure courte (« 14:32 »). */
function clock(ms: number, language: string) {
  return new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
}

/** Carte « Aujourd'hui » du suivi de rédaction. */
export function WritingTodayCard({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation("novel");
  const { stats, session, sessionWords: sessionCount } = useToday();
  const setGoal = useWritingStore((s) => s.setGoal);
  const newSession = useWritingStore((s) => s.newSession);
  const [draft, setDraft] = useState("");
  // Erreurs en notification : la page ne bouge pas.
  const setError = (message: string | null) => {
    if (message) notifyError(message, "novel:today");
  };

  useEffect(() => setDraft(stats?.dailyGoal ? String(stats.dailyGoal) : ""), [stats?.dailyGoal]);

  if (!stats) return null;
  const words = Math.max(0, stats.wordsToday);
  const goal = stats.dailyGoal;
  const percent = goalPercent(words, goal);
  const max = Math.max(goal ?? 0, ...stats.days.map((d) => d.words), 1);

  async function commit(text = draft) {
    const value = text.trim() === "" ? null : Number.parseInt(text, 10);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setDraft(goal ? String(goal) : "");
      return;
    }
    if ((value || null) === goal) return;
    setError(null);
    try {
      await setGoal(projectId, value || null);
    } catch (e) {
      setError(errorText(e));
    }
  }

  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${day}T12:00:00`));

  const active = stats.days.some((d) => d.words > 0);
  const reached = goal !== null && words >= goal;
  const stat = "min-w-0 space-y-1";
  const statLabel = "text-xs font-medium uppercase tracking-wide text-muted-foreground";
  const statValue = "truncate text-2xl font-semibold tabular-nums";

  // Même structure que la carte « Manuscrit » : en-tête, chiffres, barre.
  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <h2 className="font-semibold">{t("today.title")}</h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("today.goal")}
          <NumberStepper
            value={goal ?? 0}
            min={0}
            step={100}
            allowEmpty
            placeholder={t("today.goalPlaceholder")}
            aria-label={t("today.goal")}
            onChange={(value) => {
              const text = value === null ? "" : String(Math.round(value));
              setDraft(text);
              void commit(text);
            }}
            size="sm"
            valueClassName="w-14"
          />
        </label>
      </header>

      <div className="space-y-4 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className={stat}>
            <p className={statLabel}>{t("today.written")}</p>
            <p className={cn(statValue, reached && "text-success")}>{words.toLocaleString()}</p>
          </div>
          <div className={stat}>
            <p className={cn(statLabel, "flex items-center gap-1")}>
              {t("today.sessionLabel")}
              <button
                type="button"
                onClick={newSession}
                aria-label={t("today.newSession")}
                title={t("today.newSessionHint")}
                className="-my-1 flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="size-3" />
              </button>
            </p>
            <p className={statValue} title={session ? t("today.since", { time: clock(session.startedAt, i18n.language) }) : undefined}>
              {sessionCount.toLocaleString()}
            </p>
          </div>
          <div className={stat}>
            <p className={statLabel}>{t("today.streakLabel")}</p>
            <p
              className={cn(statValue, "flex items-center gap-1.5", stats.streak === 0 && "text-muted-foreground")}
              title={stats.bestStreak > stats.streak ? t("today.best", { count: stats.bestStreak }) : undefined}
            >
              {stats.streak > 0 && <Flame className="size-5 text-warning" aria-hidden="true" />}
              {t("today.days", { count: stats.streak })}
            </p>
          </div>
        </div>

        {percent !== null && goal ? (
          <div className="space-y-1.5">
            {!reached && <ProgressBar percent={percent} className="h-2" />}
            <p className={cn("text-sm tabular-nums", reached ? "text-success" : "text-muted-foreground")}>
              {reached ? t("today.reached") : t("today.remaining", { value: (goal - words).toLocaleString() })}
            </p>
          </div>
        ) : null}

        {/* 30 derniers jours : rien tant qu'aucun mot n'a été écrit. */}
        {active && (
          <figure className="border-t pt-4">
            <figcaption className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("today.recent")}</figcaption>
            <div className="relative flex h-20 items-end gap-[3px]" role="img" aria-label={t("today.recent")}>
              {goal ? (
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/30"
                  style={{ bottom: `${(goal / max) * 100}%` }}
                  aria-hidden="true"
                />
              ) : null}
              {stats.days.map((day) => {
                const value = Math.max(0, day.words);
                const met = goal !== null && value >= goal;
                return (
                  <div key={day.day} className="relative flex h-full flex-1 items-end" title={`${dayLabel(day.day)} · ${t("words", { count: value })}`}>
                    <div
                      className={cn(
                        "w-full rounded-t-sm",
                        met ? "bg-success" : value > 0 ? "bg-primary/70" : "bg-transparent",
                        day.day === stats.today && value > 0 && "ring-2 ring-primary/40 ring-offset-1 ring-offset-card",
                      )}
                      style={{ height: value > 0 ? `${Math.max(4, (value / max) * 100)}%` : "0" }}
                    />
                  </div>
                );
              })}
            </div>
          </figure>
        )}
      </div>
    </section>
  );
}
