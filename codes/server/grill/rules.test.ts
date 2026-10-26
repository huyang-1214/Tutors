import { describe, expect, it } from "vitest";
import type { GrillProgress, IdeaStatus, Level, Question, Round } from "../../shared/schemas";
import { GrillRuleError } from "../errors";
import {
  applyGrillEvent,
  choiceVerdict,
  planNextRound,
  questionToAnswer,
  questionToHint,
  withChoicesShuffled,
} from "./rules";

const ideas = ["i1", "i2", "i3"].map((id) => ({ id }));

// Open answer Questions as Claude writes them: the text alone.
const written = (...texts: string[]) => texts.map((text) => ({ text }));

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
      writtenIn: "en",
      questions: written("Q one", "Q two", "Q three"),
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
        writtenIn: "en",
        questions: [
          { id: "r1q1", text: "Q one", ideaIds: ["i1"], level: 1, hints: [], gaveUp: false },
          { id: "r1q2", text: "Q two", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false },
          { id: "r1q3", text: "Q three", ideaIds: ["i3"], level: 1, hints: [], gaveUp: false },
        ],
      },
    ]);
  });

  it("keeps a choice Question's parts as written, and an Open answer's text alone", () => {
    const choice = {
      format: "single" as const,
      choices: ["A", "B", "C"],
      correctIndexes: [1],
      explanation: "B is what the sun does.",
      quote: { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } },
    };

    const progress = applyGrillEvent(atBriefing, ideas, {
      type: "roundBuilt",
      writtenIn: "en",
      questions: [{ text: "Q one", choice }, { text: "Q two" }, { text: "Q three" }],
    });

    const [first, second] = progress.rounds[0]?.questions ?? [];
    expect(first).toEqual({
      id: "r1q1",
      text: "Q one",
      ideaIds: ["i1"],
      level: 1,
      ...choice,
      hints: [],
      gaveUp: false,
    });
    expect(second).toEqual({ id: "r1q2", text: "Q two", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false });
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

  it("builds the next Round after the earlier ones, numbering its Questions r<round>q<n> and keeping every standing", () => {
    const before = activeWith([
      ["understood", 4],
      ["partial", 3],
      ["missed", 1],
    ]);

    const progress = applyGrillEvent(before, idsUpTo(3), {
      type: "roundBuilt",
      writtenIn: "en",
      questions: written("Q three", "Q two"),
    });

    expect(progress.stage).toBe("active");
    expect(progress.ideaProgress).toEqual(before.ideaProgress);
    expect(progress.rounds).toEqual([
      ...before.rounds,
      {
        number: 2,
        kind: "normal",
        writtenIn: "en",
        questions: [
          { id: "r2q1", text: "Q three", ideaIds: ["i3"], level: 1, hints: [], gaveUp: false },
          { id: "r2q2", text: "Q two", ideaIds: ["i2"], level: 3, hints: [], gaveUp: false },
        ],
      },
    ]);
  });
});

// Grill after a normal Round with every one of `count` ideas understood at Grill level.
function allUnderstood(count: number): GrillProgress {
  return activeWith(Array.from({ length: count }, (): [IdeaStatus, Level] => ["understood", 4]));
}

// The ideas `i<first>` to `i<last>`, as a slot's ids.
const ideaRange = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, index) => `i${first + index}`);

