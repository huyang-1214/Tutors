// The PageRenderer seam: renders one web page in the installed Microsoft Edge (else Google Chrome), headless and
// locked down, and gives the finished HTML, for pages a plain fetch finds nothing readable in (ADR 0008). Every
// request the browser makes goes by the WebFetcher's address rules (addressRules.ts) through a checking proxy
// (browserProxy.ts), others refused; each launch gets a fresh temporary profile (no cookies, no sign-ins); images,
// media and fonts are never downloaded; the User-Agent is the browser's own plus ours. It waits for the page to stop loading, scrolls it to the end, opens every
// `<details>` and clicks closed toggles open, never navigating away, all within 30 s, keeping what loaded by then. The
// real adapter drives the browser with playwright-core (below); tests use a table of addresses → rendered HTML
// (fakePageRenderer.ts).
import { chromium, errors, type Browser, type Page, type Request } from "playwright-core";
import type { WebProblem } from "../../shared/schemas";
import { checkedAddresses, type NameResolution } from "./addressRules";
import { startCheckingProxy, type CheckingProxy } from "./browserProxy";
import { nodeNetwork, userAgent } from "./webFetcher";

// A rendered page: `finalUrl` is where the browser's navigation ended (after any redirects), without a fragment;
// `html` is the finished page (`document.documentElement.outerHTML`); `title` is the document's title.
export type RenderedPage = { finalUrl: string; html: string; title: string };

// `unavailable`: neither Edge nor Chrome could be launched. A problem's `retryAfter` is the page's Retry-After header,
// if it answered with one (after a 429).
export type RenderResult = RenderedPage | { problem: WebProblem; retryAfter?: string } | { unavailable: true };

export type RenderOptions = {
  // Aborting it makes `render` reject with the signal's reason.
  signal?: AbortSignal;
};

// One browser, launched on the first render and closed by `close` (the Crawler holds one per crawl). Pages are
// rendered one at a time.
export type RenderSession = {
  render(address: string, options?: RenderOptions): Promise<RenderResult>;
  close(): Promise<void>;
};

export interface PageRenderer {
  session(): RenderSession;
}

// How long the browser waits. `timeoutMs`: the longest a page may take, load, scrolling and toggles together, keeping
// what loaded by then. `idleMs`: no request under way for this long means the page stopped loading, at first and after
// each round of toggles; `textQuietMs`: so does its text not changing for this long after its load event (a Notion page
// never stops asking for more), whichever comes first. `scrollQuietMs`: scrolling stops when the page hasn't grown for this long. `maxToggleClicks`:
// the most closed toggles clicked open on one page.
export type RenderLimits = {
  timeoutMs: number;
  idleMs: number;
  textQuietMs: number;
  scrollQuietMs: number;
  maxToggleClicks: number;
};

export const defaultRenderLimits: RenderLimits = {
  timeoutMs: 30_000,
  idleMs: 500,
  textQuietMs: 1500,
  scrollQuietMs: 1000,
  maxToggleClicks: 200,
};

// Edge first, then Chrome: the installed browser, never one downloaded for the app.
const channels = ["msedge", "chrome"];
// Never downloaded: the text is what's kept, images only as their alt text.
const blockedResourceTypes = new Set(["image", "media", "font"]);

// A launched browser, the proxy its requests go through, and the User-Agent its pages send.
type LaunchedBrowser = { browser: Browser; proxy: CheckingProxy; userAgent: string };

// The real adapter: Edge or Chrome through playwright-core, headless, with no profile of its own (playwright-core
// launches each browser on a fresh temporary one), its requests through the checking proxy (browserProxy.ts).
export function createBrowserPageRenderer(
  names: NameResolution = nodeNetwork,
  limits: RenderLimits = defaultRenderLimits,
): PageRenderer {
  return {
    session() {
      // The browser and its proxy, launched on the first render; null when neither Edge nor Chrome could be.
      let launched: Promise<LaunchedBrowser | null> | undefined;
      const launch = async (): Promise<LaunchedBrowser | null> => {
        const proxy = await startCheckingProxy(names);
        for (const channel of channels) {
          let browser: Browser | undefined;
          try {
            browser = await chromium.launch({
              channel,
              headless: true,
              proxy: { server: proxy.server },
              // No WebRTC around the proxy.
              args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
            });
            return { browser, proxy, userAgent: `${await ownUserAgent(browser)} ${userAgent}` };
          } catch {
            // Not installed (or it wouldn't start): try the next.
            await browser?.close().catch(() => {});
          }
        }
        await proxy.close();
        return null;
      };
      return {
        async render(address, { signal } = {}) {
          signal?.throwIfAborted();
          const refusal = await checkRequest(address, names);
          if (refusal !== null) return { problem: refusal };
          launched ??= launch();
          const browser = await launched;
          signal?.throwIfAborted();
          if (browser === null) return { unavailable: true };
          return renderPage(browser, address, limits, signal);
        },
        async close() {
          const browser = await launched;
          launched = undefined;
          await browser?.browser.close();
          await browser?.proxy.close();
        },
      };
    },
  };
}

