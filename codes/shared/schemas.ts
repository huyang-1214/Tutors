// Every zod schema shared by server and web. Types are inferred from these, never written by hand.
import { z } from "zod";
import { defaultMaxPages, maxClicks, maxMaxPages, parseWebLink, reaches } from "./webLinks";

export const modeSchema = z.enum(["grill", "learn"]);
export type Mode = z.infer<typeof modeSchema>;

// The Language Setting: English or Simplified Chinese.
export const languageSchema = z.enum(["en", "zh"]);
export type Language = z.infer<typeof languageSchema>;

// The Quiz length Setting: how many questions each new Quiz has, 4 until the learner picks another.
export const maxQuizLength = 8;
export const defaultQuizLength = 4;
export const quizLengthSchema = z.number().int().min(1).max(maxQuizLength);

// The Text size Setting: how large the app's text is, Normal until the learner picks another. Each size's scale of the
// browser's own text size.
export const textSizeSchema = z.enum(["small", "normal", "large", "extraLarge"]);
export type TextSize = z.infer<typeof textSizeSchema>;
export const defaultTextSize: TextSize = "normal";
export const textSizeScales: Record<TextSize, number> = { small: 0.9, normal: 1, large: 1.15, extraLarge: 1.3 };

// The Document types a Session accepts, in the order the drop box lists them.
export const documentTypeSchema = z.enum(["pdf", "docx", "pptx", "xlsx", "csv", "html", "txt", "md"]);
export type DocumentType = z.infer<typeof documentTypeSchema>;

// An http or https address: a Web link the learner gave, or where a web Document was fetched from.
export const webAddressSchema = z.string().refine((link) => !("problem" in parseWebLink(link)));

// A Web link's Reach (shared/webLinks.ts), and how many clicks Linked from this page goes.
export const reachSchema = z.enum(reaches);
export const clicksSchema = z.number().int().min(1).max(maxClicks);

// A Web link the learner gave, with its Reach: `clicks` for Linked from this page (2 when absent), none for Under this
// address.
export const webLinkSchema = z.object({
  address: webAddressSchema,
  reach: reachSchema,
  clicks: clicksSchema.optional(),
});
export type WebLink = z.infer<typeof webLinkSchema>;

// A Web link as a Session keeps it: a Session made before Reach kept the address alone, read as Under this address.
export const storedWebLinkSchema = z.union([
  webLinkSchema,
  webAddressSchema.transform((address): WebLink => ({ address, reach: "under" })),
]);

export const sessionDocumentSchema = z.object({
  name: z.string().min(1),
  type: documentTypeSchema,
  // Relative to the Session folder, with forward slashes.
  path: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  extractedPath: z.string().min(1).optional(),
  pdfExportPath: z.string().min(1).optional(),
  // A web Document's: the address it was fetched from, after redirects.
  address: webAddressSchema.optional(),
});
export type SessionDocument = z.infer<typeof sessionDocumentSchema>;

// Where in a Document something is: `file` is the Document's bare name, as the Session lists it.
export const sourceLocationSchema = z.object({
  file: z.string().min(1),
  page: z.number().int().positive().optional(),
  slide: z.number().int().positive().optional(),
  sheet: z.string().min(1).optional(),
  heading: z.string().min(1).optional(),
});
export type SourceLocation = z.infer<typeof sourceLocationSchema>;

// Translations (ADR 0005). Each record Claude writes says the Language it was written in (`writtenIn`; absent on
// records from before Translations, whose language the Translations module detects) and may keep `translations`: per
// other Language, its translatable text in the same shape as the record's own text fields. Everything else (ids,
// indexes, Quiz answers, Verdicts, quotes, sources) exists once, on the record itself. The `…TextSchema`s are those
// shapes; parsing a record with one picks its text out.
const translationsOf = <T extends z.ZodType>(text: T) => z.partialRecord(languageSchema, text).optional();

export const glossaryTermTextSchema = z.object({ term: z.string().min(1), definition: z.string().min(1) });
export type GlossaryTermText = z.infer<typeof glossaryTermTextSchema>;

export const glossaryTermSchema = z.object({
  term: z.string().min(1),
  definition: z.string().min(1),
  source: sourceLocationSchema.optional(),
  writtenIn: languageSchema.optional(),
  translations: translationsOf(glossaryTermTextSchema),
  // Edited by the learner: their words, never translated.
  editedByYou: z.boolean().optional(),
});
export type GlossaryTerm = z.infer<typeof glossaryTermSchema>;

export const keyIdeaTextSchema = z.object({ title: z.string().min(1), description: z.string() });
export type KeyIdeaText = z.infer<typeof keyIdeaTextSchema>;

export const keyIdeaSchema = z.object({
  id: z.string().regex(/^i\d+$/),
  title: z.string().min(1),
  description: z.string(),
  sources: z.array(sourceLocationSchema),
  addedByYou: z.boolean().optional(),
  notInDocuments: z.boolean().optional(),
  writtenIn: languageSchema.optional(),
  translations: translationsOf(keyIdeaTextSchema),
  // Claude's idea reworded by the learner: their words, never translated (as an idea they added).
  rewordedByYou: z.boolean().optional(),
});
export type KeyIdea = z.infer<typeof keyIdeaSchema>;

export const briefingTextSchema = z.object({ summary: z.string().min(1), simplerSummary: z.string().optional() });
export type BriefingText = z.infer<typeof briefingTextSchema>;

export const maxNoteLength = 2000;

// The Directions, on the new-Session form and when edited.
export const maxDirectionsLength = 2000;

// A Note for Claude: a correction or instruction from the learner, for every Lesson and answer, or pinned to one Key
// idea (`ideaId`) for its Lesson and the Review lessons covering it.
export const noteSchema = z.object({
  id: z.string().regex(/^n\d+$/),
  text: z.string().max(maxNoteLength),
  ideaId: z.string().optional(),
  createdAt: z.iso.datetime(),
});
export type Note = z.infer<typeof noteSchema>;