describe("planning a Final round", () => {
  it.each<[string, number, string[][]]>([
    ["two ideas in one Question", 2, [ideaRange(1, 2)]],
    ["three ideas in one Question", 3, [ideaRange(1, 3)]],
    ["four ideas two by two", 4, [ideaRange(1, 2), ideaRange(3, 4)]],
    ["five ideas as three and two", 5, [ideaRange(1, 3), ideaRange(4, 5)]],
    ["seven ideas as three, two and two", 7, [ideaRange(1, 3), ideaRange(4, 5), ideaRange(6, 7)]],
    ["twelve ideas three by three", 12, [ideaRange(1, 3), ideaRange(4, 6), ideaRange(7, 9), ideaRange(10, 12)]],
    [
      "at most five Questions of three ideas",
      17,
      [ideaRange(1, 3), ideaRange(4, 6), ideaRange(7, 9), ideaRange(10, 12), ideaRange(13, 15)],
    ],
    ["a single idea alone, when the Session has no other", 1, [["i1"]]],
  ])("once every idea is understood, groups %s, Briefing order, at Grill level", (_case, count, groups) => {
    const plan = planNextRound(allUnderstood(count), idsUpTo(count));

    expect(plan).toEqual({ number: 2, kind: "final", slots: groups.map((ideaIds) => ({ ideaIds, level: 4 })) });
  });

  it("builds it as a final Round, moving Grill to its final stage and leaving every standing as it was", () => {
    const before = allUnderstood(4);

    const progress = applyGrillEvent(before, idsUpTo(4), {
      type: "roundBuilt",
      writtenIn: "en",
      questions: written("Link A", "Link B"),
    });

    expect(progress.stage).toBe("final");
    expect(progress.ideaProgress).toEqual(before.ideaProgress);
    expect(progress.rounds.at(-1)).toEqual({
      number: 2,
      kind: "final",
      writtenIn: "en",
      questions: [
        { id: "r2q1", text: "Link A", ideaIds: ["i1", "i2"], level: 4, hints: [], gaveUp: false },
        { id: "r2q2", text: "Link B", ideaIds: ["i3", "i4"], level: 4, hints: [], gaveUp: false },
      ],
    });
  });

  it("plans a normal Round while any idea isn't understood", () => {
    const plan = planNextRound(
      activeWith([
        ["understood", 4],
        ["partial", 3],
        ["understood", 4],
      ]),
      idsUpTo(3),
    );

    expect(plan.kind).toBe("normal");
  });
});

// Grill at the first Final round of `count` understood ideas, its Questions all open.
function inFinalRound(count: number): GrillProgress {
  const before = allUnderstood(count);
  const { slots } = planNextRound(before, idsUpTo(count));
  return applyGrillEvent(before, idsUpTo(count), {
    type: "roundBuilt",
    writtenIn: "en",
    questions: written(...slots.map((_, index) => `Link ${index + 1}`)),
  });
}

type FinalClose = { questionId: string; hint?: boolean; verdicts?: ("correct" | "partial" | "wrong")[] };

// Closes the Final round Questions in turn: graded with one Verdict per tested idea (after a Hint when asked), or
// given up when no Verdicts are listed.
function closeFinal(progress: GrillProgress, count: number, closes: FinalClose[]): GrillProgress {
  return closes.reduce((current, { questionId, hint, verdicts }) => {
    const ideasOf = questionToAnswer(current, questionId).ideaIds;
    const asked = hint ? applyGrillEvent(current, idsUpTo(count), { ...hinted("A nudge."), questionId }) : current;
    if (verdicts === undefined) return applyGrillEvent(asked, idsUpTo(count), { ...gaveUp, questionId });
    return applyGrillEvent(asked, idsUpTo(count), {
      ...graded("correct"),
      questionId,
      verdicts: ideasOf.map((ideaId, index) => ({ ideaId, verdict: verdicts[index] ?? "correct" })),
      ...(verdicts.every((verdict) => verdict === "correct") ? {} : { quote: explanationQuote }),
    });
  }, progress);
}

const understoodAll = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ ideaId: `i${index + 1}`, status: "understood", level: 4 }));

