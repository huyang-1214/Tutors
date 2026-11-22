// The translate step (ADR 0005): one piece of a Session translated into a Language by a one-off Claude call on the
// Model and Effort Settings, outside both Modes' conversations, with the translation instructions and the Language instruction
// for the Language. The reply is checked (structure, quotes, maths, a Visual's numbers) and retried once with the
// reason before the step fails. Nothing is saved here: the command saves what comes back.
import type { z } from "zod";
import {
  lessonTextSchema,
  roundTextSchema,
  type GlossaryTerm,
  type Language,
  type TranslationPiece,
} from "../../shared/schemas";
import { languageNames } from "../../shared/strings";
import { unitsOf, type PieceKind, type PieceOf } from "../../shared/translationPieces";
import {
  hasVersionIn,
  isLearnersOwn,
  languageOf,
  otherLanguage,
  textOf,
  withTranslation,
  type PieceUnit,
  type SessionRecords,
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
import type { CallSettings, ClaudeRunner } from "./runner";
import { callStep } from "./stepCaller";
import { mathsProblem, visualNumbersProblem, quotesOf, quotesProblem, structureProblem } from "./translationChecks";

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

// One call: `what` the piece is, its text sent as JSON, the reply's schema, and any lines of its own for the prompt.
type Ask = <R extends object>(
  what: string,
  sent: Record<string, unknown>,
  replySchema: z.ZodType<R>,
  lines?: string[],
) => Promise<R>;

// A unit sent, with its translated text.
type TranslatedUnit = [unit: PieceUnit["unit"], text: unknown];

// How a kind of piece is translated: what is sent, with which reply schema, and how the reply's texts go back to the
// units. `units` are the piece's units with no version in the target.
type PieceRequest<K extends PieceKind> = (
  units: readonly PieceUnit[],
  piece: PieceOf<K>,
  ask: Ask,
) => Promise<TranslatedUnit[]>;

const pieceRequests: { [K in PieceKind]: PieceRequest<K> } = {
  // One call for its summary, Claude's Key ideas and glossary entries.
  async briefing(units, _piece, ask) {
    const [summary] = ofKind(units, "briefing");
    const ideas = ofKind(units, "idea");
    const terms = ofKind(units, "glossaryTerm");
    const reply = await ask(
      "the briefing (its summary, key ideas and glossary)",
      {
        ...(summary === undefined ? {} : { briefing: textOf("briefing", summary.unit) }),
        ...(ideas.length === 0 ? {} : { ideas: ideas.map(({ unit }) => ({ id: unit.id, ...textOf("idea", unit) })) }),
        ...(terms.length === 0 ? {} : { glossary: terms.map(({ unit }) => textOf("glossaryTerm", unit)) }),
      },
      translateBriefingReplySchema,
    );
    return [
      ...(summary === undefined ? [] : [[summary.unit, reply.briefing] satisfies TranslatedUnit]),
      ...ideas.map(({ unit }, index): TranslatedUnit => {
        const { id: _id, ...text } = reply.ideas?.[index] ?? { id: "" };
        return [unit, text];
      }),
      ...terms.map(({ unit }, index): TranslatedUnit => [unit, reply.glossary?.[index]]),
    ];
  },

  // Its Quiz's correct indexes are sent with the choices, so Claude keeps every choice in its place. Its Visuals' words
  // are sent with the rest; their numbers must come back as they were.
  async lesson(units, { lessonNumber }, ask) {
    const [lesson] = ofKind(units, "lesson");
    if (lesson === undefined) return [];
    const text = textOf("lesson", lesson.unit);
    const { sections, example } = text.content;
    const hasVisual = [...sections, example].some(({ visual }) => visual !== undefined);
    const reply = await ask(
      `lesson ${lessonNumber} and its quiz`,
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
      [
        correctIndexesLine("quiz question"),
        ...(hasVisual ? ["Keep every number in a visual exactly as it is, in digits: translate only its words."] : []),
      ],
    );
    return [[lesson.unit, lessonTextSchema.parse(reply)]];
  },

  // A choice Question's correct indexes are sent with its options, as a Lesson's Quiz's are.
  async round(units, { roundNumber }, ask) {
    const [round] = ofKind(units, "round");
    if (round === undefined) return [];
    const { questions } = textOf("round", round.unit);
    const correctIndexesOf = (questionId: string): number[] =>
      round.unit.questions.find(({ id }) => id === questionId)?.correctIndexes ?? [];
    const hasChoices = questions.some(({ choices }) => choices !== undefined);
    const reply = await ask(
      `round ${roundNumber}'s questions, hints and feedback`,
      {
        questions: questions.map(({ choices, ...question }) =>
          choices === undefined ? question : { ...question, choices, correctIndexes: correctIndexesOf(question.id) },
        ),
      },
      translateRoundReplySchema,
      hasChoices ? [correctIndexesLine("question")] : [],
    );
    return [[round.unit, roundTextSchema.parse(reply)]];
  },

  // The answers, in their order; the learner's questions are not sent.
  async sideQuestions(units, { mode }, ask) {
    const answers = ofKind(units, "sideQuestion");
    const reply = await ask(
      `${mode === "learn" ? "Learn" : "Grill"}'s answers to the learner's side questions`,
      { answers: answers.map(({ unit }) => textOf("sideQuestion", unit)) },
      translateSideQuestionsReplySchema,
    );
    return answers.map(({ unit }, index) => [unit, reply.answers[index]]);
  },

  async summary(units, _piece, ask) {
    const [summary] = ofKind(units, "summary");
    if (summary === undefined) return [];
    const reply = await ask("Grill's summary", textOf("summary", summary.unit), translateSummaryReplySchema);
    return [[summary.unit, reply]];
  },
};

// Why a Quiz question's or a choice Question's correct indexes are sent with its `choices`.
function correctIndexesLine(question: string): string {
  return `Each ${question}'s correctIndexes say which of its choices are right: keep every choice in its place.`;
}

// The table's entry for a kind. Given a piece's own kind, it takes that piece.
function requestFor<K extends PieceKind>(kind: K): PieceRequest<K> {
  return pieceRequests[kind];
}

// The Model and Effort Settings are read as each translate call is made.
export function createTranslator(runner: ClaudeRunner, settings: Pick<CallSettings, "model" | "effort">): Translator {
  return {
    async translatePiece({ records, piece, target, sessionFolder, signal }) {
      const { session } = records;
      const units = unitsOf(records, piece).filter(({ kind, unit }) => !hasVersionIn(kind, unit, target));
      if (units.length === 0) return records;

      const ask: Ask = async (what, sent, replySchema, lines = []) => {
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
            structureProblem(sent, translated) ??
            quotesProblem(sent, translated) ??
            mathsProblem(sent, translated) ??
            visualNumbersProblem(sent, translated),
          mode: null,
          sessionFolder,
          model: settings.model(),
          effort: settings.effort(),
          language: target,
          instructions: instructionsIn(target, translationInstructions),
          signal,
        });
        return reply;
      };

      const translated = await requestFor(piece.kind)(units, piece, ask);
      return withTexts(records, target, new Map(translated));
    },
  };
}

function ofKind<K extends UnitKind>(units: readonly PieceUnit[], kind: K): Extract<PieceUnit, { kind: K }>[] {
  return units.filter((unit): unit is Extract<PieceUnit, { kind: K }> => unit.kind === kind);
}

// The glossary's terms with a version in both Languages, as source → target, for Claude to translate them the same
// way everywhere.
function glossaryPairsLine(glossary: readonly GlossaryTerm[], target: Language): string {
  const source = otherLanguage(target);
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
