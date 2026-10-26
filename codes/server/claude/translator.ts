// The translate step (ADR 0005): one piece of a Session translated into a Language by a one-off Claude call on the
// Session's model, outside both Modes' conversations, with the translation instructions and the Language instruction
// for the Language. The reply is checked (structure, quotes, maths) and retried once with the reason before the step
// fails. Nothing is saved here: the command saves what comes back.
import type { z } from "zod";
import { lessonTextSchema, type GlossaryTerm, type Language } from "../../shared/schemas";
import {
  hasVersionIn,
  isLearnersOwn,
  languageOf,
  textOf,
  unitsOf,
  withTranslation,
  type PieceUnit,
  type SessionRecords,
  type TranslationPiece,
  type UnitKind,
} from "../../shared/translations";
import { instructionsIn, translationInstructions } from "./instructions";
import { directionsLine } from "./promptLines";
import {
  translateBriefingReplySchema,
  translateLessonReplySchema,
  translateRoundReplySchema,
  translateSideQuestionsReplySchema,
  translateSummaryReplySchema,
} from "./replySchemas";
import type { ClaudeRunner } from "./runner";
import { callStep } from "./stepCaller";
import { mathsProblem, quotesOf, quotesProblem, structureProblem } from "./translationChecks";

export type TranslatePieceCall = {
  // The Session's records as saved (the originals, with their Translations so far): the piece is taken from them,
  // and the glossary's translated terms are given to Claude.
  records: SessionRecords;
  piece: TranslationPiece;
  // The Language to translate into.
  target: Language;
  sessionFolder: string;
  // Aborts the call when its command is cancelled.
  signal?: AbortSignal;
};

export type Translator = {
  // The records with a Translation into `target` set on each unit of the piece that has no version in it (the
  // learner's own are never sent). The same records, with no call, when the piece has none. Throws ClaudeReplyError
  // when Claude's reply fails a check twice, and the signal's reason when cancelled.
  translatePiece(call: TranslatePieceCall): Promise<SessionRecords>;
};

const languageNames: Record<Language, string> = { en: "English", zh: "Simplified Chinese (简体中文)" };

export function createTranslator(runner: ClaudeRunner): Translator {
  return {
    async translatePiece({ records, piece, target, sessionFolder, signal }) {
      const { session } = records;
      const units = unitsOf(records, piece).filter(({ kind, unit }) => !hasVersionIn(kind, unit, target));
      if (units.length === 0) return records;

      // One call: the piece's text sent as JSON, the reply checked against it.
      const ask = async <R extends object>(
        what: string,
        sent: Record<string, unknown>,
        replySchema: z.ZodType<R>,
        lines: string[] = [],
      ): Promise<R> => {
        const quotes = quotesOf(sent);
        const name = languageNames[target];
        const { reply } = await callStep(runner, {
          step: "translate",
          context: { piece, target, text: sent },
          prompt: [
            `Step: translation of ${what} into ${name}.`,
            directionsLine(session),
            glossaryPairsLine(session.glossary, target),
            `Translate every text in this JSON into ${name} and return the same JSON: the same keys, the same number and order of items, every id and number unchanged.`,
            ...lines,
            "Keep every maths expression ($…$, $$…$$) exactly as it is.",
            ...(quotes.length === 0
              ? []
              : [
                  `Keep these quotes from the documents exactly as they are, in their own language: ${quotes.map((quote) => `“${quote}”`).join("; ")}.`,
                ]),
            JSON.stringify(sent),
          ].join("\n"),
          replySchema,
          fileNames: session.files.map(({ name: fileName }) => fileName),
          checkReply: (translated) =>
            structureProblem(sent, translated) ?? quotesProblem(sent, translated) ?? mathsProblem(sent, translated),
          mode: null,
          sessionFolder,
          model: session.model,
          language: target,
          instructions: instructionsIn(target, translationInstructions),
          signal,
        });
        return reply;
      };

      // Each unit sent, with its translated text.
      const texts = new Map<object, unknown>();
      switch (piece.kind) {
        case "briefing": {
          const summary = ofKind(units, "briefing")[0];
          const ideas = ofKind(units, "idea");
          const terms = ofKind(units, "glossaryTerm");
          const reply = await ask(
            "the briefing (its summary, key ideas and glossary)",
            {
              ...(summary === undefined ? {} : { briefing: textOf("briefing", summary.unit) }),
              ...(ideas.length === 0
                ? {}
                : { ideas: ideas.map(({ unit }) => ({ id: unit.id, ...textOf("idea", unit) })) }),
              ...(terms.length === 0 ? {} : { glossary: terms.map(({ unit }) => textOf("glossaryTerm", unit)) }),
            },
            translateBriefingReplySchema,
          );
          if (summary !== undefined) texts.set(summary.unit, reply.briefing);
          ideas.forEach(({ unit }, index) => {
            const { id: _id, ...text } = reply.ideas?.[index] ?? { id: "" };
            texts.set(unit, text);
          });
          terms.forEach(({ unit }, index) => texts.set(unit, reply.glossary?.[index]));
          break;
        }
        case "lesson": {
          const [lesson] = ofKind(units, "lesson");
          if (lesson === undefined) break;
          const text = textOf("lesson", lesson.unit);
          const reply = await ask(
            `lesson ${piece.lessonNumber} and its quiz`,
            {
              ...text,
              quiz: text.quiz.map(({ question, choices, explanation }, index) => ({
                question,
                choices,
                correctIndexes: lesson.unit.quiz[index]?.correctIndexes ?? [],
                explanation,
              })),
            },
            translateLessonReplySchema,
            ["Each quiz question's correctIndexes say which of its choices are right: keep every choice in its place."],
          );
          texts.set(lesson.unit, lessonTextSchema.parse(reply));
          break;
        }
        case "round": {
          const [round] = ofKind(units, "round");
          if (round === undefined) break;
          const reply = await ask(
            `round ${piece.roundNumber}'s questions, hints and feedback`,
            textOf("round", round.unit),
            translateRoundReplySchema,
          );
          texts.set(round.unit, reply);
          break;
        }
        case "sideQuestions": {
          const answers = ofKind(units, "sideQuestion");
          const reply = await ask(
            `${piece.mode === "learn" ? "Learn" : "Grill"}'s answers to the learner's side questions`,
            { answers: answers.map(({ unit }) => textOf("sideQuestion", unit)) },
            translateSideQuestionsReplySchema,
          );
          answers.forEach(({ unit }, index) => texts.set(unit, reply.answers[index]));
          break;
        }
        case "summary": {
          const [summary] = ofKind(units, "summary");
          if (summary === undefined) break;
          const reply = await ask("Grill's summary", textOf("summary", summary.unit), translateSummaryReplySchema);
          texts.set(summary.unit, reply);
          break;
        }
      }
      return withTexts(records, target, texts);
    },
  };
}

