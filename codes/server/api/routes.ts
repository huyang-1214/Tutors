// The HTTP API: thin. Parses requests with zod, calls a module, maps errors to status codes.
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z, ZodError } from "zod";
import { startCommandOf } from "../../shared/modes";
import {
  documentCheckRequestSchema,
  documentViewSchema,
  fetchedItemSchema,
  newSessionFieldsSchema,
  restoreRequestSchema,
  sessionCommandSchema,
  type CopyPrefill,
  type DocumentChecks,
  type HomeData,
  type RemovedSessions,
  type SessionEvent,
  type SessionsFolders,
  type TextSize,
  webLinkSchema,
} from "../../shared/schemas";
import {
  CrawlNotFoundError,
  DocumentError,
  DocumentNotFoundError,
  InvalidFolderError,
  PageSetError,
  RuleError,
  SessionNameError,
  SessionNotFoundError,
  SessionsFolderError,
  SettingsChangeError,
  WebLinkError,
} from "../errors";
import type { Ingest } from "../ingest/ingest";
import { lessonCssForTextSize, lessonCssPath } from "../learn/lessonDocuments";
import type { SessionService } from "../sessions/service";
import type { DocumentContent, SessionStore } from "../sessions/store";

// The routes about the open Sessions folder's Sessions. `sessionsFolders` is the folders list the home shows;
// `textSize` the Text size Setting, read as each saved Learn page's stylesheet is served.
export function createRoutes(
  store: SessionStore,
  service: SessionService,
  ingest: Ingest,
  sessionsFolders: () => SessionsFolders,
  textSize: () => TextSize,
): Hono {
  const api = new Hono();

  // Outside /api/sessions/, so no Session name collides with it.
  api.post("/api/documents/check", async (c) => {
    const { files } = documentCheckRequestSchema.parse(await c.req.json().catch(() => null));
    return c.json({ files: await ingest.check(files) } satisfies DocumentChecks);
  });

  api.get("/api/sessions", async (c) => {
    const { sessions, damagedFolders } = await store.list();
    const takenNames = await store.existingFolderNames();
    return c.json({
      sessions,
      damagedFolders,
      takenNames,
      sessionsRoot: store.sessionsFolder,
      sessionsFolders: sessionsFolders(),
    } satisfies HomeData);
  });

  api.post("/api/sessions", async (c) => {
    const form = await c.req.raw.formData();
    const fields = newSessionFieldsSchema.parse(Object.fromEntries(form));
    const files = form.getAll("files").filter((value) => value instanceof File);
    const session = await store.create({
      name: fields.name,
      directions: fields.directions,
      startedWith: fields.startWith,
      documents: await Promise.all(
        files.map(async (file) => ({ fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })),
      ),
      copiedFrom: fields.copiedFrom,
      keptFileNames: z.array(z.string()).parse(form.getAll("keptFileNames")),
      fetchedItems: z.array(fetchedItemSchema).parse(form.getAll("fetchedItems").map(jsonOrNull)),
      webLinks: z.array(webLinkSchema).parse(form.getAll("webLinks").map(jsonOrNull)),
    });
    // The starting Mode writes the Briefing in the background; the page follows it on the events stream.
    // A Session deleted while its Briefing is written is no failure.
    service.run(session.id, startCommandOf(fields.startWith)).catch((error: unknown) => {
      if (!(error instanceof SessionNotFoundError)) console.error(error);
    });
    return c.json(await service.view(session.id), 201);
  });

  api.get("/api/sessions/:id", async (c) => c.json(await service.view(c.req.param("id"))));

  // The new-Session form's prefill for a Copy of this Session.
  api.get("/api/sessions/:id/copy-prefill", async (c) =>
    c.json((await store.copyPrefill(c.req.param("id"))) satisfies CopyPrefill),
  );

  api.post("/api/sessions/:id/commands", async (c) => {
    // A body that isn't JSON is as invalid as an unknown command.
    const command = sessionCommandSchema.parse(await c.req.json().catch(() => null));
    return c.json(await service.run(c.req.param("id"), command));
  });

  api.get("/api/sessions/:id/events", async (c) => {
    const sessionId = c.req.param("id");
    await service.view(sessionId);
    return streamSSE(c, async (stream) => {
      let unsubscribe = (): void => {};
      // Open until the client goes away, or until the Session is removed, which is the stream's last event.
      await new Promise<void>((resolve) => {
        stream.onAbort(resolve);
        unsubscribe = service.subscribe(sessionId, (event) => {
          const written = stream.writeSSE({ data: JSON.stringify(event satisfies SessionEvent) });
          if (event.type === "removed") void written.then(resolve);
        });
      });
      unsubscribe();
    });
  });

  api.delete("/api/sessions/:id", async (c) => {
    const deleteFolder = z.enum(["true", "false"]).parse(c.req.query("deleteFolder") ?? "false") === "true";
    await service.remove(c.req.param("id"), { deleteFolder });
    return c.body(null, 204);
  });

  // Outside /api/sessions/, so no Session name collides with them.
  api.get("/api/removed-sessions", async (c) =>
    c.json({ sessions: await store.listRemoved() } satisfies RemovedSessions),
  );

  api.post("/api/restore", async (c) => {
    const request = restoreRequestSchema.parse(await c.req.json().catch(() => null));
    return c.json(await service.view(await store.restore(request)));
  });

  api.get("/api/sessions/:id/documents/:fileName", async (c) => {
    const view = documentViewSchema.parse(c.req.query("as") ?? "original");
    const document = await store.readDocument(c.req.param("id"), c.req.param("fileName"), view);
    return new Response(document.bytes, { headers: documentHeaders(document) });
  });

  // A saved Learn page or its stylesheet, which gets the Text size's rules. The page is Claude's text, so it may run
  // nothing and load nothing but its own stylesheet. Each folder stays a path segment, so the page's relative links
  // resolve.
  api.get("/api/sessions/:id/learn/:path{.+}", async (c) => {
    const path = c.req.param("path");
    const file = await store.readLearnFile(c.req.param("id"), path);
    const sized = path === lessonCssPath ? lessonCssForTextSize(textSize()) : "";
    return new Response(sized === "" ? file.bytes : Buffer.concat([file.bytes, Buffer.from(sized)]), {
      headers: {
        "content-type": file.contentType,
        "content-security-policy":
          "default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
        "x-content-type-options": "nosniff",
      },
    });
  });

  // A Document copy, its text or its PDF export, as a saved Learn page's citations link to it.
  api.get("/api/sessions/:id/docs/:path{.+}", async (c) => {
    const document = await store.readDocsFile(c.req.param("id"), c.req.param("path"));
    return new Response(document.bytes, { headers: documentHeaders(document) });
  });

  api.onError(answerError);

  return api;
}