describe("answering a Final round", () => {
  it("passed with every idea covered finishes Grill, every idea still understood", () => {
    const progress = closeFinal(inFinalRound(4), 4, [
      { questionId: "r2q1", verdicts: ["correct", "correct"] },
      { questionId: "r2q2", verdicts: ["correct", "correct"] },
    ]);

    expect(progress.stage).toBe("finished");
    expect(progress.ideaProgress).toEqual(understoodAll(4));
  });

  // r2q1 (i1, i2) is passed; r2q2 (i3, i4) closes the Round as given.
  it.each<[string, FinalClose, [IdeaStatus, Level][], string[]]>([
    [
      "a wrong Verdict",
      { questionId: "r2q2", verdicts: ["correct", "wrong"] },
      [
        ["understood", 4],
        ["understood", 4],
        ["understood", 4],
        ["partial", 3],
      ],
      ["i4"],
    ],
    [
      "a partial Verdict",
      { questionId: "r2q2", verdicts: ["partial", "correct"] },
      [
        ["understood", 4],
        ["understood", 4],
        ["partial", 3],
        ["understood", 4],
      ],
      ["i3"],
    ],
    [
      "a correct Answer after a Hint",
      { questionId: "r2q2", hint: true, verdicts: ["correct", "correct"] },
      [
        ["understood", 4],
        ["understood", 4],
        ["partial", 3],
        ["partial", 3],
      ],
      ["i3", "i4"],
    ],
    [
      "a Give up",
      { questionId: "r2q2" },
      [
        ["understood", 4],
        ["understood", 4],
        ["partial", 3],
        ["partial", 3],
      ],
      ["i3", "i4"],
    ],
  ])(
    "failed by %s sends Grill back to normal Rounds, the failed ideas partial at Apply",
    (_case, close, standings, nextIdeas) => {
      const progress = closeFinal(inFinalRound(4), 4, [
        { questionId: "r2q1", verdicts: ["correct", "correct"] },
        close,
      ]);

      expect(progress.stage).toBe("active");
      expect(progress.ideaProgress).toEqual(
        standings.map(([status, level], index) => ({ ideaId: `i${index + 1}`, status, level })),
      );
      expect(planNextRound(progress, idsUpTo(4))).toEqual({
        number: 3,
        kind: "normal",
        slots: nextIdeas.map((ideaId) => ({ ideaIds: [ideaId], level: 3 })),
      });
    },
  );

  it("drops a failed idea at once, but stays in the Final round while a Question is open", () => {
    const progress = closeFinal(inFinalRound(4), 4, [{ questionId: "r2q1", verdicts: ["wrong", "correct"] }]);

    expect(progress.stage).toBe("final");
    expect(progress.ideaProgress).toEqual([
      { ideaId: "i1", status: "partial", level: 3 },
      ...understoodAll(4).slice(1),
    ]);
  });

  it("passed with ideas left over plans the next Final round on them, pairing a lone leftover with another", () => {
    const progress = closeFinal(
      inFinalRound(16),
      16,
      [1, 2, 3, 4, 5].map((n) => ({ questionId: `r2q${n}`, verdicts: ["correct", "correct", "correct"] })),
    );

    expect(progress.stage).toBe("final");
    expect(progress.ideaProgress).toEqual(understoodAll(16));
    expect(planNextRound(progress, idsUpTo(16))).toEqual({
      number: 3,
      kind: "final",
      slots: [{ ideaIds: ["i16", "i1"], level: 4 }],
    });
  });

  it("covers every idea again in a new series after a failed Final round", () => {
    const failed = closeFinal(inFinalRound(4), 4, [
      { questionId: "r2q1", verdicts: ["correct", "correct"] },
      { questionId: "r2q2", verdicts: ["correct", "wrong"] },
    ]);
    const repaired = closeFinal(
      applyGrillEvent(failed, idsUpTo(4), { type: "roundBuilt", writtenIn: "en", questions: written("Apply i4") }),
      4,
      [{ questionId: "r3q1", verdicts: ["correct"] }],
    );

    expect(planNextRound(repaired, idsUpTo(4))).toEqual({
      number: 4,
      kind: "final",
      slots: [
        { ideaIds: ["i1", "i2"], level: 4 },
        { ideaIds: ["i3", "i4"], level: 4 },
      ],
    });
  });
});

// Grill in Round 1 with its one Question open, on i1 at the given Level, after the given Hints.
function askingAt(level: Level, hints: string[] = []): GrillProgress {
  return {
    ...atBriefing,
    stage: "active",
    ideaProgress: [
      { ideaId: "i1", status: "partial", level },
      { ideaId: "i2", status: "unseen", level: 1 },
    ],
    rounds: [
      {
        number: 1,
        kind: "normal",
        questions: [{ id: "r1q1", text: "Q", ideaIds: ["i1"], level, hints, gaveUp: false }],
      },
    ],
  };
}

const graded = (verdict: "correct" | "partial" | "wrong") => ({
  type: "answerGraded" as const,
  questionId: "r1q1",
  answer: "My answer.",
  verdicts: [{ ideaId: "i1", verdict }],
  feedback: "Feedback.",
});

