// The HTTP API: thin. Parses requests with zod, calls a module, maps errors to status codes.
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z, ZodError } from "zod";
import {
  documentCheckRequestSchema,
  documentViewSchema,
  newSessionFieldsSchema,
  restoreRequestSchema,
  sessionCommandSchema,
  type CopyPrefill,
  type DocumentChecks,
  type HomeData,
  type RemovedSessions,
  type SessionEvent,
  type SessionsFolders,
} from "../../shared/schemas";
import { suggestCopyName } from "../../shared/sessionName";
import {
  DocumentError,
  DocumentNotFoundError,
  InvalidFolderError,
  RuleError,
  SessionNameError,
  SessionNotFoundError,
  SessionsFolderError,
} from "../errors";
import type { Ingest } from "../ingest/ingest";
import type { SessionService } from "../sessions/service";
import type { SessionStore } from "../sessions/store";

// The routes about the open Sessions folder's Sessions. `sessionsFolders` is the folders list the home shows.
export function createRoutes(
  store: SessionStore,
  service: SessionService,
  ingest: Ingest,
  sessionsFolders: () => SessionsFolders,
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
    const keptFileNames = z.array(z.string()).parse(form.getAll("keptFileNames"));
    if (fields.copiedFrom === undefined && keptFileNames.length > 0) {
      throw new DocumentError("Kept documents need the Session they were copied from.");
    }
    const session = await store.create({
      name: fields.name,
      directions: fields.directions,
      model: fields.model,
      startedWith: fields.startWith,
      documents: await Promise.all(
        files.map(async (file) => ({ fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })),
      ),
      ...(fields.copiedFrom === undefined ? {} : { copy: { from: fields.copiedFrom, keptFileNames } }),
    });
    // The starting Mode writes the Briefing in the background; the page follows it on the events stream.
    // Learn's start arrives with the Learn spec.
    // A Session deleted while its Briefing is written is no failure.
    if (fields.startWith === "grill") {
      service.run(session.id, { type: "start" }).catch((error: unknown) => {
        if (!(error instanceof SessionNotFoundError)) console.error(error);
      });
    }
    return c.json(await service.view(session.id), 201);
  });

  api.get("/api/sessions/:id", async (c) => c.json(await service.view(c.req.param("id"))));

  // The new-Session form's prefill for a Copy of this Session.
  api.get("/api/sessions/:id/copy-prefill", async (c) => {
    const session = await store.readLive(c.req.param("id"));
    return c.json({
      copiedFrom: session.id,
      suggestedName: suggestCopyName(session.title, await store.existingFolderNames()),
      directions: session.directions,
      model: session.model,
      files: session.files.map(({ name, sha256 }) => ({ name, sha256 })),
    } satisfies CopyPrefill);
  });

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
    const headers: Record<string, string> = {
      "content-type": document.contentType,
      "x-content-type-options": "nosniff",
    };
    if ("downloadName" in document) {
      headers["content-disposition"] = `attachment; filename*=UTF-8''${rfc5987(document.downloadName)}`;
    }
    return new Response(document.bytes, { headers });
  });

  api.onError(answerError);

  return api;
}

// Every API error as `{ error }` with its status code.
export function answerError(error: Error, c: Context): Response {
  if (error instanceof SessionNotFoundError || error instanceof DocumentNotFoundError) {
    return c.json({ error: error.message }, 404);
  }
  if (
    error instanceof SessionNameError ||
    error instanceof DocumentError ||
    error instanceof SessionsFolderError ||
    error instanceof InvalidFolderError
  ) {
    return c.json({ error: error.message }, 400);
  }
  if (error instanceof RuleError) return c.json({ error: error.message }, 409);
  if (error instanceof ZodError) return c.json({ error: "Invalid request." }, 400);
  console.error(error);
  return c.json({ error: "Something went wrong on the server." }, 500);
}

// A file name as an RFC 5987 header value: percent-encoded UTF-8, quotes, brackets and stars included.
function rfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}
