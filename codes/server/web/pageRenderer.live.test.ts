import { afterAll, describe, expect, it } from "vitest";
import { readHtmlPage } from "../ingest/converters";
import { extractLinks } from "./links";
import { createBrowserPageRenderer, type RenderedPage } from "./pageRenderer";

// Renders in the installed Edge or Chrome, from the real internet: a public Notion page, whose plain fetch is a 20 KB
// shell with no text and no links.
const notionPage =
  "https://hilarious-bath-01d.notion.site/Databricks-Certified-Data-Engineer-Associate-31741e81b4cb80a4800ac260d09bad64";

const session = createBrowserPageRenderer().session();
afterAll(() => session.close());

describe("browser PageRenderer (live)", () => {
  it("renders a Notion page into text and links on its site", async () => {
    const result = await session.render(notionPage);
    expect(result).toMatchObject({ finalUrl: expect.stringMatching(/^https:\/\/hilarious-bath-01d\.notion\.site\//) });
    const { html, finalUrl, title } = result as RenderedPage;
    const bytes = new TextEncoder().encode(html);
    const page = readHtmlPage(bytes);
    const sameSite = extractLinks(bytes, finalUrl).filter((link) => new URL(link).origin === new URL(finalUrl).origin);
    console.log(`"${title}": ${page.words} words, ${sameSite.length} links on the site`);
    expect(page.words).toBeGreaterThan(30);
    expect(sameSite.length).toBeGreaterThan(0);
  });

  it("refuses this computer", async () => {
    expect(await session.render("http://localhost:4317/")).toEqual({ problem: { kind: "thisComputer" } });
  });
});