describe("grading an Answer", () => {
  it.each<[string, "correct" | "partial" | "wrong", Level, string[], IdeaStatus, Level]>([
    ["correct at Warm-up", "correct", 1, [], "partial", 2],
    ["correct at Explain", "correct", 2, [], "partial", 3],
    ["correct at Apply", "correct", 3, [], "understood", 4],
    ["correct at Grill", "correct", 4, [], "understood", 4],
    ["correct at Apply after a Hint", "correct", 3, ["A nudge."], "partial", 3],
    ["partial at Warm-up", "partial", 1, [], "partial", 1],
    ["partial at Explain", "partial", 2, [], "partial", 2],
    ["partial at Apply", "partial", 3, [], "partial", 3],
    ["partial at Grill", "partial", 4, [], "partial", 4],
    ["wrong at Warm-up", "wrong", 1, [], "missed", 1],
    ["wrong at Explain", "wrong", 2, [], "missed", 1],
    ["wrong at Apply", "wrong", 3, [], "missed", 2],
    ["wrong at Grill", "wrong", 4, [], "missed", 3],
  ])("%s leaves the idea %s at the next Level", (_case, verdict, level, hints, status, nextLevel) => {
    const progress = applyGrillEvent(askingAt(level, hints), ideas, graded(verdict));

    expect(progress.ideaProgress).toEqual([
      { ideaId: "i1", status, level: nextLevel },
      { ideaId: "i2", status: "unseen", level: 1 },
    ]);
  });

  it("closes the Question with the Answer, its Verdicts, the feedback and the quote", () => {
    const quote = { text: "Water evaporates.", location: { file: "water.pdf", page: 2 } };

    const progress = applyGrillEvent(askingAt(1), ideas, { ...graded("wrong"), quote });

    expect(progress.rounds[0]?.questions[0]).toEqual({
      id: "r1q1",
      text: "Q",
      ideaIds: ["i1"],
      level: 1,
      hints: [],
      gaveUp: false,
      answer: "My answer.",
      verdicts: [{ ideaId: "i1", verdict: "wrong" }],
      feedback: "Feedback.",
      quote,
    });
    expect(progress.stage).toBe("active");
  });

  it("finds the open Question to answer", () => {
    expect(questionToAnswer(askingAt(2), "r1q1")).toMatchObject({ id: "r1q1", level: 2 });
  });

  it.each<[string, GrillProgress, string]>([
    ["an unknown Question", askingAt(1), "r1q9"],
    ["a closed Question", applyGrillEvent(askingAt(1), ideas, graded("correct")), "r1q1"],
    ["a Question before Grill has a Round", atBriefing, "r1q1"],
  ])("refuses to answer %s with a rule error", (_case, progress, questionId) => {
    expect(() => questionToAnswer(progress, questionId)).toThrow(GrillRuleError);
    expect(() => applyGrillEvent(progress, ideas, { ...graded("correct"), questionId })).toThrow(GrillRuleError);
  });

  it("refuses Verdicts that aren't exactly for the tested ideas", () => {
    const otherIdea = { ...graded("correct"), verdicts: [{ ideaId: "i2", verdict: "correct" as const }] };

    expect(() => applyGrillEvent(askingAt(1), ideas, otherIdea)).toThrow(GrillRuleError);
  });
});

const hinted = (hint: string) => ({ type: "hintGiven" as const, questionId: "r1q1", hint });

describe("asking for a Hint", () => {
  it("adds the Hint to the open Question, after any earlier ones, leaving Levels and Statuses as they were", () => {
    const progress = applyGrillEvent(askingAt(2, ["First nudge."]), ideas, hinted("Second nudge."));

    expect(progress.rounds[0]?.questions[0]).toEqual({
      id: "r1q1",
      text: "Q",
      ideaIds: ["i1"],
      level: 2,
      hints: ["First nudge.", "Second nudge."],
      gaveUp: false,
    });
    expect(progress.ideaProgress).toEqual(askingAt(2).ideaProgress);
  });

  it("finds the open Question with Hints left", () => {
    expect(questionToHint(askingAt(1, ["One.", "Two."]), "r1q1")).toMatchObject({
      id: "r1q1",
      hints: ["One.", "Two."],
    });
  });

  it.each<[string, GrillProgress, string]>([
    ["a fourth Hint", askingAt(1, ["One.", "Two.", "Three."]), "r1q1"],
    ["a Hint on a closed Question", applyGrillEvent(askingAt(1), ideas, graded("correct")), "r1q1"],
    ["a Hint on an unknown Question", askingAt(1), "r1q9"],
  ])("refuses %s with a rule error", (_case, progress, questionId) => {
    expect(() => questionToHint(progress, questionId)).toThrow(GrillRuleError);
    expect(() => applyGrillEvent(progress, ideas, { ...hinted("More."), questionId })).toThrow(GrillRuleError);
  });
});

