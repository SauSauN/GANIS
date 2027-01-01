import { describe, expect, it } from "vitest";
import { HEAD, inWindow, metrics, plotWindow, rowsInWindow, scrollToCell, scrollToLane } from "@/components/plot/geometry";

const m = metrics(1);
const view = { left: 0, top: 0, width: 1000, height: 600 + HEAD };

describe("défilement du plateau", () => {
  it("ne bouge pas si la case est déjà entière à l'écran", () => {
    expect(scrollToCell(m, 1, 2, false, 64, view)).toEqual({ left: 0, top: 0 });
  });

  it("amène une case éloignée au bord le plus proche, ou au centre", () => {
    expect(scrollToCell(m, 10, 20, false, 64, view)).toEqual({ left: 11 * m.lane - 936, top: 21 * m.row - 600 });
    expect(scrollToCell(m, 10, 20, true, 64, view)).toEqual({ left: 10 * m.lane - (936 - m.lane) / 2, top: 20 * m.row - (600 - m.row) / 2 });
  });

  it("montre une trame et son premier événement s'ils sont hors de l'écran", () => {
    expect(scrollToLane(m, 1, [2, 50], 64, view)).toEqual({ left: 0, top: 0 });
    const target = scrollToLane(m, 10, [50, 40], 64, view);
    expect(target.left).toBe(10 * m.lane - (936 - m.lane) / 2);
    expect(target.top).toBeLessThan(40 * m.row);
    expect(target.top).toBeGreaterThan(39 * m.row);
  });
});

describe("partie dessinée du plateau", () => {
  const shown = plotWindow({ left: 1000, top: 5000, width: 900, height: 600 });

  it("couvre l'écran avec une marge et avance par paliers", () => {
    expect(shown.left).toBeLessThanOrEqual(700);
    expect(shown.bottom).toBeGreaterThanOrEqual(5900);
    expect(plotWindow({ left: 1010, top: 5010, width: 880, height: 580 })).toEqual(shown);
  });

  it("garde un lien qui traverse l'écran, même si ses deux bouts sont dehors", () => {
    expect(inWindow(shown, 1200, 0, 1300, 20000)).toBe(true);
    expect(inWindow(shown, 1200, 0, 1300, 1000)).toBe(false);
  });

  it("ne donne que les lignes proches, sans sortir du plateau", () => {
    const rows = rowsInWindow(shown, 100, 55);
    expect(rows[0]).toBeGreaterThan(40);
    expect(rows[rows.length - 1]).toBe(54);
  });
});
