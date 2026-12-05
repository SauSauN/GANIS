/** Frise chronologique : légende, panneau de l'événement et sections du panneau (voir `PlotTimelineView.tsx`). */
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarRange, ChevronLeft, ChevronRight, Columns3, MapPin, TriangleAlert, Users } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { CharacterAvatar } from "@/components/characters/CharacterAvatar";
import { usePlotLinks } from "@/components/plot/usePlotLinks";
import { EventWhenFields } from "@/components/plot/EventWhenFields";
import { Button } from "@/components/ui/button";
import { fullName } from "@/lib/characters";
import { ageAt, DEFAULT_YEAR, eventOf, laneOf, momentNumber, updateWhen, type YearDetail, type PlotData, yearInText } from "@/lib/plot";
import { cn } from "@/lib/utils";

export function LegendItem({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        {mark}
      </span>
      {children}
    </span>
  );
}

/** Fiche de l'événement choisi : trame, années, lieu, âges, navigation. */
export function EventPanel({
  projectId,
  data,
  eventId,
  index,
  total,
  yearText,
  whenText,
  links,
  mutate,
  onPrevious,
  onNext,
  onOpenBoard,
}: {
  projectId: string;
  data: PlotData;
  eventId: string;
  index: number;
  total: number;
  yearText: (year: number) => string;
  whenText: (year: number, detail: YearDetail | null) => string;
  links: ReturnType<typeof usePlotLinks>;
  mutate: (fn: (d: PlotData) => void, key?: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onOpenBoard: () => void;
}) {
  const { t } = useTranslation("plot");
  const event = eventOf(data, eventId)!;
  const lane = laneOf(data, event.laneId);
  const people = [...new Set([event.povId, ...event.characterIds].filter((id): id is string => !!id))]
    .map((id) => links.character(id))
    .filter((c): c is NonNullable<typeof c> => !!c);
  const place = event.locationId ? links.locationName(event.locationId) : null;
  // Durée en années, seulement pour une période qui change d'année.
  const duration = event.year !== null && event.yearEnd !== null && event.yearEnd > event.year ? event.yearEnd - event.year : null;

  return (
    <div className="space-y-4">
      {/* Navigation dans le temps */}
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={onPrevious}
          disabled={index <= 0}
          aria-label={t("timeline.previous")}
          title={`${t("timeline.previous")} (←)`}
        >
          <ChevronLeft />
        </Button>
        <span className="flex-1 text-center text-xs text-muted-foreground tabular-nums">
          {index >= 0 ? t("timeline.position", { index: index + 1, total }) : "—"}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={onNext}
          disabled={index < 0 || index >= total - 1}
          aria-label={t("timeline.next")}
          title={`${t("timeline.next")} (→)`}
        >
          <ChevronRight />
        </Button>
      </div>

      {/* En-tête : trame, titre, années */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="h-1.5" style={{ background: lane?.color }} aria-hidden="true" />
        <div className="space-y-2 p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full" style={{ background: lane?.color }} aria-hidden="true" />
            <span className="truncate">{lane?.name}</span>
            {lane?.hidden && <span>({t("timeline.hiddenLane")})</span>}
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{t("board.moment", { number: momentNumber(event.row) })}</span>
          </p>
          <h2 className="text-base leading-snug font-semibold">{event.title || t("untitled")}</h2>
          <p className={cn("text-lg font-semibold tabular-nums", event.year === null && "text-muted-foreground italic")}>
            {event.year === null ? t("timeline.defaultDate", { year: yearText(DEFAULT_YEAR) }) : whenText(event.year, event.yearDetail)}
            {event.yearEnd !== null && <span className="font-normal text-muted-foreground"> → {whenText(event.yearEnd, event.yearEndDetail)}</span>}
          </p>
          {(event.date || duration !== null || place) && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {event.date && (
                <>
                  <dt className="text-muted-foreground">{t("timeline.date")}</dt>
                  <dd>{event.date}</dd>
                </>
              )}
              {duration !== null && (
                <>
                  <dt className="text-muted-foreground">{t("timeline.span")}</dt>
                  <dd>{t("timeline.years", { count: duration })}</dd>
                </>
              )}
              {place && (
                <>
                  <dt className="text-muted-foreground">{t("timeline.place")}</dt>
                  <dd className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{place}</span>
                  </dd>
                </>
              )}
            </dl>
          )}
          {event.note && <p className="line-clamp-5 text-sm leading-relaxed text-muted-foreground">{event.note}</p>}
        </div>
      </div>

      {/* Sans année : expliquer où il est placé et quoi faire. */}
      {event.year === null && (
        <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-5 text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {t("timeline.noYearNotice", { year: t("timeline.defaultDate", { year: yearText(DEFAULT_YEAR) }) })}
        </p>
      )}

      {/* Quand */}
      <Section title={t("timeline.when")} info={t("timeline.whenHint")} icon={<CalendarRange className="size-4 text-muted-foreground" aria-hidden="true" />}>
        <EventWhenFields
          event={event}
          precision={data.timePrecision}
          idPrefix={`timeline-${event.id}`}
          onChange={(which, patch, key) =>
            mutate((d) => {
              const e = eventOf(d, event.id);
              if (e) updateWhen(e, which, patch);
            }, key)
          }
        />
      </Section>

      {/* Âges */}
      {event.year !== null && (
        <Section title={t("timeline.ages")} icon={<Users className="size-4 text-muted-foreground" aria-hidden="true" />}>
          {people.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("timeline.noCharactersInEvent")}</p>
          ) : (
            <ul className="space-y-1.5">
              {people.map((character) => {
                const born = yearInText(character.fields.birthDate);
                const age = ageAt(born, event.year!);
                return (
                  <li key={character.id} className="flex items-center gap-2">
                    <CharacterAvatar projectId={projectId} character={character} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm">{fullName(character)}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-xs tabular-nums",
                        age !== null ? "bg-primary/10 font-medium text-primary" : "border text-muted-foreground italic",
                      )}
                    >
                      {age !== null ? t("timeline.age", { count: age }) : born === null ? t("timeline.unknownBirth") : t("timeline.notBorn")}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      <Button variant="outline" className="w-full" onClick={onOpenBoard}>
        <Columns3 />
        {t("timeline.openOnBoard")}
      </Button>
    </div>
  );
}

export function Section({ title, info, icon, children }: { title: string; info?: ReactNode; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-1.5">
        {icon}
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h3>
        {info && <InfoTip>{info}</InfoTip>}
      </div>
      {children}
    </section>
  );
}