export const sessionSchema = z.object({
  // The folder name: never changes, because Claude keys its conversations by the folder's path.
  id: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  // A Session made before the Model was a Setting kept a `model`: it is stripped on read and gone on the next write.
  directions: z.string(),
  // When the learner last edited the Directions: each Mode's conversation is told once (`directionsToldAt`).
  directionsChangedAt: z.iso.datetime().optional(),
  copiedFrom: z.string().optional(),
  startedWith: modeSchema.optional(),
  removedAt: z.iso.datetime().optional(),
  files: z.array(sessionDocumentSchema).min(1),
  // The Web links the learner gave, as Copy prefills them; absent when none was.
  webLinks: z.array(storedWebLinkSchema).optional(),
  // Written once, by whichever Mode starts first.
  briefing: briefingTextSchema
    .extend({ writtenIn: languageSchema.optional(), translations: translationsOf(briefingTextSchema) })
    .optional(),
  ideas: z.array(keyIdeaSchema).default([]),
  glossary: z.array(glossaryTermSchema).default([]),
  // Notes for Claude: Learn follows them; the Session keeps them, so Learn's Start over leaves them be.
  notes: z.array(noteSchema).default([]),
});
export type Session = z.infer<typeof sessionSchema>;

// How a Document is opened in the source viewer: the copy as dropped, its text, or its PDF.
export const documentViewSchema = z.enum(["original", "text", "pdf"]);
export type DocumentView = z.infer<typeof documentViewSchema>;

// The body of every non-2xx API response.
export const apiErrorSchema = z.object({ error: z.string() });

export const grillStageSchema = z.enum(["briefing", "active", "final", "finished"]);
export type GrillStage = z.infer<typeof grillStageSchema>;

// 1 Warm-up, 2 Explain, 3 Apply, 4 Grill.
export const levelSchema = z.literal([1, 2, 3, 4]);
export type Level = z.infer<typeof levelSchema>;

export const ideaStatusSchema = z.enum(["unseen", "missed", "partial", "understood"]);
export type IdeaStatus = z.infer<typeof ideaStatusSchema>;

export const verdictSchema = z.enum(["correct", "partial", "wrong", "gave-up"]);
export type Verdict = z.infer<typeof verdictSchema>;

// How a Question is answered: Open answer (the learner writes it), Single choice or Multiple choice.
export const questionFormatSchema = z.enum(["open", "single", "multiple"]);
export type QuestionFormat = z.infer<typeof questionFormatSchema>;
export const choiceFormatSchema = questionFormatSchema.exclude(["open"]);
export type ChoiceFormat = z.infer<typeof choiceFormatSchema>;

// Whether a Question in this format is a choice Question: Single or Multiple choice. Absent is an Open answer.
export function isChoiceFormat(format: QuestionFormat | undefined): format is ChoiceFormat {
  return format === "single" || format === "multiple";
}

// The Grill question formats Setting: which Question formats Grill may use, at least one and each once; Open answer
// only until the learner ticks others.
export const defaultGrillFormats: readonly QuestionFormat[] = ["open"];
export const grillFormatsSchema = z
  .array(questionFormatSchema)
  .min(1)
  .refine((formats) => new Set(formats).size === formats.length);

// A choice Question's options, as a Quiz question's: 3 to 5, none empty.
export const minChoices = 3;
export const maxChoices = 5;
export const choicesSchema = z.array(z.string().min(1)).min(minChoices).max(maxChoices);

// The passage from the Documents that settles an Answer, with its location.
const quoteSchema = z.object({ text: z.string(), location: sourceLocationSchema });

// What a Single or Multiple choice Question is written with: its options (`choices`, in the order the app shuffled
// them into, so `correctIndexes` and `picked` count in that order), the right ones, an explanation and its quote.
export const choicePartsSchema = z.object({
  format: choiceFormatSchema,
  choices: choicesSchema,
  correctIndexes: z.array(z.number().int().nonnegative()).min(1),
  explanation: z.string().min(1),
  quote: quoteSchema,
});
export type ChoiceParts = z.infer<typeof choicePartsSchema>;

// A Question is closed once it has Verdicts or a Give up. `format` is absent on an Open answer, as on every Question
// saved before choice Questions, whose Answer is the learner's text (`answer`) and whose quote, if any, comes with its
// feedback. A choice Question has its choice parts; its Answer is the options `picked`, and once it is closed the
// explanation is its feedback.
const questionFieldsSchema = z.object({
  // `r<round>q<n>`
  id: z.string().regex(/^r\d+q\d+$/),
  text: z.string().min(1),
  ideaIds: z.array(z.string()).min(1),
  level: levelSchema,
  ...choicePartsSchema.partial().shape,
  format: questionFormatSchema.optional(),
  answer: z.string().optional(),
  picked: z.array(z.number().int().nonnegative()).min(1).optional(),
  hints: z.array(z.string()).default([]),
  gaveUp: z.boolean().default(false),
  verdicts: z.array(z.object({ ideaId: z.string(), verdict: verdictSchema })).optional(),
  feedback: z.string().optional(),
  simplerFeedback: z.string().optional(),
});

// Whether a Question has the parts its format needs, every index naming one of its options. `answerHidden` also
// takes an open choice Question without its right options, explanation and quote, as a Session view sends it.
function hasFormatParts(question: z.infer<typeof questionFieldsSchema>, answerHidden: boolean): boolean {
  const { format = "open", choices, correctIndexes, explanation, picked, quote } = question;
  if (format === "open") {
    return [choices, correctIndexes, explanation, picked].every((part) => part === undefined);
  }
  if (choices === undefined) return false;
  const hidden =
    answerHidden &&
    question.verdicts === undefined &&
    !question.gaveUp &&
    [correctIndexes, explanation, quote].every((part) => part === undefined);
  if (!hidden && (correctIndexes === undefined || explanation === undefined || quote === undefined)) return false;
  return [...(correctIndexes ?? []), ...(picked ?? [])].every((index) => index < choices.length);
}

const formatPartsMessage =
  "An Open answer has no options; a choice Question has its options, the right ones, an explanation and a quote.";

export const questionSchema = questionFieldsSchema.refine(
  (question) => hasFormatParts(question, false),
  formatPartsMessage,
);
export type Question = z.infer<typeof questionSchema>;

// A choice Question as saved: `questionSchema` holds every one of them to all its choice parts.
export const choiceQuestionSchema = questionFieldsSchema.extend(choicePartsSchema.shape);
export type ChoiceQuestion = z.infer<typeof choiceQuestionSchema>;

// A Question as a Session view sends it: an open choice Question comes without its right options, explanation and
// quote, so its answer can't be read before it is answered (`grillAsShown`).
const shownQuestionSchema = questionFieldsSchema.refine(
  (question) => hasFormatParts(question, true),
  formatPartsMessage,
);
// A choice Question as a Session view sends it: its right options, explanation and quote missing while it is open.
export const shownChoiceQuestionSchema = choiceQuestionSchema.partial({
  correctIndexes: true,
  explanation: true,
  quote: true,
});
export type ShownChoiceQuestion = z.infer<typeof shownChoiceQuestionSchema>;