const explanationQuote = { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } };
const gaveUp = {
  type: "gaveUp" as const,
  questionId: "r1q1",
  explanation: "The sun heats the sea, so water rises as vapour.",
  quote: explanationQuote,
};

describe("giving up", () => {
  it.each<[string, Level, string[], Level]>([
    ["at Warm-up", 1, [], 1],
    ["at Explain", 2, [], 1],
    ["at Apply", 3, [], 2],
    ["at Grill", 4, [], 3],
    ["at Apply after a Hint", 3, ["A nudge."], 2],
  ])("%s counts as wrong: the idea is missed, a Level down", (_case, level, hints, nextLevel) => {
    const progress = applyGrillEvent(askingAt(level, hints), ideas, gaveUp);

    expect(progress.ideaProgress).toEqual([
      { ideaId: "i1", status: "missed", level: nextLevel },
      { ideaId: "i2", status: "unseen", level: 1 },
    ]);
  });

  it("closes the Question with no Answer, a gave-up Verdict per idea, the explanation as feedback and its quote", () => {
    const progress = applyGrillEvent(askingAt(2, ["A nudge."]), ideas, gaveUp);

    expect(progress.rounds[0]?.questions[0]).toEqual({
      id: "r1q1",
      text: "Q",
      ideaIds: ["i1"],
      level: 2,
      hints: ["A nudge."],
      gaveUp: true,
      verdicts: [{ ideaId: "i1", verdict: "gave-up" }],
      feedback: "The sun heats the sea, so water rises as vapour.",
      quote: explanationQuote,
    });
  });

  it("refuses to give up on a closed Question", () => {
    const answered = applyGrillEvent(askingAt(1), ideas, graded("correct"));

    expect(() => applyGrillEvent(answered, ideas, gaveUp)).toThrow(GrillRuleError);
  });
});

describe("scoring a choice Answer", () => {
  it.each<[string, "single" | "multiple", number[], number[], "correct" | "partial" | "wrong"]>([
    ["the right option of a Single choice", "single", [2], [2], "correct"],
    ["a wrong option of a Single choice", "single", [2], [0], "wrong"],
    ["every right option of a Multiple choice and nothing wrong", "multiple", [0, 2, 3], [0, 2, 3], "correct"],
    ["some right options of a Multiple choice and nothing wrong", "multiple", [0, 2, 3], [3, 0], "partial"],
    ["every right option of a Multiple choice and a wrong one", "multiple", [0, 2], [0, 1, 2], "wrong"],
    ["one right option of a Multiple choice and a wrong one", "multiple", [0, 2], [2, 4], "wrong"],
    ["only wrong options of a Multiple choice", "multiple", [0, 2], [1, 3], "wrong"],
  ])("gives %s %s", (_case, format, correctIndexes, picked, verdict) => {
    expect(choiceVerdict({ format, correctIndexes }, picked)).toBe(verdict);
  });
});

const choiceQuote = { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } };

// A choice Question's own parts: options A to E, B and D the right ones of a Multiple choice, B of a Single choice.
const choiceParts = (format: "single" | "multiple") => ({
  format,
  choices: ["A", "B", "C", "D", "E"],
  correctIndexes: format === "single" ? [1] : [1, 3],
  explanation: "B and D are what the sun does.",
  quote: choiceQuote,
});

// Grill in Round 1 with its one Question open as a choice Question, on i1 at the given Level, after the given Hints.
function choiceAskingAt(format: "single" | "multiple", level: Level, hints: string[] = []): GrillProgress {
  const progress = askingAt(level, hints);
  return {
    ...progress,
    rounds: progress.rounds.map((round) => ({
      ...round,
      questions: round.questions.map((question) => ({ ...question, ...choiceParts(format) })),
    })),
  };
}

const picked = (...indexes: number[]) => ({ type: "choicesPicked" as const, questionId: "r1q1", picked: indexes });

