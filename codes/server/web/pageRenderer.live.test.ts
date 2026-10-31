import { afterAll, describe, expect, it } from "vitest";
import { readHtmlPage } from "../ingest/converters";
import { extractLinks } from "./links";
import { createBrowserPageRenderer, type RenderedPage } from "./pageRenderer";

// Renders in the installed Edge or Chrome, from the real internet: a public Notion page, whose plain fetch is a 20 KB
// shell with no text and no links. Its blocks are a virtualized list (only those in view are in the page) holding about
// 600 words, "Prerequisites" near the top and one toggle. Notion rate-limits (HTTP 429) after a few renders in a row:
// run sparingly.
const notionPage =
  "https://hilarious-bath-01d.notion.site/Databricks-Certified-Data-Engineer-Associate-31741e81b4cb80a4800ac260d09bad64";

const session = createBrowserPageRenderer().session();
afterAll(() => session.close());

describe("browser PageRenderer (live)", () => {
  it("renders a whole Notion page into text and links on its site, well within the 30 s it may take", async () => {
    const started = Date.now();
    const result = await session.render(notionPage);
    const seconds = (Date.now() - started) / 1000;
    expect(result).toMatchObject({ finalUrl: expect.stringMatching(/^https:\/\/hilarious-bath-01d\.notion\.site\//) });
    const { html, finalUrl, title } = result as RenderedPage;
    const bytes = new TextEncoder().encode(html);
    const page = readHtmlPage(bytes);
    const sameSite = extractLinks(bytes, finalUrl).filter((link) => new URL(link).origin === new URL(finalUrl).origin);
    const prerequisites = page.text.includes("Prerequisites");
    console.log(
      `"${title}": ${page.words} words, "Prerequisites" ${prerequisites ? "present" : "missing"}, ` +
        `${sameSite.length} links on the site, in ${seconds} s`,
    );
    // The blocks above the end of the page, and the toggle's content, are kept too.
    expect(prerequisites).toBe(true);
    expect(page.words).toBeGreaterThan(500);
    expect(sameSite.length).toBeGreaterThan(0);
    // A Notion page never stops loading: it is settled once its text stops changing (the browser's launch included).
    expect(seconds).toBeLessThan(20);
  });

  it("refuses this computer", async () => {
    expect(await session.render("http://localhost:4317/")).toEqual({ problem: { kind: "thisComputer" } });
  });
});