// A Round's Questions: one per slot, at most five.
const roundQuestionsOf = <Q extends z.ZodType>(question: Q) => z.array(question).min(1).max(5);

export const roundKindSchema = z.enum(["normal", "final"]);

// A Round's Questions' text, Hints and feedback, and a choice Question's options and explanation, each Question named
// by its id. The learner's Answer (text or picks), the right options' indexes and the quote are never translated, so a
// Translation keeps every option in its place.
export const roundTextSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      text: z.string().min(1),
      hints: z.array(z.string()),
      choices: z.array(z.string().min(1)).optional(),
      explanation: z.string().min(1).optional(),
      feedback: z.string().optional(),
      simplerFeedback: z.string().optional(),
    }),
  ),
});
export type RoundText = z.infer<typeof roundTextSchema>;

export const roundSchema = z.object({
  number: z.number().int().positive(),
  kind: roundKindSchema,
  questions: roundQuestionsOf(questionSchema),
  writtenIn: languageSchema.optional(),
  translations: translationsOf(roundTextSchema),
});
export type Round = z.infer<typeof roundSchema>;

// The Summary's text, each takeaway named by its idea's id.
export const grillSummaryTextSchema = z.object({
  overview: z.string().min(1),
  takeaways: z.array(z.object({ ideaId: z.string(), takeaway: z.string().min(1) })),
});
export type GrillSummaryText = z.infer<typeof grillSummaryTextSchema>;

// Claude's overview of where the learner stands, and one takeaway per Key idea.
export const grillSummarySchema = grillSummaryTextSchema.extend({
  writtenIn: languageSchema.optional(),
  translations: translationsOf(grillSummaryTextSchema),
});
export type GrillSummary = z.infer<typeof grillSummarySchema>;

// A Side question asked in either Mode ("Ask Claude"), with Claude's answer and its simpler version once asked for.
// `isHint` marks Grill's Hint for an open Question in place of an answer that would give it away.
// Only Claude's answer is translated: the question is the learner's.
export const sideQuestionTextSchema = z.object({ answer: z.string(), simpler: z.string().optional() });
export type SideQuestionText = z.infer<typeof sideQuestionTextSchema>;

export const sideQuestionSchema = z.object({
  question: z.string(),
  answer: z.string(),
  location: sourceLocationSchema.optional(),
  isHint: z.boolean().optional(),
  simpler: z.string().optional(),
  writtenIn: languageSchema.optional(),
  translations: translationsOf(sideQuestionTextSchema),
});
export type SideQuestion = z.infer<typeof sideQuestionSchema>;

// Grill progress (`grill/grill.json`). The defaults let files written before Round 1 existed still parse.
export const grillProgressSchema = z.object({
  stage: grillStageSchema,
  // Grill's own Claude conversation, resumed by every later call; absent before its first call.
  sdkSessionId: z.string().min(1).optional(),
  // The Session's `directionsChangedAt` this conversation knows of: told of that edit, or begun after it.
  directionsToldAt: z.iso.datetime().optional(),
  // Empty at the Briefing: every Key idea is unseen at Level 1 until Round 1 starts.
  ideaProgress: z.array(z.object({ ideaId: z.string(), status: ideaStatusSchema, level: levelSchema })).default([]),
  rounds: z.array(roundSchema).default([]),
  sideQuestions: z.array(sideQuestionSchema).default([]),
  // Written when Grill finishes, or on demand as the Summary so far; a newer one replaces it.
  summary: grillSummarySchema.optional(),
});
export type GrillProgress = z.infer<typeof grillProgressSchema>;

// Grill progress as a Session view sends it, its Questions as shown.
const shownGrillProgressSchema = grillProgressSchema.extend({
  rounds: z.array(roundSchema.extend({ questions: roundQuestionsOf(shownQuestionSchema) })).default([]),
});

export const learnStageSchema = z.enum(["briefing", "active", "finished"]);
export type LearnStage = z.infer<typeof learnStageSchema>;

// One Quiz question: `single` has exactly one correct choice, `multiple` at least two. The choices are stored in the
// order the app shuffled them into (Claude's order is never kept), so `correctIndexes` and the learner's latest
// `chosenIndexes` count in that order. A Review lesson's question names the ideas it involves.
export const quizQuestionSchema = z.object({
  question: z.string().min(1),
  kind: z.enum(["single", "multiple"]),
  choices: choicesSchema,
  correctIndexes: z.array(z.number().int().nonnegative()).min(1),
  explanation: z.string().min(1),
  ideaIds: z.array(z.string()).optional(),
  chosenIndexes: z.array(z.number().int().nonnegative()).optional(),
});
export type QuizQuestion = z.infer<typeof quizQuestionSchema>;

// A Visual (ADR 0007): a table, chart or diagram as data, which the app checks and draws. Each carries a one-sentence
// summary (what Claude sees of it later), the locations its content comes from, and, when its numbers are worked out
// rather than quoted from the Documents, how (`workedOutFrom`, e.g. "A = P(1 + r)^t, P = £1,000, r = 5%"). The limits
// zod can't state (each row as long as the columns, each series as long as the x values, word counts, the numbers
// rule) are the Visual checks' (`visualChecks.ts`).
const visualCommon = {
  summary: z.string().min(1),
  sources: z.array(sourceLocationSchema).min(1),
  workedOutFrom: z.string().min(1).optional(),
};

export const maxTableColumns = 8;
export const maxTableRows = 20;
export const maxChartPoints = 40;
export const maxChartSeries = 4;
export const maxDiagramSteps = 8;

