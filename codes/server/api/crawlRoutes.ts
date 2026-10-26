// The crawl API: the new-Session form starts a Web link's crawl, follows it on its events stream, cancels it and reads
// what it found. A crawl belongs to no Session, so like the Settings routes these live outside the open folder's app.
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { crawlRequestSchema, type CrawlView } from "../../shared/schemas";
import { CrawlNotFoundError } from "../errors";
import type { Crawls } from "../web/crawls";
import { answerError } from "./routes";

export function createCrawlRoutes(crawls: Crawls): Hono {
  const api = new Hono();

  api.post("/api/crawls", async (c) => {
    const request = crawlRequestSchema.parse(await c.req.json().catch(() => null));
    return c.json(crawls.start(request) satisfies CrawlView, 201);
  });

  api.get("/api/crawls/:id", (c) => c.json(crawls.view(c.req.param("id")) satisfies CrawlView));

  // The crawl's view now, then at each change; the stream ends with the view of how the crawl ended.
  api.get("/api/crawls/:id/events", (c) => {
    const crawlId = c.req.param("id");
    // Answered before the stream starts, so an unknown crawl is a plain 404.
    if (!crawls.has(crawlId)) throw new CrawlNotFoundError();
    return streamSSE(c, async (stream) => {
      let unsubscribe = (): void => {};
      await new Promise<void>((resolve) => {
        stream.onAbort(resolve);
        unsubscribe = crawls.subscribe(crawlId, (view) => {
          const written = stream.writeSSE({ data: JSON.stringify(view satisfies CrawlView) });
          if (view.state !== "running") void written.then(resolve);
        });
      });
      unsubscribe();
    });
  });

  // Ends the crawl, keeping what it found; answers with how it ended.
  api.post("/api/crawls/:id/cancel", async (c) => c.json((await crawls.cancel(c.req.param("id"))) satisfies CrawlView));

  api.onError(answerError);

  return api;
}
