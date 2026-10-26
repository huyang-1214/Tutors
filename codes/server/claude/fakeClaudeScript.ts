// Plausible placeholder replies for every step, so `npm run dev:fake` can click through the UI without tokens.
import { identityKeys, isRecord, type Json } from "../../shared/jsonWalk";
import { defaultQuizLength } from "../../shared/schemas";
import { isNumericCell } from "../../shared/visualChecks";
import type { ClaudeScript } from "./scriptedRunner";

export const fakeClaudeScript: ClaudeScript = (request) => {
  switch (request.step) {
    case "brief": {
      const file = request.context.documents[0]?.name ?? "document";
      const idea = (n: number) => ({
        title: `Placeholder idea ${n}`,
        description: `Fake Claude's key idea ${n}, standing in for one the documents would give.`,
        sources: [{ file, page: n }],
      });
      return {
        summary:
          "This is fake Claude's Briefing: no documents were read and no tokens were spent. " +
          "It stands in for a plain summary of what the documents are about and why they matter.",
        ideas: [1, 2, 3, 4, 5].map(idea),
        glossary: [{ term: "Placeholder", definition: "Text that stands in for the real thing.", source: { file } }],
      };
    }
    case "findSources":
      // An idea with "nowhere" in its title isn't found, so the "not in documents" path can be clicked through too.
      return {
        ideas: request.context.ideas.map(({ id, title }) => ({
          ideaId: id,
          sources: /nowhere/i.test(title) ? [] : [{ file: "placeholder.pdf", page: 1 }],
        })),
      };
    case "buildRound": {
      // Later Rounds say "another" thing, standing in for a follow-up from a new angle. Each slot takes the first of its
      // formats the Round hasn't used yet, so the Round mixes the formats its slots allow, as the variety check asks.
      const { round, slots } = request.context;
      const thing = `${round === 1 ? "one" : "another"} thing the documents say about`;
      const used = new Set<string>();
      return {
        questions: slots.map(({ number, formats, ideas }) => {
          const format = formats.find((candidate) => !used.has(candidate)) ?? formats[0] ?? "open";
          used.add(format);
          const about = `“${ideas.map(({ title }) => title).join("” and “")}”`;
          if (format === "open") return { number, text: `In a sentence, what is ${thing} ${about}?` };
          // Its fake Document is where the slot's ideas (or any idea of the Round) were found.
          const location = [...ideas, ...slots.flatMap((slot) => slot.ideas)].flatMap(({ sources }) => sources)[0] ?? {
            file: "placeholder.pdf",
            page: 1,
          };
          // Every choice has three words, as the soft check asks.
          return format === "single"
            ? {
                number,
                format,
                text: `Which is ${thing} ${about}?`,
                choices: ["The right answer", "A wrong answer", "Another wrong answer"],
                correctIndexes: [0],
                explanation: "Fake Claude marks “The right answer” right.",
                quote: { text: "Placeholder passage from the documents.", location },
              }
            : {
                number,
                format,
                text: `Which of these are ${thing} ${about}?`,
                choices: ["This is true", "This is too", "This is false", "This is wrong"],
                correctIndexes: [0, 1],
                explanation: "Fake Claude marks “This is true” and “This is too” true.",
                quote: { text: "Placeholder passage from the documents.", location },
              };
        }),
      };
    }
    case "grade": {
      // The longer the Answer, the better its Verdict, so every Verdict can be clicked through: under 20 characters is
      // wrong, under 60 partial, longer correct.
      const length = request.context.answer.length;
      const verdict = length < 20 ? "wrong" : length < 60 ? "partial" : "correct";
      const [idea] = request.context.ideas;
      return {
        verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
        feedback:
          verdict === "correct"
            ? "Fake Claude says that's right: it only counts the characters of your answer."
            : "Fake Claude wanted a longer answer: it only counts the characters. The passage below stands in for the one that settles it.",
        ...(verdict === "correct"
          ? {}
          : {
              quote: {
                text: "Placeholder passage from the documents.",
                location: idea?.sources[0] ?? { file: "placeholder.pdf", page: 1 },
              },
            }),
      };
    }
    case "hint":
      return {
        hint: `Fake Claude's hint ${request.context.hintNumber}: a real one would nudge you towards the idea, a little more each time.`,
      };
    case "explain": {
      const [idea] = request.context.ideas;
      return {
        explanation:
          "That's fine: fake Claude would explain the answer here, simply and kindly. The passage below stands in for the one that settles it.",
        quote: {
          text: "Placeholder passage from the documents.",
          location: idea?.sources[0] ?? { file: "placeholder.pdf", page: 1 },
        },
      };
    }
    case "sideQuestion": {
      // With a Question open, every answer is a Hint, so both kinds of answer can be clicked through.
      const [firstOpen] = request.context.openQuestions;
      return firstOpen === undefined
        ? {
            answer: "Fake Claude would answer from the documents here, in plain words.",
            location: { file: "placeholder.pdf", page: 1 },
            isHint: false,
          }
        : {
            answer: `Fake Claude's hint for “${firstOpen.question}”: a real one would nudge you without giving the answer away.`,
            isHint: true,
          };
    }
    case "simplify":
      return {
        simpler: `Fake Claude would say this again in simpler words, using your glossary: “${request.context.text}”`,
      };
    case "lesson": {
      const { idea, lessonsDone, addingAnswerTo } = request.context;
      const source = idea.sources[0] ?? { file: "placeholder.pdf", page: 1 };
      // Every choice of a question has the same number of words, as the soft check asks.
      return {
        title: `Fake lesson on “${idea.title}”`,
        whyItMatters: `Fake Claude would say here why “${idea.title}” matters for your directions.`,
        sections: [
          {
            heading: "What it says",
            text: "Fake Claude would explain the idea here, in **plain words**.\n\n- one point\n- another point",
            sources: [source],
            // Rewritten with an answer worked in ("Add to this lesson"): this section carries it.
            ...(addingAnswerTo === undefined ? {} : { addedFromQuestion: true }),
            // Fake Claude reads no documents, so its numbers say how they were worked out, as the numbers check asks.
            visual: {
              kind: "table",
              summary: "Fake Claude's table stands in for a comparison the documents would give.",
              sources: [source],
              workedOutFrom: "2 + 3 = 5, fake Claude's placeholder sum",
              columns: ["Placeholder", "Amount"],
              rows: [
                ["The first part", "2"],
                ["The second part", "3"],
                ["Both together", "5"],
              ],
            },
          },
          {
            heading: "Why it holds",
            text: "A formula would show as $$a = b + c$$ followed by what it says in words.",
            sources: [source],
          },
        ],
        example: { text: "A concrete example from the documents would go here.", source },
        recap: ["The first thing to remember.", "The second thing to remember."],
        buildsOnIdeaIds: lessonsDone.map(({ ideaId }) => ideaId).slice(-1),
        referenceEntries: [{ label: idea.title, text: "One line on what to remember." }],
        quiz: quizOf(request.prompt, [
          {
            question: "Which of these is the right answer?",
            kind: "single",
            choices: ["The right answer", "A wrong answer", "Another wrong answer"],
            correctIndexes: [0],
            explanation: "Fake Claude marks “The right answer” right.",
          },
          {
            question: "Which of these are true?",
            kind: "multiple",
            choices: ["This is true", "This is too", "This is false"],
            correctIndexes: [0, 1],
            explanation: "Fake Claude marks “This is true” and “This is too” true.",
          },
        ]),
      };
    }
    case "reviewLesson": {
      // Pairs of neighbouring ideas, the last paired with the first, so every idea is covered and each section connects
      // two, as the review check asks.
      const { ideas, reviewNumber, addingAnswerTo } = request.context;
      const pairs = ideas.map((idea, index) => [idea, ideas[(index + 1) % ideas.length] ?? idea] as const);
      const [first, second] = ideas;
      const both = [first?.id ?? "", second?.id ?? ""];
      return {
        title: `Fake review lesson ${reviewNumber}`,
        whyItMatters: "Fake Claude would say here why these ideas matter together.",
        sections: pairs.map(([a, b], index) => ({
          heading: `How “${a.title}” and “${b.title}” fit`,
          text: "Fake Claude would connect the two ideas here.",
          sources: [{ file: "placeholder.pdf", page: 1 }],
          ideaIds: [a.id, b.id],
          ...(addingAnswerTo !== undefined && index === 0 ? { addedFromQuestion: true } : {}),
        })),
        example: { text: "An example where the ideas meet would go here." },
        recap: ["The ideas depend on each other.", "Each builds on the last."],
        buildsOnIdeaIds: ideas.map(({ id }) => id),
        referenceEntries: [{ label: "How they fit", text: "One line on how the ideas fit together." }],
        quiz: quizOf(request.prompt, [
          {
            question: "Which of these connects the ideas?",
            kind: "single",
            choices: ["The right connection", "A wrong connection", "Another wrong connection"],
            correctIndexes: [0],
            explanation: "Fake Claude marks “The right connection” right.",
            ideaIds: both,
          },
          {
            question: "Which of these are true together?",
            kind: "multiple",
            choices: ["This is true", "This is too", "This is false"],
            correctIndexes: [0, 1],
            explanation: "Fake Claude marks “This is true” and “This is too” true.",
            ideaIds: both,
          },
        ]),
      };
    }
    case "summarize":
      return {
        overview: request.context.finished
          ? "Fake Claude's Summary: Grill has finished, and a real overview would say what you've shown you understand."
          : "Fake Claude's Summary so far: a real overview would say where you stand and what to revisit.",
        takeaways: request.context.ideas.map(({ id, title }) => ({
          ideaId: id,
          takeaway: `Fake Claude's takeaway on “${title}”: one line on what to remember.`,
        })),
      };
    case "translate":
      // Each text marked as translated, whole, so its quotes, maths and numbers stay as they were and the checks pass.
      return markedTexts(request.context.text, request.context.target === "zh" ? "[中文] " : "[EN] ");
  }
};

// As many quiz questions as the prompt's Quiz length line asks for ("Write exactly 3 quiz questions."), else 4, so the
// count check never asks again: the two kinds of question in turn.
function quizOf<Q>(prompt: string, [single, multiple]: readonly [Q, Q]): Q[] {
  const asked = /Write exactly (\d+) quiz questions?\./.exec(prompt);
  const count = asked === null ? defaultQuizLength : Number(asked[1]);
  return Array.from({ length: count }, (_, index) => (index % 2 === 0 ? single : multiple));
}

// Every text in the JSON with the marker before it; ids, numbers (a table cell's "£1,628.89" too) and other fixed
// values as they were.
function markedTexts(value: Json, marker: string, key = ""): Json {
  if (typeof value === "string")
    return identityKeys.includes(key) || isNumericCell(value) ? value : `${marker}${value}`;
  if (Array.isArray(value)) return value.map((item: Json) => markedTexts(item, marker));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, markedTexts(field, marker, name)]));
}