function ofKind<K extends UnitKind>(units: readonly PieceUnit[], kind: K): Extract<PieceUnit, { kind: K }>[] {
  return units.filter((unit): unit is Extract<PieceUnit, { kind: K }> => unit.kind === kind);
}

// The glossary's terms with a version in both Languages, as source → target, for Claude to translate them the same
// way everywhere.
function glossaryPairsLine(glossary: readonly GlossaryTerm[], target: Language): string {
  const source: Language = target === "zh" ? "en" : "zh";
  const termIn = (term: GlossaryTerm, language: Language): string | undefined =>
    languageOf("glossaryTerm", term) === language ? term.term : term.translations?.[language]?.term;
  const pairs = glossary
    .filter((term) => !isLearnersOwn({ kind: "glossaryTerm", unit: term }))
    .flatMap((term) => {
      const from = termIn(term, source);
      const to = termIn(term, target);
      return from === undefined || to === undefined ? [] : [`${from} → ${to}`];
    });
  return pairs.length === 0
    ? "Glossary so far, translated: (none yet)."
    : `Glossary so far, translated: ${pairs.join("; ")}. Use these translations of its terms.`;
}

// The records with each unit in `texts` given that text as its Translation into the Language.
function withTexts(records: SessionRecords, language: Language, texts: Map<object, unknown>): SessionRecords {
  const put = <U extends PieceUnit["unit"]>(unit: U): U => {
    const text = texts.get(unit);
    return text === undefined
      ? unit
      : withTranslation(unit, language, text as NonNullable<U["translations"]>[Language]);
  };
  const { session, grill, learn } = records;
  return {
    session: {
      ...session,
      ...(session.briefing === undefined ? {} : { briefing: put(session.briefing) }),
      ideas: session.ideas.map(put),
      glossary: session.glossary.map(put),
    },
    grill:
      grill === null
        ? null
        : {
            ...grill,
            rounds: grill.rounds.map(put),
            sideQuestions: grill.sideQuestions.map(put),
            ...(grill.summary === undefined ? {} : { summary: put(grill.summary) }),
          },
    learn:
      learn === null
        ? null
        : { ...learn, lessons: learn.lessons.map(put), sideQuestions: learn.sideQuestions.map(put) },
  };
}
