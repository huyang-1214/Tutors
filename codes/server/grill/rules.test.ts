import { describe, expect, it } from "vitest";
import type { GrillProgress, IdeaStatus, Level } from "../../shared/schemas";
import { GrillRuleError } from "../errors";
import { applyGrillEvent, planNextRound } from "./rules";

const ideas = ["i1", "i2", "i3"].map((id) => ({ id }));

const atBriefing: GrillProgress = {
  stage: "briefing",
  sdkSessionId: "c1",
  ideaProgress: [],
  rounds: [],
  sideQuestions: [],
};

describe("Round 1", () => {
  it("starts every idea unseen at Level 1, so it is all Warm-up, one idea per Question, in Briefing order", () => {
    const progress = applyGrillEvent(atBriefing, ideas, {
      type: "roundBuilt",
      questions: ["Q one", "Q two", "Q three"],
    });

    expect(progress.stage).toBe("active");
    expect(progress.ideaProgress).toEqual([
      { ideaId: "i1", status: "unseen", level: 1 },
      { ideaId: "i2", status: "unseen", level: 1 },
      { ideaId: "i3", status: "unseen", level: 1 },
    ]);
    expect(progress.rounds).toEqual([
      {
        number: 1,
        kind: "normal",
        questions: [
          { id: "r1q1", text: "Q one", ideaIds: ["i1"], level: 1, hints: [], gaveUp: false },
          { id: "r1q2", text: "Q two", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false },
          { id: "r1q3", text: "Q three", ideaIds: ["i3"], level: 1, hints: [], gaveUp: false },
        ],
      },
    ]);
  });
});

// Grill after a Round whose one Question is closed, with each idea at the given Status and Level.
function activeWith(standings: [IdeaStatus, Level][]): GrillProgress {
  return {
    ...atBriefing,
    stage: "active",
    ideaProgress: standings.map(([status, level], index) => ({ ideaId: `i${index + 1}`, status, level })),
    rounds: [
      {
        number: 1,
        kind: "normal",
        questions: [
          {
            id: "r1q1",
            text: "Q",
            ideaIds: ["i1"],
            level: 1,
            hints: [],
            gaveUp: false,
            verdicts: [{ ideaId: "i1", verdict: "correct" }],
          },
        ],
      },
    ],
  };
}

const idsUpTo = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `i${index + 1}` }));

describe("planning a normal Round", () => {
  it.each<[string, [IdeaStatus, Level][], [string, Level][]]>([
    [
      "missed, then partial, then unseen, in Briefing order within each, at each idea's Level",
      [
        ["unseen", 1],
        ["partial", 3],
        ["missed", 1],
        ["unseen", 1],
        ["missed", 2],
        ["partial", 2],
      ],
      [
        ["i3", 1],
        ["i5", 2],
        ["i2", 3],
        ["i6", 2],
        ["i1", 1],
      ],
    ],
    [
      "at most five ideas",
      [
        ["unseen", 1],
        ["unseen", 1],
        ["unseen", 1],
        ["unseen", 1],
        ["unseen", 1],
        ["unseen", 1],
        ["unseen", 1],
      ],
      [
        ["i1", 1],
        ["i2", 1],
        ["i3", 1],
        ["i4", 1],
        ["i5", 1],
      ],
    ],
    [
      "no understood idea",
      [
        ["understood", 4],
        ["partial", 3],
        ["understood", 3],
      ],
      [["i2", 3]],
    ],
  ])("picks %s, one idea per Question", (_case, standings, slots) => {
    const plan = planNextRound(activeWith(standings), idsUpTo(standings.length));

    expect(plan).toEqual({
      number: 2,
      kind: "normal",
      slots: slots.map(([ideaId, level]) => ({ ideaIds: [ideaId], level })),
    });
  });
});

const roundOne = applyGrillEvent(atBriefing, ideas, { type: "roundBuilt", questions: ["Q one", "Q two", "Q three"] });

describe("illegal events", () => {
  it.each<[string, GrillProgress, string[]]>([
    ["a new Round while a Question is still open", roundOne, ["Q"]],
    ["a Round with fewer Questions than planned", atBriefing, ["Q one", "Q two"]],
    ["a Round with more Questions than planned", atBriefing, ["Q one", "Q two", "Q three", "Q four"]],
    ["a Round once Grill has finished", { ...activeWith([["understood", 4]]), stage: "finished" }, ["Q"]],
  ])("rejects %s with a rule error", (_case, progress, questions) => {
    expect(() => applyGrillEvent(progress, ideas, { type: "roundBuilt", questions })).toThrow(GrillRuleError);
  });
});
