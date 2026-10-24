// History API routing: navigate() pushes the URL and fires a synthetic popstate for route readers.
export function navigate(path: string): void {
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
