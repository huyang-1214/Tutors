// The JSON each step asks Claude for. Each is also sent to Claude as the reply's JSON schema.
import { z } from "zod";
import { glossaryTermSchema, sourceLocationSchema } from "../../shared/schemas";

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
