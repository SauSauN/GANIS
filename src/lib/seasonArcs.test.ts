import { describe, expect, it } from "vitest";
import { normalizePlot } from "@/lib/plot";
import { seasonArcGrid } from "@/lib/seasonArcs";
import type { StructureNode } from "@/types";

let clock = 0;
function node(id: string, parentId: string | null, level: number, position: number, extra: Partial<StructureNode> = {}): StructureNode {
  clock += 1;
  const date = `2026-10-20T10:00:${String(clock).padStart(2, "0")}Z`;
  return {
    id,
    parentId,
    level,
    title: id,
    summary: "",
    position,
    numbered: true,
    number: null,
    contentWords: 0,
    wordGoal: null,
    writingStatus: null,
    narrativePerson: null,
    narrativeTense: null,
    narrativeGoal: "",
    pageGoal: null,
    scriptStatus: null,
    rhythm: null,
    pageTurn: false,
    productionStage: null,
    logline: "",
    runtimeGoal: null,
    episodeStatus: null,
    writer: "",
    scenePlace: null,
    sceneLocationId: null,
    sceneTime: null,
    createdAt: date,
    updatedAt: date,
    ...extra,
  };
}

// Série : saison (0) › épisode (1) › scène (2).
const nodes = [
  node("s1", null, 0, 0),
  node("e1", "s1", 1, 0),
  node("e2", "s1", 1, 1),
  node("e3", "s1", 1, 2),
  node("sc1", "e1", 2, 0),
  node("sc3", "e3", 2, 0),
  node("s2", null, 0, 1),
  node("e4", "s2", 1, 0),
];

const event = (id: string, laneId: string, nodeId: string | null) => ({ id, laneId, row: 0, title: id, nodeId });

describe("arcs de saison", () => {
  const plot = normalizePlot(
    {
      lanes: [
        { id: "b", name: "B", color: "#2b7de9" },
        { id: "a", name: "A", color: "#e0483d", main: true },
        { id: "h", name: "Cachée", color: "#7a8a99", hidden: true },
        { id: "c", name: "Autre saison", color: "#1fa37a" },
      ],
      events: [
        event("x1", "a", "sc1"),
        event("x2", "a", "e1"),
        event("x3", "a", "sc3"),
        event("y1", "b", "e2"),
        event("z1", "h", "sc1"),
        event("w1", "c", "e4"),
        event("n1", "a", null),
      ],
    },
    "Principale",
  );

  it("place chaque événement dans l'épisode de sa scène, trame principale d'abord", () => {
    const grid = seasonArcGrid(nodes, 1, plot, "s1");
    expect(grid.episodes.map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
    expect(grid.rows.map((r) => r.lane.id)).toEqual(["a", "b"]);
    const main = grid.rows[0];
    expect(main.cells.map((c) => c.map((e) => e.id))).toEqual([["x1", "x2"], [], ["x3"]]);
    expect(main.gaps).toBe(1);
    expect(grid.rows[1].gaps).toBe(0);
    expect(grid.unplaced).toBe(1);
  });

  it("ne montre que les épisodes de la saison demandée", () => {
    const grid = seasonArcGrid(nodes, 1, plot, "s2");
    expect(grid.episodes.map((e) => e.id)).toEqual(["e4"]);
    expect(grid.rows.map((r) => r.lane.id)).toEqual(["c"]);
  });
});
