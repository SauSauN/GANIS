import { useTranslation } from "react-i18next";
import { Bell, Check } from "lucide-react";
import { InfoTip } from "@/components/common/InfoTip";
import { TitleWithInfo } from "@/components/common/TitleWithInfo";
import { cardClass, cardHeaderActionClass, cardHeaderClass, rowTileClass } from "@/components/settings/styles";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  NOTIFICATION_DURATIONS,
  NOTIFICATION_LAYOUTS,
  NOTIFICATION_POSITIONS,
  setEmptyTabsReminder,
  setNotificationSettings,
  useEmptyTabsReminderEnabled,
  useNotificationSettings,
  type NotificationLayout,
  type NotificationPosition,
} from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";

/** Petit écran avec une notification à l'endroit choisi. */
function PositionSample({ position }: { position: NotificationPosition }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-9 w-14 shrink-0 rounded-md border bg-background p-1",
        position.startsWith("top") ? "items-start" : "items-end",
        position.endsWith("left") ? "justify-start" : position.endsWith("right") ? "justify-end" : "justify-center",
      )}
    >
      <span className="h-1.5 w-5 rounded-full bg-primary" />
    </span>
  );
}

/** Trois messages l'un sous l'autre, ou en pile. */
function LayoutSample({ layout }: { layout: NotificationLayout }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex h-9 w-14 shrink-0 flex-col items-center justify-center rounded-md border bg-background", layout === "list" ? "gap-1" : "gap-px")}
    >
      <span className={cn("rounded-full bg-primary/50", layout === "list" ? "h-1.5 w-9" : "h-0.5 w-5")} />
      <span className={cn("rounded-full bg-primary/70", layout === "list" ? "h-1.5 w-9" : "h-0.5 w-7")} />
      <span className={cn("bg-primary", layout === "list" ? "h-1.5 w-9 rounded-full" : "h-3 w-9 rounded-sm")} />
    </span>
  );
}

/**
 * Section « Notifications » : quels messages s'affichent, à quel endroit et
 * combien de temps. Les erreurs s'affichent toujours : les cacher ferait
 * croire qu'un enregistrement a réussi.
 *
 * Réglage propre à l'appareil, comme l'apparence.
 */
export function NotificationsSection() {
  const { t } = useTranslation("settings");
  const { confirmations, layout, position, duration } = useNotificationSettings();
  const reminder = useEmptyTabsReminderEnabled();

  /** Montre le réglage tout de suite, avec de vrais messages : plusieurs pour voir la pile. */
  const showSample = (shown = layout) => {
    for (let number = 1; number <= (shown === "stack" ? 3 : 1); number++) {
      toast({ tone: "success", message: t("notifications.sample.message", { number }), key: `notification-sample-${number}` });
    }
  };

  return (
    <div className="space-y-8">
      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("notifications.messages.description")}>{t("notifications.messages.title")}</TitleWithInfo>
        </CardHeader>

        <CardContent className="space-y-6 px-6 py-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-1.5">
              <p id="notification-confirmations-label" className="text-sm font-medium">
                {t("notifications.messages.confirmations")}
              </p>
              <InfoTip>{t("notifications.messages.confirmationsInfo")}</InfoTip>
            </div>
            <Switch
              checked={confirmations}
              labelledBy="notification-confirmations-label"
              onClick={() => setNotificationSettings({ confirmations: !confirmations })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t pt-6">
            <div className="flex min-w-0 items-center gap-1.5">
              <p id="notification-reminder-label" className="text-sm font-medium">
                {t("notifications.messages.reminder")}
              </p>
              <InfoTip>{t("notifications.messages.reminderInfo")}</InfoTip>
            </div>
            <Switch checked={reminder} labelledBy="notification-reminder-label" onClick={() => setEmptyTabsReminder(!reminder)} />
          </div>
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className={cardHeaderClass}>
          <TitleWithInfo info={t("notifications.display.description")}>{t("notifications.display.title")}</TitleWithInfo>
          <CardAction className={cardHeaderActionClass}>
            <Button type="button" variant="ghost" size="sm" onClick={() => showSample()}>
              <Bell />
              {t("notifications.sample.show")}
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="space-y-6 px-6 py-6">
          <div className="space-y-3">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">{t("notifications.layout.title")}</p>
              <InfoTip>{t("notifications.layout.description")}</InfoTip>
            </div>
            <div role="radiogroup" aria-label={t("notifications.layout.title")} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {NOTIFICATION_LAYOUTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={layout === value}
                  onClick={() => {
                    setNotificationSettings({ layout: value });
                    showSample(value);
                  }}
                  className={rowTileClass(layout === value)}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <LayoutSample layout={value} />
                    {t(`notifications.layout.options.${value}`)}
                  </span>
                  {layout === value && <Check className="size-4 shrink-0 text-primary" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t pt-6">
            <p className="text-sm font-medium">{t("notifications.position.title")}</p>
            <div role="radiogroup" aria-label={t("notifications.position.title")} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {NOTIFICATION_POSITIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={position === value}
                  onClick={() => {
                    setNotificationSettings({ position: value });
                    showSample();
                  }}
                  className={rowTileClass(position === value)}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <PositionSample position={value} />
                    {t(`notifications.position.options.${value}`)}
                  </span>
                  {position === value && <Check className="size-4 shrink-0 text-primary" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t pt-6">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">{t("notifications.duration.title")}</p>
              <InfoTip>{t("notifications.duration.description")}</InfoTip>
            </div>
            <div role="radiogroup" aria-label={t("notifications.duration.title")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {NOTIFICATION_DURATIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={duration === value}
                  onClick={() => setNotificationSettings({ duration: value })}
                  className={rowTileClass(duration === value)}
                >
                  {t(`notifications.duration.options.${value}`)}
                  {duration === value && <Check className="size-4 shrink-0 text-primary" />}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
