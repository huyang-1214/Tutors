// History API routing: navigate() pushes the URL and fires a synthetic popstate for route readers. The router also
// remembers, in memory for this tab, the last Session visited in each Mode, for the left bar's Mode buttons.
import { useEffect, useState } from "react";
import type { Mode } from "../../shared/schemas";

// The home's `copyFrom` names the Session its form copies ("Copy as new session").
export type Route = { page: "home"; copyFrom?: string } | { page: "session"; sessionId: string };

export function navigate(path: string): void {
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function sessionPagePath(sessionId: string): string {
  return `/sessions/${encodeURIComponent(sessionId)}`;
}

// The Grill home with its form copying this Session.
export function copyPagePath(sessionId: string): string {
  return `/?copyFrom=${encodeURIComponent(sessionId)}`;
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

// Where a left-bar Mode button goes: from another Mode, back to the last Session visited in this one; within the
// Mode, or with nothing remembered, to its home. Only Grill exists until the Learn spec, so for now that is always
// the Grill home.
export function modeButtonPath(mode: Mode, route: Route): string {
  const remembered = lastSessions.get(mode);
  if (routeMode(route) !== mode && remembered !== undefined) return sessionPagePath(remembered);
  return mode === "grill" ? "/" : "/learn";
}

// Every page is Grill's until the Learn routes arrive.
function routeMode(_route: Route): Mode {
  return "grill";
}

function parseRoute(pathname: string, search: string): Route {
  const sessionId = /^\/sessions\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (sessionId !== undefined) {
    try {
      return { page: "session", sessionId: decodeURIComponent(sessionId) };
    } catch {
      // A malformed id falls through to the home page.
    }
  }
  const copyFrom = new URLSearchParams(search).get("copyFrom");
  return copyFrom === null || copyFrom === "" ? { page: "home" } : { page: "home", copyFrom };
}