export const visualSchema = z.discriminatedUnion("kind", [
  // A header row and rows of cells: short text, a number ("£1,628.89", "5%"), `$…$` maths or a glossary term.
  z.object({
    kind: z.literal("table"),
    ...visualCommon,
    columns: z.array(z.string().min(1)).min(2).max(maxTableColumns),
    rows: z.array(z.array(z.string()).min(1).max(maxTableColumns)).min(1).max(maxTableRows),
  }),
  // Lines or groups of bars over the x values (labels or numbers), both axes labelled with their units.
  z.object({
    kind: z.literal("chart"),
    ...visualCommon,
    chartKind: z.enum(["line", "bar"]),
    xLabel: z.string().min(1),
    yLabel: z.string().min(1),
    xValues: z
      .array(z.union([z.string().min(1), z.number()]))
      .min(1)
      .max(maxChartPoints),
    series: z
      .array(z.object({ name: z.string().min(1), values: z.array(z.number()).min(1).max(maxChartPoints) }))
      .min(1)
      .max(maxChartSeries),
  }),
  // A chain of steps, no branches; `loops` takes the last step back to the first, for a cycle.
  z.object({
    kind: z.literal("diagram"),
    ...visualCommon,
    steps: z
      .array(z.object({ label: z.string().min(1), note: z.string().min(1).optional() }))
      .min(2)
      .max(maxDiagramSteps),
    loops: z.boolean(),
  }),
]);
export type Visual = z.infer<typeof visualSchema>;
export type VisualKind = Visual["kind"];

// A Visual as a Lesson reply carries it: any value, so one breaking `visualSchema` (21 rows, a wrong kind) fails only
// itself, never the whole reply. The Visual checks hold it to `visualSchema`, name it in the one retry, then drop it.
// Claude is still sent `visualSchema`'s shape (`toClaudeJsonSchema`).
export const visualReplySchema = z.unknown();

// What a Lesson teaches, as Claude wrote it. Its text uses the safe renderer's block markup. A section and the Example
// may each hold one Visual, shown after its text.
export const lessonContentSchema = z.object({
  title: z.string().min(1),
  whyItMatters: z.string().min(1),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1),
        text: z.string().min(1),
        sources: z.array(sourceLocationSchema).min(1),
        // A Review lesson's section names the ideas it connects.
        ideaIds: z.array(z.string()).optional(),
        // Marks a section rewritten with a Side question's answer worked in ("Add to this lesson").
        addedFromQuestion: z.boolean().optional(),
        visual: visualSchema.optional(),
      }),
    )
    .min(1)
    .max(8),
  example: z.object({
    text: z.string().min(1),
    source: sourceLocationSchema.optional(),
    visual: visualSchema.optional(),
  }),
  recap: z.array(z.string().min(1)).min(1),
  buildsOnIdeaIds: z.array(z.string()),
  // The compressed essence for the reference sheets: formulas, rules and definitions, one line each.
  referenceEntries: z.array(z.object({ label: z.string().min(1), text: z.string().min(1) })),
});
export type LessonContent = z.infer<typeof lessonContentSchema>;

// A Visual's words, whichever its kind: its summary and `workedOutFrom`, a table's header and cells, a chart's axis
// labels, x values and series names, a diagram's step labels and notes. Its kind, sources, chart kind, series values
// and loop are the Visual's own, never translated. A number among the x values stays a number; numbers written in the
// words (a cell's "£1,628.89") are the translation checks' to keep.
export const visualTextSchema = z.object({
  summary: z.string().min(1),
  workedOutFrom: z.string().min(1).optional(),
  columns: z.array(z.string()).optional(),
  rows: z.array(z.array(z.string())).optional(),
  xLabel: z.string().optional(),
  yLabel: z.string().optional(),
  xValues: z.array(z.union([z.string(), z.number()])).optional(),
  series: z.array(z.object({ name: z.string() })).optional(),
  steps: z.array(z.object({ label: z.string(), note: z.string().optional() })).optional(),
});
export type VisualText = z.infer<typeof visualTextSchema>;

// A Lesson's text with its Quiz's, in the stored order: sections, recap lines, reference entries, Quiz questions and
// their choices by position. The choices' order is the shuffled one, so the correct indexes hold for every version.
export const lessonTextSchema = z.object({
  content: z.object({
    title: z.string().min(1),
    whyItMatters: z.string().min(1),
    sections: z.array(
      z.object({ heading: z.string().min(1), text: z.string().min(1), visual: visualTextSchema.optional() }),
    ),
    example: z.object({ text: z.string().min(1), visual: visualTextSchema.optional() }),
    recap: z.array(z.string().min(1)),
    referenceEntries: z.array(z.object({ label: z.string().min(1), text: z.string().min(1) })),
  }),
  quiz: z.array(
    z.object({ question: z.string().min(1), choices: z.array(z.string().min(1)), explanation: z.string().min(1) }),
  ),
});
export type LessonText = z.infer<typeof lessonTextSchema>;

// A Lesson on one Key idea, or a Review lesson connecting a group of them. Numbered across both kinds; its saved
// page is `learn/lessons/<fileName>`.
export const lessonSchema = z.object({
  number: z.number().int().positive(),
  kind: z.enum(["idea", "review"]),
  ideaIds: z.array(z.string()).min(1),
  createdAt: z.iso.datetime(),
  fileName: z.string().regex(/^\d{4}-[a-z0-9-]+\.html$/),
  content: lessonContentSchema,
  // As many questions as the Quiz length when it was written.
  quiz: z.array(quizQuestionSchema).min(1).max(maxQuizLength),
  writtenIn: languageSchema.optional(),
  translations: translationsOf(lessonTextSchema),
  // Claude wrote Visuals for this version that the Visual checks dropped. Learn's conversation has seen them, so Ask
  // Claude on this Lesson is told which ones the learner sees.
  visualsDropped: z.literal(true).optional(),
});
export type Lesson = z.infer<typeof lessonSchema>;

// Learn progress (`learn/learn.json`), kept apart from Grill's: Learn reads Grill's Statuses, never writes them.
export const learnProgressSchema = z.object({
  stage: learnStageSchema,
  // Learn's own Claude conversation, never shared with Grill's; absent before its first call.
  sdkSessionId: z.string().min(1).optional(),
  // As Grill's: the Directions edit this conversation knows of.
  directionsToldAt: z.iso.datetime().optional(),
  // In the order they were written.
  lessons: z.array(lessonSchema).default([]),
  sideQuestions: z.array(sideQuestionSchema).default([]),
});
export type LearnProgress = z.infer<typeof learnProgressSchema>;