// Every API error as `{ error }` with its status code.
export function answerError(error: Error, c: Context): Response {
  if (
    error instanceof SessionNotFoundError ||
    error instanceof DocumentNotFoundError ||
    error instanceof CrawlNotFoundError
  ) {
    return c.json({ error: error.message }, 404);
  }
  if (
    error instanceof SessionNameError ||
    error instanceof DocumentError ||
    error instanceof WebLinkError ||
    error instanceof SessionsFolderError ||
    error instanceof PageSetError ||
    error instanceof InvalidFolderError ||
    error instanceof SettingsChangeError
  ) {
    return c.json({ error: error.message }, 400);
  }
  if (error instanceof RuleError) return c.json({ error: error.message }, 409);
  if (error instanceof ZodError) return c.json({ error: "Invalid request." }, 400);
  console.error(error);
  return c.json({ error: "Something went wrong on the server." }, 500);
}

// A form part's JSON, or null (as invalid as any wrong value) when it is a file or isn't JSON.
function jsonOrNull(part: FormDataEntryValue): unknown {
  if (typeof part !== "string") return null;
  try {
    return JSON.parse(part);
  } catch {
    return null;
  }
}

// A Document is only ever viewed as a PDF or plain text, never sniffed into anything else; any other file downloads.
function documentHeaders(document: DocumentContent): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": document.contentType,
    "x-content-type-options": "nosniff",
  };
  if ("downloadName" in document) {
    headers["content-disposition"] = `attachment; filename*=UTF-8''${rfc5987(document.downloadName)}`;
  }
  return headers;
}

// A file name as an RFC 5987 header value: percent-encoded UTF-8, quotes, brackets and stars included.
function rfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}
