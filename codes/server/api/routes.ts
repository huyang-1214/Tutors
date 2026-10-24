// The HTTP API: thin. Parses requests with zod, calls a module, maps errors to status codes.
import { Hono } from "hono";
import { ZodError } from "zod";
import { documentViewSchema, newSessionFieldsSchema, type HomeData, type SessionView } from "../../shared/schemas";
import { DocumentError, DocumentNotFoundError, SessionNameError, SessionNotFoundError } from "../errors";
import type { SessionStore } from "../sessions/store";

export function createRoutes(store: SessionStore): Hono {
  const api = new Hono();

  api.get("/api/sessions", async (c) => {
    const takenNames = await store.existingFolderNames();
    return c.json({ takenNames, sessionsRoot: store.sessionsFolder } satisfies HomeData);
  });

  api.post("/api/sessions", async (c) => {
    const form = await c.req.raw.formData();
    const fields = newSessionFieldsSchema.parse(Object.fromEntries(form));
    const files = form.getAll("files").filter((value) => value instanceof File);
    const session = await store.create({
      name: fields.name,
      directions: fields.directions,
      model: fields.model,
      startedWith: fields.startWith,
      documents: await Promise.all(
        files.map(async (file) => ({ fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })),
      ),
    });
    return c.json({ session } satisfies SessionView, 201);
  });

  api.get("/api/sessions/:id", async (c) => {
    const session = await store.read(c.req.param("id"));
    return c.json({ session } satisfies SessionView);
  });

  api.get("/api/sessions/:id/documents/:fileName", async (c) => {
    const view = documentViewSchema.parse(c.req.query("as") ?? "original");
    const document = await store.readDocument(c.req.param("id"), c.req.param("fileName"), view);
    return new Response(document.bytes, {
      headers: { "content-type": document.contentType, "x-content-type-options": "nosniff" },
    });
  });

  api.onError((error, c) => {
    if (error instanceof SessionNotFoundError || error instanceof DocumentNotFoundError) {
      return c.json({ error: error.message }, 404);
    }
    if (error instanceof SessionNameError || error instanceof DocumentError) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof ZodError) return c.json({ error: "Invalid request." }, 400);
    console.error(error);
    return c.json({ error: "Something went wrong on the server." }, 500);
  });

  return api;
}