// Commands either Mode sends. A Key idea without an id is one the learner added.
export const sharedCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("updateBriefing"),
    ideas: z.array(z.object({ id: z.string().optional(), title: z.string(), description: z.string() })),
  }),
  // `term` names the term as it stands; `newTerm` and `definition` replace it.
  z.object({ type: z.literal("editGlossaryTerm"), term: z.string(), newTerm: z.string(), definition: z.string() }),
  z.object({ type: z.literal("deleteGlossaryTerm"), term: z.string() }),
  // Changes the shown title only; the Session id and its folder keep their name.
  z.object({ type: z.literal("renameSession"), title: z.string() }),
  // At any Stage; what Claude writes from then on follows them, and nothing already written changes.
  z.object({ type: z.literal("setDirections"), directions: z.string() }),
  // Notes for Claude: kept for every later Lesson and answer, or only where `ideaId` is involved.
  z.object({ type: z.literal("addNote"), text: z.string(), ideaId: z.string().optional() }),
  z.object({ type: z.literal("editNote"), noteId: z.string(), text: z.string(), ideaId: z.string().optional() }),
  z.object({ type: z.literal("deleteNote"), noteId: z.string() }),
  // Translates every piece of the Session missing in the current Language, the Briefing first.
  z.object({ type: z.literal("translateSession") }),
  // Writes the Session's files again from its saved records, with no Claude call: Retry after a save that kept the
  // records but couldn't write the files.
  z.object({ type: z.literal("writeFiles") }),
]);
export type SharedCommand = z.infer<typeof sharedCommandSchema>;

// What "Say that again, simpler" restates: the Briefing summary, a closed Question's feedback, or a Side question's
// answer, by its place in Grill's list (oldest first).
export const simplifyTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("briefing") }),
  z.object({ kind: z.literal("feedback"), questionId: z.string() }),
  z.object({ kind: z.literal("sideAnswer"), sideQuestionIndex: z.number().int().nonnegative() }),
]);
export type SimplifyTarget = z.infer<typeof simplifyTargetSchema>;

export const grillCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("acceptBriefing") }),
  // The Answer: the text written for an Open answer, or the options `picked` (indexes) on a choice Question.
  z.object({
    type: z.literal("answer"),
    questionId: z.string(),
    answer: z.string().optional(),
    picked: z.array(z.number().int().nonnegative()).optional(),
  }),
  z.object({ type: z.literal("hint"), questionId: z.string() }),
  z.object({ type: z.literal("giveUp"), questionId: z.string() }),
  z.object({ type: z.literal("nextRound") }),
  z.object({ type: z.literal("writeSummary") }),
  z.object({ type: z.literal("sideQuestion"), question: z.string() }),
  z.object({ type: z.literal("simplify"), target: simplifyTargetSchema }),
  // Shrinks Grill's Claude conversation so later calls stay small.
  z.object({ type: z.literal("compact") }),
  // Empties the Side question panel; Claude's memory of the answers stays.
  z.object({ type: z.literal("clearSideQuestions") }),
  // Back to the saved Briefing, cancelling Grill's other commands and deleting its Claude conversation.
  z.object({ type: z.literal("startOver") }),
]);
export type GrillCommand = z.infer<typeof grillCommandSchema>;

// What Learn's "Say that again, simpler" restates: the shared Briefing summary, or a Side question's answer, by its
// place in Learn's list (oldest first).
export const learnSimplifyTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("briefing") }),
  z.object({ kind: z.literal("sideAnswer"), sideQuestionIndex: z.number().int().nonnegative() }),
]);
export type LearnSimplifyTarget = z.infer<typeof learnSimplifyTargetSchema>;

export const learnCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("learnStart") }),
  // `ideaId` is the Key idea to learn first ("📘 Learn this" from Grill); else the app picks.
  z.object({ type: z.literal("learnAcceptBriefing"), ideaId: z.string().optional() }),
  // Writes the Lesson on a Key idea that has none: `ideaId`'s, else the next one Learn picks.
  z.object({ type: z.literal("openLesson"), ideaId: z.string().optional() }),
  // Writes the next Review lesson, once every idea's Lesson is done.
  z.object({ type: z.literal("openReviewLesson") }),
  // Checks one Quiz question with no Claude call; the latest answer replaces any earlier one.
  z.object({
    type: z.literal("answerQuiz"),
    lessonNumber: z.number().int().positive(),
    questionIndex: z.number().int().nonnegative(),
    chosenIndexes: z.array(z.number().int().nonnegative()),
  }),
  z.object({ type: z.literal("learnSimplify"), target: learnSimplifyTargetSchema }),
  // "Ask Claude" in Learn, answered fully (the Quiz is practice). `lessonNumber` is the Lesson open when asked.
  z.object({
    type: z.literal("learnSideQuestion"),
    question: z.string(),
    lessonNumber: z.number().int().positive().optional(),
  }),
  // Shrinks Learn's Claude conversation so later calls stay small.
  z.object({ type: z.literal("learnCompact") }),
  // Empties Learn's Side question panel; Claude's memory of the answers stays.
  z.object({ type: z.literal("learnClearSideQuestions") }),
  // Rewrites a Lesson with a Side question's answer worked in and marked; its Quiz is written anew, answers reset.
  z.object({
    type: z.literal("addAnswerToLesson"),
    lessonNumber: z.number().int().positive(),
    sideQuestionIndex: z.number().int().nonnegative(),
  }),
  // Writes a Lesson again from the documents in a fresh Claude conversation, following the Notes; its answers reset.
  z.object({ type: z.literal("regenerateLesson"), lessonNumber: z.number().int().positive() }),
  // Back to the saved Briefing, cancelling Learn's other commands and deleting its Lessons, files and conversation.
  z.object({ type: z.literal("learnStartOver") }),
]);
export type LearnCommand = z.infer<typeof learnCommandSchema>;

// What the Session page asks the server to do. Later commands join these unions.
export const sessionCommandSchema = z.discriminatedUnion("type", [
  sharedCommandSchema,
  grillCommandSchema,
  learnCommandSchema,
]);
export type SessionCommand = z.infer<typeof sessionCommandSchema>;

// A Piece: one part of a Session translated as a whole, by one translate call (ADR 0005).
export const translationPieceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("briefing") }),
  z.object({ kind: z.literal("lesson"), lessonNumber: z.number().int().positive() }),
  z.object({ kind: z.literal("round"), roundNumber: z.number().int().positive() }),
  // A Mode's Side questions: Claude's answers to them.
  z.object({ kind: z.literal("sideQuestions"), mode: modeSchema }),
  z.object({ kind: z.literal("summary") }),
]);
export type TranslationPiece = z.infer<typeof translationPieceSchema>;

// The offer to translate: how many pieces have no version in the current Language, and about how many minutes
// translating them takes. Null when every piece has one.
export const translationOfferSchema = z.object({
  missingPieces: z.number().int().positive(),
  minutes: z.number().int().positive(),
});
export type TranslationOffer = z.infer<typeof translationOfferSchema>;

