// The API client: every response is checked against the shared schemas; a non-2xx response throws ApiError.
import type { z } from "zod";
import {
  apiErrorSchema,
  homeDataSchema,
  sessionViewSchema,
  type HomeData,
  type SessionView,
} from "../../shared/schemas";

export class ApiError extends Error {}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(body.success ? body.data.error : `Request failed (${response.status}).`);
  }
  return schema.parse(await response.json());
}

const sessionPath = (sessionId: string): string => `/api/sessions/${encodeURIComponent(sessionId)}`;

export function fetchHomeData(): Promise<HomeData> {
  return request("/api/sessions", homeDataSchema);
}

// Multipart: the dropped files under "files", plus the form's fields.
export function createSession(form: FormData): Promise<SessionView> {
  return request("/api/sessions", sessionViewSchema, { method: "POST", body: form });
}

export function fetchSessionView(sessionId: string): Promise<SessionView> {
  return request(sessionPath(sessionId), sessionViewSchema);
}