describe("answering a choice Question", () => {
  it("closes it with the picks in order, the Verdict, the explanation as feedback and the stored quote", () => {
    const progress = applyGrillEvent(choiceAskingAt("multiple", 2), ideas, picked(3, 1));

    expect(progress.rounds[0]?.questions[0]).toEqual({
      id: "r1q1",
      text: "Q",
      ideaIds: ["i1"],
      level: 2,
      hints: [],
      gaveUp: false,
      ...choiceParts("multiple"),
      picked: [1, 3],
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
      feedback: "B and D are what the sun does.",
    });
  });

  it.each<[string, "single" | "multiple", number[], Level, string[], IdeaStatus, Level]>([
    ["a right Single choice at Warm-up", "single", [1], 1, [], "partial", 2],
    ["a wrong Single choice at Explain", "single", [0], 2, [], "missed", 1],
    ["a whole Multiple choice at Apply", "multiple", [1, 3], 3, [], "understood", 4],
    ["a whole Multiple choice at Apply after a Hint", "multiple", [1, 3], 3, ["A nudge."], "partial", 3],
    ["half a Multiple choice at Grill", "multiple", [3], 4, [], "partial", 4],
    ["a Multiple choice with a wrong pick at Grill", "multiple", [1, 2, 3], 4, [], "missed", 3],
  ])("moves the idea as a graded Answer does: %s leaves it %s at the next Level", (_case, ...rest) => {
    const [format, indexes, level, hints, status, nextLevel] = rest;

    const progress = applyGrillEvent(choiceAskingAt(format, level, hints), ideas, picked(...indexes));

    expect(progress.ideaProgress).toEqual([
      { ideaId: "i1", status, level: nextLevel },
      { ideaId: "i2", status: "unseen", level: 1 },
    ]);
  });

  it.each<[string, GrillProgress, number[]]>([
    ["two picks on a Single choice", choiceAskingAt("single", 1), [1, 3]],
    ["no pick on a Single choice", choiceAskingAt("single", 1), []],
    ["no pick on a Multiple choice", choiceAskingAt("multiple", 1), []],
    ["a pick past the last option", choiceAskingAt("multiple", 1), [1, 5]],
    ["the same option picked twice on a Single choice", choiceAskingAt("single", 1), [1, 1]],
    ["the same option picked twice on a Multiple choice", choiceAskingAt("multiple", 1), [1, 3, 3]],
    ["picks on an Open answer Question", askingAt(1), [0]],
    ["picks on a closed choice Question", applyGrillEvent(choiceAskingAt("single", 1), ideas, picked(1)), [1]],
  ])("refuses %s with a rule error", (_case, progress, indexes) => {
    expect(() => applyGrillEvent(progress, ideas, picked(...indexes))).toThrow(GrillRuleError);
  });

  it("refuses a graded written Answer on a choice Question", () => {
    expect(() => applyGrillEvent(choiceAskingAt("single", 1), ideas, graded("correct"))).toThrow(GrillRuleError);
  });

  it("gives every idea of a Final round Question its Verdict, failing them all on a partial one", () => {
    const final = inFinalRound(4);
    const withChoices: GrillProgress = {
      ...final,
      rounds: final.rounds.map((round) =>
        round.kind === "normal"
          ? round
          : { ...round, questions: round.questions.map((question) => ({ ...question, ...choiceParts("multiple") })) },
      ),
    };

    const passed = applyGrillEvent(withChoices, idsUpTo(4), { ...picked(1, 3), questionId: "r2q1" });
    const failed = applyGrillEvent(passed, idsUpTo(4), { ...picked(3), questionId: "r2q2" });

    expect(passed.rounds.at(-1)?.questions[0]?.verdicts).toEqual([
      { ideaId: "i1", verdict: "correct" },
      { ideaId: "i2", verdict: "correct" },
    ]);
    expect(failed.stage).toBe("active");
    expect(failed.ideaProgress).toEqual([
      { ideaId: "i1", status: "understood", level: 4 },
      { ideaId: "i2", status: "understood", level: 4 },
      { ideaId: "i3", status: "partial", level: 3 },
      { ideaId: "i4", status: "partial", level: 3 },
    ]);
  });
});