// What a Session page renders: the Session and each Mode's progress (null before that Mode starts) as shown in the
// current Language (each piece's version in it, else its original, with no `writtenIn` or `translations`; an open
// choice Question without its answer), the offer to translate the rest, and the command Claude is working on or the
// last one that failed (its Retry re-sends that command).
export const sessionViewSchema = z.object({
  session: sessionSchema,
  grill: shownGrillProgressSchema.nullable(),
  learn: learnProgressSchema.nullable(),
  translation: translationOfferSchema.nullable(),
  // `progress`, for work done in counted steps (translateSession): the steps done before the current one, of all.
  busy: z
    .object({
      command: sessionCommandSchema,
      message: z.string(),
      progress: z.object({ done: z.number().int().min(0), total: z.number().int().min(1) }).optional(),
    })
    .nullable(),
  error: z.object({ command: sessionCommandSchema, message: z.string() }).nullable(),
});
export type SessionView = z.infer<typeof sessionViewSchema>;

// The Session events stream: the current view first, then every new view, or `removed`, which ends the stream.
export const sessionEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("view"), view: sessionViewSchema }),
  z.object({ type: z.literal("removed") }),
]);
export type SessionEvent = z.infer<typeof sessionEventSchema>;

// A Session as the home lists it. `stage` is Grill's, else `briefing` once a Briefing exists, else `reading`;
// `learnStage` is Learn's, absent before Learn starts. `modes` are the Modes started; before any, the one it was
// started with (both if unknown).
export const sessionListItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  stage: z.union([z.literal("reading"), grillStageSchema]),
  roundCount: z.number().int().nonnegative(),
  understoodCount: z.number().int().nonnegative(),
  ideaCount: z.number().int().nonnegative(),
  learnStage: learnStageSchema.optional(),
  // Idea Lessons whose Quiz is all answered.
  lessonsDoneCount: z.number().int().nonnegative(),
  modes: z.array(modeSchema),
  removedAt: z.iso.datetime().optional(),
});
export type SessionListItem = z.infer<typeof sessionListItemSchema>;

// A folder in the Sessions folder that can't be opened as a Session, and why.
export const damagedFolderSchema = z.object({ folder: z.string(), problem: z.string() });
export type DamagedFolder = z.infer<typeof damagedFolderSchema>;

// The Sessions folders this app knows, the open one, and why it can't be changed when the environment fixes it.
export const sessionsFoldersSchema = z.object({
  folders: z.array(z.string()),
  currentFolder: z.string(),
  lockedReason: z.string().optional(),
});
export type SessionsFolders = z.infer<typeof sessionsFoldersSchema>;

// A change to the Sessions folders list from the home's SessionsFolderBar.
export const sessionsFolderChangeSchema = z.object({
  type: z.enum(["select", "add", "remove"]),
  folder: z.string(),
});
export type SessionsFolderChange = z.infer<typeof sessionsFolderChangeSchema>;

// The Effort Setting: how hard Claude works on each call, from the levels the Model supports.
export const effortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type Effort = z.infer<typeof effortSchema>;

// A row of the Model list, as the Agent SDK's `supportedModels()` gives it: `value` is what a call is made with (a
// model id, or an alias such as `default` or `opus`), `resolvedModel` the model an alias points to now.
export const modelInfoSchema = z.object({
  value: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string(),
  resolvedModel: z.string().min(1).optional(),
  supportsEffort: z.boolean(),
  supportedEffortLevels: z.array(effortSchema),
});
export type ModelInfo = z.infer<typeof modelInfoSchema>;

// The Model list: the models the Claude login offered at the last "Update models" (`updatedAt`), or the built-in list
// (`updatedAt` null, shared/modelChoice.ts) before the first.
export const modelListSchema = z.object({
  updatedAt: z.iso.datetime().nullable(),
  models: z.array(modelInfoSchema).min(1),
});
export type ModelList = z.infer<typeof modelListSchema>;

// The Settings the Settings page shows and changes: what GET /api/settings answers. PUT /api/settings takes one of them
// or more (`settingsChangeSchema`) and answers them all. `model` and `effort` are the ones resolved against the Model
// list (shared/modelChoice.ts); `effort` is absent when the Model supports none. The Model list itself isn't changed
// through PUT.
export const settingsSchema = z.object({
  language: languageSchema,
  quizLength: quizLengthSchema,
  grillFormats: grillFormatsSchema,
  textSize: textSizeSchema,
  model: z.string().min(1),
  effort: effortSchema.optional(),
  modelList: modelListSchema,
});
export type Settings = z.infer<typeof settingsSchema>;
export const settingsChangeSchema = settingsSchema
  .omit({ modelList: true })
  .partial()
  .refine((change) => Object.keys(change).length > 0);
export type SettingsChange = z.infer<typeof settingsChangeSchema>;

// What POST /api/settings/models ("Update models") answers: the Settings on the new Model list, plus a `notice` when the
// saved Model is no longer offered, naming it (`from`, its display name in the list before, else its value) and the
// Model it switched to (`to`, its display name).
export const modelsUpdatedSchema = settingsSchema.extend({
  notice: z.object({ from: z.string().min(1), to: z.string().min(1) }).optional(),
});
export type ModelsUpdated = z.infer<typeof modelsUpdatedSchema>;

// settings.json, as the Settings store reads and writes it: other keys are kept as they are, so a newer app's settings
// survive this one saving. The Language isn't saved: each launch starts in English (an older app's `language` key is
// kept as it is and never read).
export const settingsFileSchema = z.looseObject({
  sessionsFolders: z.array(z.string()).optional(),
  currentSessionsFolder: z.string().optional(),
  quizLength: quizLengthSchema.optional(),
  grillFormats: grillFormatsSchema.optional(),
  textSize: textSizeSchema.optional(),
  // The Model and Effort as chosen: the store resolves them against the Model list each time they are read.
  model: z.string().min(1).optional(),
  effort: effortSchema.optional(),
  // Saved by the last successful "Update models"; absent before it, when the built-in list stands in.
  modelList: modelListSchema.extend({ updatedAt: z.iso.datetime() }).optional(),
});
export type SettingsFile = z.infer<typeof settingsFileSchema>;

// `rendered.json` in a Session folder: the Language its Summary file and Learn's saved pages were last rendered in, so
// opening the Session in the other one renders them again.
export const renderedFilesSchema = z.object({ language: languageSchema });

