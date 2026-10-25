// The JSON each step asks Claude for. Each is also sent to Claude as the reply's JSON schema.
import { z } from "zod";
import { glossaryTermSchema, grillSummarySchema, sourceLocationSchema } from "../../shared/schemas";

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
  glossary: z.array(glossaryTermSchema),
});
export type BriefReply = z.infer<typeof briefReplySchema>;

export const findSourcesReplySchema = z.object({
  ideas: z.array(z.object({ ideaId: z.string(), sources: z.array(sourceLocationSchema) })),
});
export type FindSourcesReply = z.infer<typeof findSourcesReplySchema>;

export const buildRoundReplySchema = z.object({
  questions: z
    .array(z.object({ number: z.number().int(), text: z.string().min(1) }))
    .min(1)
    .max(5),
  newGlossaryTerms: z.array(glossaryTermSchema).optional(),
});
export type BuildRoundReply = z.infer<typeof buildRoundReplySchema>;

// The exact passage that settles an Answer, with its location.
const quoteSchema = z.object({ text: z.string().min(1), location: sourceLocationSchema });

export const gradeReplySchema = z.object({
  verdicts: z.array(z.object({ ideaId: z.string(), verdict: z.enum(["correct", "partial", "wrong"]) })).min(1),
  feedback: z.string().min(1),
  quote: quoteSchema.optional(),
  newGlossaryTerms: z.array(glossaryTermSchema).optional(),
});
export type GradeReply = z.infer<typeof gradeReplySchema>;

export const hintReplySchema = z.object({
  hint: z.string().min(1),
  newGlossaryTerms: z.array(glossaryTermSchema).optional(),
});

// The Summary as Grill stores it.
export const summarizeReplySchema = grillSummarySchema;
export type SummarizeReply = z.infer<typeof summarizeReplySchema>;

// A Hint for an open Question in place of an answer that would give it away, marked by isHint.
export const sideQuestionReplySchema = z.object({
  answer: z.string().min(1),
  location: sourceLocationSchema.optional(),
  isHint: z.boolean(),
  newGlossaryTerms: z.array(glossaryTermSchema).optional(),
});

// wait-what's restatement, in the Session glossary's words.
export const simplifyReplySchema = z.object({ simpler: z.string().min(1) });

export const explainReplySchema = z.object({
  explanation: z.string().min(1),
  quote: quoteSchema,
  newGlossaryTerms: z.array(glossaryTermSchema).optional(),
});
