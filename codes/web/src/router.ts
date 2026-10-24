// History API routing: navigate() pushes the URL and fires a synthetic popstate for route readers.
import { useEffect, useState } from "react";

export type Route = { page: "home" } | { page: "session"; sessionId: string };

export function navigate(path: string): void {
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useRoute(): Route {
  const [pathname, setPathname] = useState(() => location.pathname);
  useEffect(() => {
    const update = (): void => setPathname(location.pathname);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return parseRoute(pathname);
}

function parseRoute(pathname: string): Route {
  const sessionId = /^\/sessions\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (sessionId !== undefined) {
    try {
      return { page: "session", sessionId: decodeURIComponent(sessionId) };
    } catch {
      // A malformed id falls through to the home page.
    }
  }
  return { page: "home" };
}