// The browser's own User-Agent, as it sends it.
async function ownUserAgent(browser: Browser): Promise<string> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => navigator.userAgent);
  } finally {
    await page.context().close();
  }
}

// Renders one page in a context of its own (no cookies from the pages before), closed when done.
async function renderPage(
  { browser, proxy, userAgent }: LaunchedBrowser,
  address: string,
  limits: RenderLimits,
  signal: AbortSignal | undefined,
): Promise<RenderResult> {
  const deadline = Date.now() + limits.timeoutMs;
  const context = await browser.newContext({ userAgent, serviceWorkers: "block", acceptDownloads: false });
  const onAbort = (): void => void context.close().catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const page = await context.newPage();
    // Pages a click opens in a new window are closed at once.
    context.on("page", (opened) => void (opened !== page && opened.close().catch(() => {})));
    const loading = watchLoading(page);
    // Once the page has loaded, its main frame is never navigated away.
    let loaded = false;
    // The page's own navigation, its redirects included: the last request for it, and where the last answer came from
    // with what status (a challenge page that loads the page once it's passed included).
    let lastNavigation: Request | undefined;
    let finalUrl = withoutFragment(address);
    let status = 200;
    let retryAfter: string | undefined;
    await page.route("**/*", (route) => {
      const request = route.request();
      if (blockedResourceTypes.has(request.resourceType()) || (loaded && isPageNavigation(request))) {
        return route.abort("blockedbyclient").catch(() => {});
      }
      return route.continue().catch(() => {});
    });
    page.on("request", (request) => {
      if (isPageNavigation(request)) lastNavigation = request;
    });
    page.on("response", (response) => {
      if (!isPageNavigation(response.request())) return;
      finalUrl = withoutFragment(response.url());
      status = response.status();
      retryAfter = response.headers()["retry-after"];
    });

    try {
      await page.goto(address, { waitUntil: "commit", timeout: Math.max(1, deadline - Date.now()) });
    } catch (error) {
      if (signal?.aborted === true) throw signal.reason;
      if (error instanceof errors.TimeoutError)
        return { problem: { kind: "timeout", seconds: limits.timeoutMs / 1000 } };
      // The proxy refused the page itself, or one of its redirects; else the site couldn't be reached.
      const refused = lastNavigation && proxy.refusalFor(new URL(lastNavigation.url()).host);
      return { problem: refused ?? { kind: "unreachable" } };
    }
    await loading.settled(limits, deadline);
    loaded = true;
    if (status >= 400)
      return { problem: { kind: "status", status }, ...(retryAfter === undefined ? {} : { retryAfter }) };
    await scrollToEnd(page, limits.scrollQuietMs, deadline);
    for (let clicks = 0; clicks < limits.maxToggleClicks && Date.now() < deadline;) {
      const clicked = await openToggles(page, limits.maxToggleClicks - clicks);
      if (clicked === 0) break;
      clicks += clicked;
      await loading.settled(limits, deadline);
    }
    signal?.throwIfAborted();
    const html = await page.evaluate(() => document.documentElement.outerHTML);
    return { finalUrl, html, title: await page.title() };
  } catch (error) {
    if (signal?.aborted === true) throw signal.reason;
    throw error;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await context.close().catch(() => {});
  }
}

// A request for the page itself (in its main frame), not for something on it.
function isPageNavigation(request: Request): boolean {
  try {
    return request.isNavigationRequest() && request.frame().parentFrame() === null;
  } catch {
    // A service worker's request has no frame.
    return false;
  }
}

function withoutFragment(address: string): string {
  const url = new URL(address);
  url.hash = "";
  return url.href;
}