describe("shuffling a Round's options", () => {
  // A Round of five Multiple choice Questions on the same options, A and C right, and one Open answer.
  const round: Round = {
    number: 2,
    kind: "normal",
    questions: [
      ...[1, 2, 3, 4, 5].map((n) => ({
        id: `r2q${n}`,
        text: `Q${n}`,
        ideaIds: [`i${n}`],
        level: 1 as const,
        hints: [],
        gaveUp: false,
        format: "multiple" as const,
        choices: ["A", "B", "C", "D", "E"],
        correctIndexes: [0, 2],
        explanation: "A and C.",
        quote: choiceQuote,
      })),
    ],
  };
  const openQuestion = { id: "r2q5", text: "Open", ideaIds: ["i5"], level: 1 as const, hints: [], gaveUp: false };
  const withOpen: Round = { ...round, questions: [...round.questions.slice(0, 4), openQuestion] };
  const rightOptions = (question: Question) => question.correctIndexes?.map((index) => question.choices?.[index]);

  it("keeps every option and moves the right indexes with them, leaving an Open answer as it is", () => {
    const shuffled = withChoicesShuffled(withOpen, "Water cycle");

    for (const question of shuffled.questions.slice(0, 4)) {
      expect([...(question.choices ?? [])].sort()).toEqual(["A", "B", "C", "D", "E"]);
      expect(rightOptions(question)?.sort()).toEqual(["A", "C"]);
      expect(question.correctIndexes).toEqual([...(question.correctIndexes ?? [])].sort());
    }
    expect(shuffled.questions[4]).toEqual(openQuestion);
  });

  it("shuffles the same way every time, but differently per Session, Round and Question", () => {
    const orders = (shuffled: Round) => shuffled.questions.map(({ choices }) => choices?.join(""));
    const once = orders(withChoicesShuffled(round, "Water cycle"));

    expect(orders(withChoicesShuffled(round, "Water cycle"))).toEqual(once);
    expect(new Set(once).size).toBeGreaterThan(1);
    expect(orders(withChoicesShuffled(round, "Rock cycle"))).not.toEqual(once);
    const roundThree = {
      ...round,
      number: 3,
      questions: round.questions.map((question) => ({ ...question, id: question.id.replace("r2", "r3") })),
    };
    expect(orders(withChoicesShuffled(roundThree, "Water cycle"))).not.toEqual(once);
  });
});

const roundOne = applyGrillEvent(atBriefing, ideas, {
  type: "roundBuilt",
  writtenIn: "en",
  questions: written("Q one", "Q two", "Q three"),
});

describe("illegal events", () => {
  it.each<[string, GrillProgress, string[]]>([
    ["a new Round while a Question is still open", roundOne, ["Q"]],
    ["a Round with fewer Questions than planned", atBriefing, ["Q one", "Q two"]],
    ["a Round with more Questions than planned", atBriefing, ["Q one", "Q two", "Q three", "Q four"]],
    ["a Round once Grill has finished", { ...activeWith([["understood", 4]]), stage: "finished" }, ["Q"]],
  ])("rejects %s with a rule error", (_case, progress, questions) => {
    expect(() =>
      applyGrillEvent(progress, ideas, { type: "roundBuilt", writtenIn: "en", questions: written(...questions) }),
    ).toThrow(GrillRuleError);
  });
});

const sideQuestion = { question: "Why?", answer: "Because.", isHint: false };

describe("starting over", () => {
  it.each<[string, GrillProgress]>([
    ["the Briefing with Side questions asked", { ...atBriefing, sideQuestions: [sideQuestion] }],
    ["a Round with a Question open and hinted", { ...askingAt(2, ["Look up."]), sideQuestions: [sideQuestion] }],
    [
      "a normal Round after others",
      activeWith([
        ["understood", 4],
        ["missed", 1],
        ["partial", 2],
      ]),
    ],
    ["a Final round", inFinalRound(3)],
    [
      "a finished Grill with its Summary",
      {
        ...allUnderstood(3),
        stage: "finished",
        summary: { overview: "All done.", takeaways: [{ ideaId: "i1", takeaway: "Remember i1." }] },
      },
    ],
  ])("from %s goes back to a clean Briefing, keeping nothing else", (_case, progress) => {
    expect(applyGrillEvent(progress, ideas, { type: "startedOver" })).toEqual({
      stage: "briefing",
      ideaProgress: [],
      rounds: [],
      sideQuestions: [],
    });
  });

  it("puts every idea back to unseen at Warm-up, so Round 1 is planned afresh", () => {
    const progress = applyGrillEvent(
      activeWith([
        ["understood", 4],
        ["missed", 1],
        ["partial", 3],
      ]),
      ideas,
      {
        type: "startedOver",
      },
    );

    expect(planNextRound(progress, ideas)).toEqual({
      number: 1,
      kind: "normal",
      slots: [
        { ideaIds: ["i1"], level: 1 },
        { ideaIds: ["i2"], level: 1 },
        { ideaIds: ["i3"], level: 1 },
      ],
    });
  });
});