// What the Windows folder picker returned: the chosen folder, or null when the learner cancelled.
export const pickedFolderSchema = z.object({ folder: z.string().nullable() });
export type PickedFolder = z.infer<typeof pickedFolderSchema>;

// What each Mode's home loads.
export const homeDataSchema = z.object({
  // Sessions not removed, most recently changed first.
  sessions: z.array(sessionListItemSchema),
  damagedFolders: z.array(damagedFolderSchema),
  // Every folder name in the open Sessions folder, removed Sessions included: no new Session may take one.
  takenNames: z.array(z.string()),
  // The open Sessions folder.
  sessionsRoot: z.string(),
  sessionsFolders: sessionsFoldersSchema,
});
export type HomeData = z.infer<typeof homeDataSchema>;

// A file named with its content hash: what the new-Session form knows of a dropped or kept Document before Start.
export const documentRefSchema = z.object({ name: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
export type DocumentRef = z.infer<typeof documentRefSchema>;

// The dropped files the new-Session form asks about before Start.
export const documentCheckRequestSchema = z.object({ files: z.array(documentRefSchema) });
export type DocumentCheckRequest = z.infer<typeof documentCheckRequestSchema>;

// Per dropped file: read as it is (`none`), already in the conversion cache, or still to convert; and any problem
// that stops it being used.
export const documentCheckSchema = z.object({
  name: z.string(),
  conversion: z.enum(["none", "cached", "needed"]),
  problem: z.string().optional(),
});
export type DocumentCheck = z.infer<typeof documentCheckSchema>;

export const documentChecksSchema = z.object({ files: z.array(documentCheckSchema) });
export type DocumentChecks = z.infer<typeof documentChecksSchema>;

// Why a Web link's page or linked file wasn't fetched, or why its crawl was refused: the WebFetcher's own problems
// (an address that isn't http or https, is on this computer, or is link-local; no answer; too slow, too large, too
// many redirects),
// the Crawler's (a redirect leaving the scope or into what robots.txt disallows; an error status; a type no Document
// has), and a link that isn't an address at all. The server strings word each in the Language.
export const webProblemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("invalidLink") }),
  z.object({ kind: z.literal("notHttp") }),
  z.object({ kind: z.literal("thisComputer") }),
  // 169.254.0.0/16 or fe80::/10, where cloud servers answer with their metadata.
  z.object({ kind: z.literal("linkLocal") }),
  z.object({ kind: z.literal("unreachable") }),
  z.object({ kind: z.literal("timeout"), seconds: z.number() }),
  z.object({ kind: z.literal("tooLarge"), megabytes: z.number() }),
  z.object({ kind: z.literal("tooManyRedirects"), limit: z.number() }),
  // `to`: the address it was redirected to.
  z.object({ kind: z.literal("movedOutsideReach"), to: z.string() }),
  z.object({ kind: z.literal("robotsDisallowed") }),
  z.object({ kind: z.literal("status"), status: z.number() }),
  z.object({ kind: z.literal("unsupportedType"), contentType: z.string() }),
]);
export type WebProblem = z.infer<typeof webProblemSchema>;

// Starts crawling a Web link from the new-Session form: at most `maxPages` items (50 unless given, 1–200), with its
// Reach (Under this address unless given) and, for Linked from this page, its clicks (2 unless given). The link itself
// is checked by the crawl API, which words its problem in the Language.
export const crawlRequestSchema = z.object({
  url: z.string(),
  maxPages: z.number().int().min(1).max(maxMaxPages).default(defaultMaxPages),
  reach: reachSchema.default("under"),
  clicks: clicksSchema.optional(),
});
export type CrawlRequest = z.infer<typeof crawlRequestSchema>;

// One item a crawl found, in the order fetched; a page whose content an earlier item has is left out. `id` is its
// content hash, which the fetched-pages store keeps its original by (null for an item that failed, with its `problem`
// worded in the Language). `name` is what its Document would be called: the page's title, else its first heading,
// else its address's last part, made safe and unique as Document names are. `address` is where it was fetched from,
// after redirects. `words` is the main text's word count (null for a PDF, whose text the server doesn't read, and for
// a failed item); `readable` is false for a failed item, an empty file, and a page with fewer than 30 words.
// `alreadyFetched`: the store held this content before the crawl.
export const foundItemSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  address: z.string(),
  type: documentTypeSchema.nullable(),
  words: z.number().nullable(),
  readable: z.boolean(),
  problem: z.string().optional(),
  alreadyFetched: z.boolean(),
});
export type FoundItem = z.infer<typeof foundItemSchema>;

// A crawl as the form follows it, and each event of its stream: running (the items found so far, the address
// being fetched, null until the first page's fetch, and `rendering`: it reads pages with the browser, which is
// slower, from its first render on); ended with its items (done, stopped at the limit with more left,
// cancelled) and how many items were left out because an earlier one had their content (`duplicates`: the limit
// counts them too); or refused before any page was fetched, with the reason worded in the Language. Each carries the
// request's Reach, and Linked from this page's clicks. `onlyStartPage`: an Under-this-address crawl ended done with one
// item listed, for the form's hint to try Linked from this page. `noBrowser`: a page needed rendering but neither Edge
// nor Chrome was found, so its pages built by JavaScript stayed with nothing readable.
const crawlFields = {
  id: z.string(),
  url: z.string(),
  maxPages: z.number(),
  reach: reachSchema,
  clicks: clicksSchema.optional(),
};
// How a crawl that fetched pages ended: it ran out of pages, reached the limit with more left, or was cancelled.
export const crawlEndSchema = z.enum(["done", "stoppedAtLimit", "cancelled"]);
export type CrawlEnd = z.infer<typeof crawlEndSchema>;
export const crawlViewSchema = z.discriminatedUnion("state", [
  z.object({
    ...crawlFields,
    state: z.literal("running"),
    found: z.number(),
    fetching: z.string().nullable(),
    rendering: z.boolean(),
  }),
  z.object({
    ...crawlFields,
    state: crawlEndSchema,
    items: z.array(foundItemSchema),
    duplicates: z.number().int().nonnegative(),
    onlyStartPage: z.boolean(),
    noBrowser: z.boolean(),
  }),
  z.object({ ...crawlFields, state: z.literal("refused"), refusal: z.string() }),
]);
export type CrawlView = z.infer<typeof crawlViewSchema>;

