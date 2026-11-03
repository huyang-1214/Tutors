// History API routing: navigate() pushes the URL and fires a synthetic popstate for route readers. The router also
// remembers, in memory for this tab, the last Session visited in each Mode, for the left bar's Mode buttons.
import { useEffect, useState } from "react";
import type { Mode } from "../../shared/schemas";

// Every page but Home and Settings belongs to a Mode. Home's `copyFrom` names the Session its form copies ("Copy as new
// session"); a Learn Session page's `ideaId` is the Key idea to open (`?idea=`).
export type Route =
  | { page: "home"; mode: null; copyFrom?: string }
  | { page: "modePage"; mode: Mode }
  | { page: "session"; mode: Mode; sessionId: string; ideaId?: string }
  | { page: "settings"; mode: null };

export const homePath = "/";
export const settingsPath = "/settings";

export function navigate(path: string): void {
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// The Mode's page, listing the Sessions to study in it. Learn is the default Mode: its Session pages have the bare
// paths, and Grill's add `/grill`.
export function modePagePath(mode: Mode): string {
  return mode === "learn" ? "/learn" : "/grill";
}

// The Session's page in a Mode; in Learn, opening the Key idea `ideaId` when given.
export function sessionPagePath(sessionId: string, mode: Mode, ideaId?: string): string {
  const path = `/sessions/${encodeURIComponent(sessionId)}`;
  if (mode === "grill") return `${path}/grill`;
  return ideaId === undefined ? path : `${path}?idea=${encodeURIComponent(ideaId)}`;
}

// Home with its form copying this Session.
export function copyPagePath(sessionId: string): string {
  return `${homePath}?copyFrom=${encodeURIComponent(sessionId)}`;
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

// Where a left-bar Mode button goes: from another Mode, Home or Settings, back to the last Session visited in this one;
// within the Mode, or with nothing remembered, to its page.
export function modeButtonPath(mode: Mode, route: Route): string {
  const remembered = lastSessions.get(mode);
  if (route.mode !== mode && remembered !== undefined) return sessionPagePath(remembered, mode);
  return modePagePath(mode);
}

// The old Learn Session path (`/sessions/<id>/learn`), from before Learn was the default, still opens Learn, and the
// old copy paths (`/learn?copyFrom=<id>`, from before Home made the Sessions) open Home copying. Any path not known
// opens Home.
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
      // A malformed id falls through to Home.
    }
  }
  const modePage = /^\/(learn|grill)\/?$/.exec(pathname)?.[1];
  const copyFrom = params.get("copyFrom");
  if ((pathname === homePath || modePage !== undefined) && copyFrom !== null && copyFrom !== "") {
    return { page: "home", mode: null, copyFrom };
  }
  if (modePage === undefined) return { page: "home", mode: null };
  return { page: "modePage", mode: modePage === "grill" ? "grill" : "learn" };
}
