// Every zod schema shared by server and web. Types are inferred from these, never written by hand.
import { z } from "zod";

export const modelSchema = z.enum(["claude-opus-5-5", "claude-sonnet-5-5"]);
export type Model = z.infer<typeof modelSchema>;

export const modeSchema = z.enum(["grill", "learn"]);
export type Mode = z.infer<typeof modeSchema>;

// `file` is the Document's bare name.
export const sourceLocationSchema = z.object({
  file: z.string().min(1),
  page: z.number().int().positive().optional(),
  slide: z.number().int().positive().optional(),
  sheet: z.string().min(1).optional(),
  heading: z.string().min(1).optional(),
});
export type SourceLocation = z.infer<typeof sourceLocationSchema>;

export const errorBodySchema = z.object({ error: z.string() });
export type ErrorBody = z.infer<typeof errorBodySchema>;
