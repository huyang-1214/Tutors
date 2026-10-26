// The JSON each step asks Claude for. Each is also sent to Claude as the reply's JSON schema.
import { z } from "zod";
import {
  briefingTextSchema,
  glossaryTermSchema,
  glossaryTermTextSchema,
  grillSummaryTextSchema,
  keyIdeaTextSchema,
  lessonTextSchema,
  maxQuizLength,
  questionFormatSchema,
  roundTextSchema,
  sideQuestionTextSchema,
  sourceLocationSchema,
  visualReplySchema,
} from "../../shared/schemas";

// A glossary term as Claude writes it: what it was written in, its Translations and whether the learner edited it are
// the app's to record.
const glossaryTermReplySchema = glossaryTermSchema.pick({ term: true, definition: true, source: true });

export const briefReplySchema = z.object({
  summary: z.string().min(1),
  ideas: z
    .array(
      z.object({
        title: z.string().min(1),
        description: z.string().min(1),
        sources: z.array(sourceLocationSchema).min(1),
      }),
    )
    .min(5)
    .max(12),
  glossary: z.array(glossaryTermReplySchema),
});
export type BriefReply = z.infer<typeof briefReplySchema>;

export const findSourcesReplySchema = z.object({
  ideas: z.array(z.object({ ideaId: z.string(), sources: z.array(sourceLocationSchema) })),
});
export type FindSourcesReply = z.infer<typeof findSourcesReplySchema>;

// The exact passage that settles an Answer, with its location.
const quoteSchema = z.object({ text: z.string().min(1), location: sourceLocationSchema });

// Each Question in the format Claude picked for its slot (absent means open). A single or multiple Question also has
// its choices in Claude's order, the right ones, an explanation and a quote: the Round checks hold it to them.
export const buildRoundReplySchema = z.object({
  questions: z
    .array(
      z.object({
        number: z.number().int(),
        format: questionFormatSchema.optional(),
        text: z.string().min(1),
        choices: z.array(z.string().min(1)).min(3).max(5).optional(),
        correctIndexes: z.array(z.number().int().nonnegative()).optional(),
        explanation: z.string().min(1).optional(),
        quote: quoteSchema.optional(),
      }),
    )
    .min(1)
    .max(5),
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});
export type BuildRoundReply = z.infer<typeof buildRoundReplySchema>;

export const gradeReplySchema = z.object({
  verdicts: z.array(z.object({ ideaId: z.string(), verdict: z.enum(["correct", "partial", "wrong"]) })).min(1),
  feedback: z.string().min(1),
  quote: quoteSchema.optional(),
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});
export type GradeReply = z.infer<typeof gradeReplySchema>;

export const hintReplySchema = z.object({
  hint: z.string().min(1),
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});

// The Summary as Grill stores it.
export const summarizeReplySchema = grillSummaryTextSchema;
export type SummarizeReply = z.infer<typeof summarizeReplySchema>;

// A Hint for an open Question in place of an answer that would give it away, marked by isHint.
export const sideQuestionReplySchema = z.object({
  answer: z.string().min(1),
  location: sourceLocationSchema.optional(),
  isHint: z.boolean(),
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});

// wait-what's restatement, in the Session glossary's words.
export const simplifyReplySchema = z.object({ simpler: z.string().min(1) });

// A Lesson on one Key idea (guide §3.6): its content and Quiz side by side, the choices in Claude's order. A section
// and the Example may each carry a Visual, which only the Visual checks hold to its schema, so a broken one is dropped
// rather than failing the Lesson. The Quiz may hold any count a Quiz length allows: only the soft check asks for the
// one set.
export const lessonReplySchema = z.object({
  title: z.string().min(1),
  whyItMatters: z.string().min(1),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1),
        text: z.string().min(1),
        sources: z.array(sourceLocationSchema).min(1),
        visual: visualReplySchema.optional(),
      }),
    )
    .min(1)
    .max(6),
  example: z.object({
    text: z.string().min(1),
    source: sourceLocationSchema.optional(),
    visual: visualReplySchema.optional(),
  }),
  recap: z.array(z.string().min(1)).min(2).max(5),
  buildsOnIdeaIds: z.array(z.string()),
  referenceEntries: z.array(z.object({ label: z.string().min(1), text: z.string().min(1) })),
  quiz: z
    .array(
      z.object({
        question: z.string().min(1),
        kind: z.enum(["single", "multiple"]),
        choices: z.array(z.string().min(1)).min(3).max(5),
        correctIndexes: z.array(z.number().int().nonnegative()).min(1),
        explanation: z.string().min(1),
      }),
    )
    .min(1)
    .max(maxQuizLength),
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});
export type LessonReply = z.infer<typeof lessonReplySchema>;

// A Review lesson connecting a group of Key ideas: like a Lesson, but each section and quiz question names its ideas.
export const reviewLessonReplySchema = lessonReplySchema.extend({
  sections: z
    .array(lessonReplySchema.shape.sections.element.extend({ ideaIds: z.array(z.string()).min(1) }))
    .min(1)
    .max(8),
  quiz: z
    .array(
      z.object({
        question: z.string().min(1),
        kind: z.enum(["single", "multiple"]),
        choices: z.array(z.string().min(1)).min(3).max(5),
        correctIndexes: z.array(z.number().int().nonnegative()).min(1),
        explanation: z.string().min(1),
        ideaIds: z.array(z.string()).min(1),
      }),
    )
    .min(1)
    .max(maxQuizLength),
});
export type ReviewLessonReply = z.infer<typeof reviewLessonReplySchema>;

// "Add to this lesson": the Lesson rewritten, each section that now carries the answer's point marked.
const markedSection = { addedFromQuestion: z.boolean().optional() };
export const lessonRewriteReplySchema = lessonReplySchema.extend({
  sections: z.array(lessonReplySchema.shape.sections.element.extend(markedSection)).min(1).max(6),
});
export type LessonRewriteReply = z.infer<typeof lessonRewriteReplySchema>;
export const reviewLessonRewriteReplySchema = reviewLessonReplySchema.extend({
  sections: z.array(reviewLessonReplySchema.shape.sections.element.extend(markedSection)).min(1).max(8),
});

// The translate step's replies, one per kind of piece: its text in the shape it was sent, which is the records' text
// shape (shared/schemas.ts). The structure check holds a reply to exactly the fields and items sent.
export const translateBriefingReplySchema = z.object({
  briefing: briefingTextSchema.optional(),
  ideas: z.array(keyIdeaTextSchema.extend({ id: z.string() })).optional(),
  glossary: z.array(glossaryTermTextSchema).optional(),
});
// Each Quiz question's correct indexes go with its choices, so Claude keeps every choice in its place.
export const translateLessonReplySchema = lessonTextSchema.extend({
  quiz: z.array(
    lessonTextSchema.shape.quiz.element.extend({ correctIndexes: z.array(z.number().int().nonnegative()) }),
  ),
});
// So does each choice Question's.
export const translateRoundReplySchema = roundTextSchema.extend({
  questions: z.array(
    roundTextSchema.shape.questions.element.extend({
      correctIndexes: z.array(z.number().int().nonnegative()).optional(),
    }),
  ),
});
// Claude's answers to a Mode's Side questions, in their order.
export const translateSideQuestionsReplySchema = z.object({ answers: z.array(sideQuestionTextSchema) });
export const translateSummaryReplySchema = grillSummaryTextSchema;

export const explainReplySchema = z.object({
  explanation: z.string().min(1),
  quote: quoteSchema,
  newGlossaryTerms: z.array(glossaryTermReplySchema).optional(),
});
