// Every zod schema shared by server and web. Types are inferred from these, never written by hand.
import { z } from "zod";

export const modelSchema = z.enum(["claude-opus-5-5", "claude-sonnet-5-5"]);
export type Model = z.infer<typeof modelSchema>;

export const modeSchema = z.enum(["grill", "learn"]);
export type Mode = z.infer<typeof modeSchema>;

// The Document types accepted so far; the converted types arrive with the conversion cache.
export const documentTypeSchema = z.enum(["pdf", "txt", "md"]);
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const sessionDocumentSchema = z.object({
  name: z.string().min(1),
  type: documentTypeSchema,
  // Relative to the Session folder, with forward slashes.
  path: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  extractedPath: z.string().min(1).optional(),
  pdfExportPath: z.string().min(1).optional(),
});
export type SessionDocument = z.infer<typeof sessionDocumentSchema>;

export const sessionSchema = z.object({
  // The folder name: never changes, because Claude keys its conversations by the folder's path.
  id: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  model: modelSchema,
  directions: z.string(),
  copiedFrom: z.string().optional(),
  startedWith: modeSchema.optional(),
  removedAt: z.iso.datetime().optional(),
  files: z.array(sessionDocumentSchema).min(1),
  // Notes for Claude belong to Learn; kept here with an empty default so Learn adds no migration.
  notes: z
    .array(
      z.object({
        id: z.string().regex(/^n\d+$/),
        text: z.string().max(2000),
        ideaId: z.string().optional(),
        createdAt: z.iso.datetime(),
      }),
    )
    .default([]),
});
export type Session = z.infer<typeof sessionSchema>;

// How a Document is opened in the source viewer: the copy as dropped, its text, or its PDF.
export const documentViewSchema = z.enum(["original", "text", "pdf"]);
export type DocumentView = z.infer<typeof documentViewSchema>;

// The body of every non-2xx API response.
export const apiErrorSchema = z.object({ error: z.string() });

// What a Session page renders. Grill progress, busy state and errors join with the Briefing.
export const sessionViewSchema = z.object({ session: sessionSchema });
export type SessionView = z.infer<typeof sessionViewSchema>;

// What the Grill home loads. The Session lists join with the home lists.
export const homeDataSchema = z.object({
  // Every folder name in the open Sessions folder, removed Sessions included: no new Session may take one.
  takenNames: z.array(z.string()),
  sessionsRoot: z.string(),
});
export type HomeData = z.infer<typeof homeDataSchema>;

// The fields of the new-Session form, sent as multipart alongside the dropped files.
export const newSessionFieldsSchema = z.object({
  name: z.string(),
  directions: z.string(),
  model: modelSchema,
  startWith: modeSchema,
});