// What a server said identifies a version of a page (its ETag and Last-Modified), so a later request asks for the page
// only if it changed.
export const validatorsSchema = z.object({ etag: z.string().optional(), lastModified: z.string().optional() });
export type Validators = z.infer<typeof validatorsSchema>;

// The fetched-pages store's index entry for an address as linked: the content last fetched from it, by its hash, and
// the validators its server sent with it.
export const fetchedAddressSchema = validatorsSchema.extend({
  address: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type FetchedAddress = z.infer<typeof fetchedAddressSchema>;

// What the fetched-pages store keeps beside a fetched original: where it was found and fetched from, its title (an
// HTML page's, else null), its Document type and its Content-Type as served, which gives the charset it is read in.
export const fetchedPageSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  address: z.string(),
  finalAddress: z.string(),
  title: z.string().nullable(),
  type: documentTypeSchema,
  contentType: z.string(),
  fetchedAt: z.iso.datetime(),
});
export type FetchedPage = z.infer<typeof fetchedPageSchema>;

// What the Restore dialog lists: the Sessions deleted with their folder kept, most recently removed first.
export const removedSessionsSchema = z.object({ sessions: z.array(sessionListItemSchema) });
export type RemovedSessions = z.infer<typeof removedSessionsSchema>;

// Restores a removed Session, or copies a Session folder in from elsewhere (a backup, say).
export const restoreRequestSchema = z.union([
  z.object({ sessionId: z.string() }).strict(),
  z.object({ externalFolder: z.string() }).strict(),
]);
export type RestoreRequest = z.infer<typeof restoreRequestSchema>;

// The fields of the new-Session form, sent as multipart alongside the dropped files. A Copy also names the original
// (`copiedFrom`) and, under repeated `keptFileNames` parts, the original's Documents it keeps. Repeated
// `fetchedItems` parts (each a `fetchedItemSchema` as JSON) and `webLinks` parts carry what a Web link added.
export const newSessionFieldsSchema = z.object({
  name: z.string(),
  directions: z.string(),
  startWith: modeSchema,
  copiedFrom: z.string().optional(),
});

// A found item the form sends at Start to become a Document (or saves to a Page set): its id (content hash) in the
// fetched-pages store, the name the form showed for it, and the address it showed. That address is taken only when the
// store saw the content there; else the store's first address is, so an address never comes from the request unchecked.
export const fetchedItemSchema = z.object({ id: z.string(), name: z.string().min(1), address: z.string().optional() });
export type FetchedItem = z.infer<typeof fetchedItemSchema>;

// What "⧉ Copy as new session" fills the new-Session form with: the original's Directions, Documents (by
// name and content hash, so the form can check them like dropped files; a web Document with its address; `words`, its
// text's word count, when the server has its text: not for a PDF) and Web links, and a free name for the copy.
export const copyPrefillSchema = z.object({
  copiedFrom: z.string(),
  suggestedName: z.string(),
  directions: z.string(),
  files: z.array(
    documentRefSchema.extend({
      address: webAddressSchema.optional(),
      words: z.number().int().nonnegative().optional(),
    }),
  ),
  webLinks: z.array(webLinkSchema),
});
export type CopyPrefill = z.infer<typeof copyPrefillSchema>;

// Saves found items to a Page set: the folder the learner chose (a full path; created if it isn't there), the Web
// links they were found from, with their Reach, and the ticked items, as Start sends them.
export const pageSetSaveSchema = z.object({
  folder: z.string(),
  webLinks: z.array(webLinkSchema),
  items: z.array(fetchedItemSchema).min(1),
});
export type PageSetSave = z.infer<typeof pageSetSaveSchema>;

// What saving did: the folder saved to, as the server resolved it; how many items were new to the Page set (`added`),
// replaced a page at the same address whose content changed (`replaced`), and how many of its pages are as they were
// (`kept`: those not saved this time, and those saved with the same content).
export const pageSetSavedSchema = z.object({
  folder: z.string(),
  added: z.number().int().nonnegative(),
  replaced: z.number().int().nonnegative(),
  kept: z.number().int().nonnegative(),
});
export type PageSetSaved = z.infer<typeof pageSetSavedSchema>;

// A Page set's folder, for "📂 Open folder" and "📂 Add a Page set…".
export const pageSetFolderSchema = z.object({ folder: z.string() });

// A Page set as "📂 Add a Page set…" adds it to the new-Session form: its folder, as the server resolved it; its Web
// links, with their Reach, which a Session made from its pages keeps; and its pages as found items, each by its id in
// the fetched-pages store (where opening put it), named after its file. A page whose file is gone is an item with no
// id, and its problem.
export const pageSetOpenedSchema = z.object({
  folder: z.string(),
  webLinks: z.array(webLinkSchema),
  items: z.array(foundItemSchema),
});
export type PageSetOpened = z.infer<typeof pageSetOpenedSchema>;

// A file in a Page set, by its path from the Page set's folder: `pages/<name>` or `text/<name>`, the name a Document
// name (never a folder of its own, nothing Windows forbids).
const pageSetFileSchema = (folder: "pages" | "text") =>
  z.string().refine((path) => {
    const name = path.slice(folder.length + 1);
    // eslint-disable-next-line no-control-regex -- control characters are exactly what a name can't hold
    return path.startsWith(`${folder}/`) && /^[^\\/:*?"<>|\u0000-\u001f]+$/.test(name) && !/[ .]$/.test(name);
  });

// A Page set's index, `page-set.json`: its Web links, with their Reach, and per page: its original (`file`, as fetched,
// as rendered for a JavaScript page), its main text as Markdown (`text`, null for a PDF, whose text the server doesn't
// read), the address it was fetched from, its title, its main text's words (null for a PDF), its Document type, its
// Content-Type as served (for the charset), its id (content hash) when saved, and when it was saved.
export const pageSetPageSchema = z.object({
  file: pageSetFileSchema("pages"),
  text: pageSetFileSchema("text").nullable(),
  address: webAddressSchema,
  title: z.string().nullable(),
  words: z.number().int().nonnegative().nullable(),
  type: documentTypeSchema,
  contentType: z.string(),
  id: z.string().regex(/^[0-9a-f]{64}$/),
  savedOn: z.iso.datetime(),
});
export type PageSetPage = z.infer<typeof pageSetPageSchema>;

export const pageSetIndexSchema = z.object({
  version: z.literal(1),
  webLinks: z.array(webLinkSchema),
  pages: z.array(pageSetPageSchema),
});
export type PageSetIndex = z.infer<typeof pageSetIndexSchema>;
