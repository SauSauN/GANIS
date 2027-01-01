import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getEmptyTabsReminder, setEmptyTabsReminder } from "@/lib/preferences";
import { toast, useToastStore } from "@/stores/toastStore";

/**
 * Rappel de l'espace de travail vide.
 *
 * Quand aucun onglet n'est ouvert depuis 45 secondes, un message en bas de
 * l'écran rappelle de choisir une fonctionnalité dans le panneau de gauche.
 * « Ne plus revoir » : l'auteur a compris, le rappel ne revient plus sur cet
 * appareil, sauf s'il le réactive dans Paramètres généraux › Notifications.
 */

const TOAST_KEY = "empty-tabs-reminder";
export const EMPTY_TABS_REMINDER_DELAY = 45_000;

export function emptyTabsReminderHidden(): boolean {
  return !getEmptyTabsReminder();
}

/** Retire le rappel s'il est affiché (un onglet vient de s'ouvrir). */
function dismissReminder() {
  const { toasts, dismiss } = useToastStore.getState();
  for (const item of toasts) if (item.key === TOAST_KEY) dismiss(item.id);
}

export function useEmptyTabsReminder(empty: boolean) {
  const { t } = useTranslation("workspace");

  useEffect(() => {
    if (!empty || emptyTabsReminderHidden()) return;

    const timer = window.setTimeout(() => {
      if (emptyTabsReminderHidden()) return;
      toast({
        key: TOAST_KEY,
        message: t("empty.reminder"),
        duration: 12_000,
        action: {
          label: t("empty.neverShow"),
          run: () => {
            setEmptyTabsReminder(false);
            dismissReminder();
          },
        },
      });
    }, EMPTY_TABS_REMINDER_DELAY);

    return () => {
      window.clearTimeout(timer);
      dismissReminder();
    };
  }, [empty, t]);
}