// Whether the page stopped loading: `settled` waits until no request to the web has been under way for `idleMs` (not
// `blob:` or `data:` ones, which never say they finished), or the body's text hasn't changed for `textQuietMs` since
// the load event, whichever comes first; or the deadline.
function watchLoading(page: Page): { settled(limits: RenderLimits, deadline: number): Promise<void> } {
  const underWay = new Set<Request>();
  let changedAt = Date.now();
  let loadFired = false;
  page.on("request", (request) => {
    if (!/^https?:/.test(request.url())) return;
    underWay.add(request);
    changedAt = Date.now();
  });
  const finished = (request: Request): void => {
    if (underWay.delete(request)) changedAt = Date.now();
  };
  page.on("requestfinished", finished);
  page.on("requestfailed", finished);
  page.once("load", () => (loadFired = true));
  const bodyText = (): Promise<string | null> => page.evaluate(() => document.body?.innerText ?? "").catch(() => null);
  return {
    async settled({ idleMs, textQuietMs }, deadline) {
      let text: string | null = null;
      let textChangedAt = Date.now();
      let checkedTextAt = 0;
      while (Date.now() < deadline && (underWay.size > 0 || Date.now() - changedAt < idleMs)) {
        if (loadFired && Date.now() - checkedTextAt >= 250) {
          checkedTextAt = Date.now();
          const now = await bodyText();
          if (now === null || now !== text) {
            text = now;
            textChangedAt = Date.now();
          } else if (Date.now() - textChangedAt >= textQuietMs) return;
        }
        await page.waitForTimeout(Math.min(100, Math.max(1, deadline - Date.now())));
      }
    },
  };
}

// Scrolls the page, and every box in it that scrolls on its own (a Notion page does), to the bottom until none has
// grown for `quietMs`, or the deadline.
async function scrollToEnd(page: Page, quietMs: number, deadline: number): Promise<void> {
  let height = -1;
  let grewAt = Date.now();
  while (Date.now() < deadline && Date.now() - grewAt < quietMs) {
    const now = await page.evaluate(() => {
      const boxes = [document.scrollingElement, ...document.querySelectorAll("*")].filter(
        (box): box is Element =>
          box !== null &&
          box.scrollHeight > box.clientHeight &&
          (box === document.scrollingElement || /auto|scroll/.test(getComputedStyle(box).overflowY)),
      );
      for (const box of boxes) box.scrollTop = box.scrollHeight;
      return boxes.reduce((sum, box) => sum + box.scrollHeight, 0);
    });
    if (now !== height) {
      height = now;
      grewAt = Date.now();
    }
    await page.waitForTimeout(Math.min(250, Math.max(1, deadline - Date.now())));
  }
}

// Opens every `<details>` and clicks closed toggles open, each once, at most `most`; how many it clicked. A toggle is
// `aria-expanded="false"` on a shown element that is not a link nor in one, and not a form control (a button outside
// any form is a toggle). A navigation one starts is aborted.
function openToggles(page: Page, most: number): Promise<number> {
  return page.evaluate((most) => {
    for (const details of document.querySelectorAll("details:not([open])")) details.setAttribute("open", "");
    const global = window as unknown as { learnAndGrillClicked?: WeakSet<Element> };
    const clicked = (global.learnAndGrillClicked ??= new WeakSet<Element>());
    const toggles = [...document.querySelectorAll<HTMLElement>('[aria-expanded="false"]')]
      .filter(
        (element) =>
          !clicked.has(element) &&
          element.closest("a[href], area[href]") === null &&
          !element.matches("input, select, textarea, option") &&
          !(element instanceof HTMLButtonElement && element.form !== null) &&
          element.getClientRects().length > 0,
      )
      .slice(0, most);
    for (const toggle of toggles) {
      clicked.add(toggle);
      toggle.click();
    }
    return toggles.length;
  }, most);
}

// Whether the browser may make this request, by the address rules (addressRules.ts): null when it may, else why not.
// A web socket (ws:, wss:) is checked as the http or https address of its host.
export async function checkRequest(address: string, names: NameResolution): Promise<WebProblem | null> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { kind: "invalidLink" };
  }
  if (url.protocol === "ws:" || url.protocol === "wss:") url = new URL(`http${url.href.slice(2)}`);
  const checked = await checkedAddresses(url, names);
  return "problem" in checked ? checked.problem : null;
}
