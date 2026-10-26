// History API routing: navigate() pushes the URL and fires a synthetic popstate for route readers. The router also
// remembers, in memory for this tab, the last Session visited in each Mode, for the left bar's Mode buttons.
import { useEffect, useState } from "react";
import type { Mode } from "../../shared/schemas";

// Every page but Welcome and Settings belongs to a Mode. The home's `copyFrom` names the Session its form copies ("Copy
// as new session"); a Learn Session page's `ideaId` is the Key idea to open (`?idea=`).
export type Route =
  | { page: "welcome"; mode: null }
  | { page: "home"; mode: Mode; copyFrom?: string }
  | { page: "session"; mode: Mode; sessionId: string; ideaId?: string }
  | { page: "settings"; mode: null };

export const welcomePath = "/";
export const settingsPath = "/settings";

export function navigate(path: string): void {
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// Learn is the default Mode: its Session pages have the bare paths, and Grill's add `/grill`.
export function homePath(mode: Mode): string {
  return mode === "learn" ? "/learn" : "/grill";
}

// The Session's page in a Mode; in Learn, opening the Key idea `ideaId` when given.
export function sessionPagePath(sessionId: string, mode: Mode, ideaId?: string): string {
  const path = `/sessions/${encodeURIComponent(sessionId)}`;
  if (mode === "grill") return `${path}/grill`;
  return ideaId === undefined ? path : `${path}?idea=${encodeURIComponent(ideaId)}`;
}

// The Mode's home with its form copying this Session.
export function copyPagePath(sessionId: string, mode: Mode): string {
  return `${homePath(mode)}?copyFrom=${encodeURIComponent(sessionId)}`;
}

export function useRoute(): Route {
  const [url, setUrl] = useState(() => ({ pathname: location.pathname, search: location.search }));
  useEffect(() => {
    const update = (): void => setUrl({ pathname: location.pathname, search: location.search });
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return parseRoute(url.pathname, url.search);
}

const lastSessions = new Map<Mode, string>();

// A Session page has loaded in this Mode.
export function rememberSession(mode: Mode, sessionId: string): void {
  lastSessions.set(mode, sessionId);
}

// A Session failed to load or was removed: no Mode button leads back to it.
export function forgetSession(sessionId: string): void {
  for (const [mode, remembered] of lastSessions) {
    if (remembered.toLowerCase() === sessionId.toLowerCase()) lastSessions.delete(mode);
  }
}

// Where a left-bar Mode button goes: from another Mode, Welcome or Settings, back to the last Session visited in this
// one; within the Mode, or with nothing remembered, to its home.
export function modeButtonPath(mode: Mode, route: Route): string {
  const remembered = lastSessions.get(mode);
  if (route.mode !== mode && remembered !== undefined) return sessionPagePath(remembered, mode);
  return homePath(mode);
}

// The old Learn Session path (`/sessions/<id>/learn`), from before Learn was the default, still opens Learn. Any path
// not known opens the Welcome page.
function parseRoute(pathname: string, search: string): Route {
  if (/^\/settings\/?$/.test(pathname)) return { page: "settings", mode: null };
  const params = new URLSearchParams(search);
  const session = /^\/sessions\/([^/]+)(\/grill|\/learn)?\/?$/.exec(pathname);
  if (session?.[1] !== undefined) {
    try {
      const sessionId = decodeURIComponent(session[1]);
      if (session[2] === "/grill") return { page: "session", mode: "grill", sessionId };
      const ideaId = params.get("idea");
      return ideaId === null || ideaId === ""
        ? { page: "session", mode: "learn", sessionId }
        : { page: "session", mode: "learn", sessionId, ideaId };
    } catch {
      // A malformed id falls through to the Welcome page.
    }
  }
  const home = /^\/(learn|grill)\/?$/.exec(pathname)?.[1];
  if (home === undefined) return { page: "welcome", mode: null };
  const mode: Mode = home === "grill" ? "grill" : "learn";
  const copyFrom = params.get("copyFrom");
  return copyFrom === null || copyFrom === "" ? { page: "home", mode } : { page: "home", mode, copyFrom };
}
