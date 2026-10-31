// The fake browser: a PageRenderer for tests, over a table of addresses → rendered HTML (or a problem) in place of
// Edge or Chrome, with the same request check on the address (as fakeSiteFetcher.ts stands in for the network).
import type { WebProblem } from "../../shared/schemas";
import { checkRequest } from "./addressRules";
import type { PageRenderer, RenderResult } from "./pageRenderer";

// A page as the browser finishes it: its HTML, its title (by default the HTML's `<title>`) and where its navigation
// ended (by default its address); or the problem rendering it ends with (and the Retry-After answered with it); or
// `hang`, never finishing until cancelled.
export type FakeRenderedPage =
  { html: string; title?: string; finalUrl?: string } | { problem: WebProblem; retryAfter?: string } | { hang: true };

// Pages by full address (an address not listed renders as HTTP status 404); names resolve to `addresses`, else to a
// public address.
export type FakeBrowser = { pages: Record<string, FakeRenderedPage>; addresses?: Record<string, string[]> };

export type FakePageRenderer = PageRenderer & {
  // The table, changeable during a test.
  pages: Record<string, FakeRenderedPage>;
  // When set, no browser is found: every render is `{ unavailable: true }`.
  unavailable: boolean;
  // The addresses rendered (refused ones not included), in order.
  renders: string[];
  // How many browsers were launched, and how many are still open (launched by a session not yet closed).
  readonly launches: number;
  readonly browsersOpen: number;
};

const publicAddress = "203.0.113.10";

export function createFakePageRenderer(browser: FakeBrowser = { pages: {} }): FakePageRenderer {
  const addresses = browser.addresses ?? {};
  const names = {
    resolve: async (hostname: string) => addresses[hostname] ?? [publicAddress],
    ownAddresses: () => [],
  };
  let launches = 0;
  let browsersOpen = 0;
  const renderer: FakePageRenderer = {
    pages: browser.pages,
    unavailable: false,
    renders: [],
    get launches() {
      return launches;
    },
    get browsersOpen() {
      return browsersOpen;
    },
    session() {
      let launched = false;
      return {
        async render(address, { signal } = {}): Promise<RenderResult> {
          signal?.throwIfAborted();
          const refusal = await checkRequest(address, names);
          if (refusal !== null) return { problem: refusal };
          if (renderer.unavailable) return { unavailable: true };
          if (!launched) {
            launched = true;
            launches++;
            browsersOpen++;
          }
          renderer.renders.push(address);
          const page = renderer.pages[address] ?? { problem: { kind: "status", status: 404 } };
          if ("hang" in page) {
            return new Promise<never>((_, reject) => {
              if (signal?.aborted === true) reject(signal.reason);
              signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
            });
          }
          if ("problem" in page) return page;
          return {
            finalUrl: page.finalUrl ?? address,
            html: page.html,
            title: page.title ?? /<title>([^<]*)<\/title>/i.exec(page.html)?.[1] ?? "",
          };
        },
        async close() {
          if (launched) browsersOpen--;
          launched = false;
        },
      };
    },
  };
  return renderer;
}
