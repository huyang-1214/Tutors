// Every zod schema shared by server and web. Types are inferred from these, never written by hand.
import { z } from "zod";

export const modelSchema = z.enum(["claude-opus-5-5", "claude-sonnet-5-5"]);
export type Model = z.infer<typeof modelSchema>;

export const modeSchema = z.enum(["grill", "learn"]);
export type Mode = z.infer<typeof modeSchema>;
