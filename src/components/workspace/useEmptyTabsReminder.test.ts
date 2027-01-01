// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_TABS_REMINDER_DELAY, emptyTabsReminderHidden, useEmptyTabsReminder } from "./useEmptyTabsReminder";
import { useToastStore } from "@/stores/toastStore";

const toasts = () => useToastStore.getState().toasts;

describe("rappel de l'espace de travail vide", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("s'affiche après 45 s sans onglet, pas avant", () => {
    renderHook(() => useEmptyTabsReminder(true));

    act(() => void vi.advanceTimersByTime(EMPTY_TABS_REMINDER_DELAY - 1));
    expect(toasts()).toHaveLength(0);

    act(() => void vi.advanceTimersByTime(1));
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0].action).toBeDefined();
  });

  it("ne s'affiche pas si un onglet est ouvert", () => {
    renderHook(() => useEmptyTabsReminder(false));
    act(() => void vi.advanceTimersByTime(EMPTY_TABS_REMINDER_DELAY * 2));
    expect(toasts()).toHaveLength(0);
  });

  it("disparaît quand un onglet s'ouvre", () => {
    const { rerender } = renderHook(({ empty }) => useEmptyTabsReminder(empty), { initialProps: { empty: true } });
    act(() => void vi.advanceTimersByTime(EMPTY_TABS_REMINDER_DELAY));
    expect(toasts()).toHaveLength(1);

    rerender({ empty: false });
    expect(toasts()).toHaveLength(0);
  });

  it("« Ne plus revoir » le retire pour de bon", async () => {
    const { rerender } = renderHook(({ empty }) => useEmptyTabsReminder(empty), { initialProps: { empty: true } });
    act(() => void vi.advanceTimersByTime(EMPTY_TABS_REMINDER_DELAY));

    await act(async () => {
      await toasts()[0].action?.run();
    });
    expect(emptyTabsReminderHidden()).toBe(true);
    expect(toasts()).toHaveLength(0);

    rerender({ empty: false });
    rerender({ empty: true });
    act(() => void vi.advanceTimersByTime(EMPTY_TABS_REMINDER_DELAY * 2));
    expect(toasts()).toHaveLength(0);
  });
});
