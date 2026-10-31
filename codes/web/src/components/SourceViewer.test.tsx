// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, SourceLocation } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { SourceLink } from "./SourceViewer";

afterEach(cleanup);

const session: Session = {
  id: "Rain",
  title: "Rain",
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-25T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "",
  files: [
    {
      name: "rain deck.pptx",
      type: "pptx",
      path: "docs/rain deck.pptx",
      sha256: "a".repeat(64),
      extractedPath: "docs/extracted/rain deck.pptx.md",
      pdfExportPath: "docs/extracted/rain deck.pptx.pdf",
    },
    {
      name: "water-cycle.docx",
      type: "docx",
      path: "docs/water-cycle.docx",
      sha256: "b".repeat(64),
      extractedPath: "docs/extracted/water-cycle.docx.md",
      pdfExportPath: "docs/extracted/water-cycle.docx.pdf",
    },
    {
      name: "The water cycle.html",
      type: "html",
      path: "docs/The water cycle.html",
      sha256: "c".repeat(64),
      extractedPath: "docs/extracted/The water cycle.html.md",
      address: "https://example.com/guide/water.html",
    },
  ],
  webLinks: [{ address: "https://example.com/guide/", reach: "under" }],
  ideas: [],
  glossary: [],
  notes: [],
};

describe("the source viewer on a web Document", () => {
  beforeEach(() =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    ),
  );
  afterEach(() => vi.unstubAllGlobals());

  it("offers the original page in a new tab, without a referrer", async () => {
    render(<SourceLink session={session} location={{ file: "The water cycle.html", heading: "Rain" }} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "📄 The water cycle, § Rain" }));

    const link = screen.getByRole("link", { name: "🌐 open the original page" });
    expect(link.getAttribute("href")).toBe("https://example.com/guide/water.html");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
  });

  it("offers no original page for a dropped file", async () => {
    render(<SourceLink session={session} location={{ file: "rain deck.pptx", slide: 1 }} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "📄 rain deck, slide 1" }));

    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("the source viewer on a Word or PowerPoint Document", () => {
  it.each<[SourceLocation, string, string]>([
    [
      { file: "rain deck.pptx", slide: 3 },
      "📄 rain deck, slide 3",
      "/api/sessions/Rain/documents/rain%20deck.pptx?as=pdf#page=3",
    ],
    [
      { file: "water-cycle.docx", page: 2 },
      "📄 water-cycle, p.2",
      "/api/sessions/Rain/documents/water-cycle.docx?as=pdf#page=2",
    ],
  ])("opens the PDF export at the slide or page (%#)", async (location, link, src) => {
    render(<SourceLink session={session} location={location} />);

    await userEvent.setup().click(screen.getByRole("button", { name: link }));

    expect(screen.getByRole("dialog").querySelector("iframe")?.getAttribute("src")).toBe(src);
  });
});

describe("the source viewer in Chinese", () => {
  it("names the location and its dialog in Chinese", async () => {
    renderInChinese(
      <>
        <SourceLink session={session} location={{ file: "rain deck.pptx", slide: 3 }} />
        <SourceLink session={session} location={{ file: "gone.pdf", page: 1 }} />
      </>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "📄 rain deck，第 3 张幻灯片" }));
    expect(screen.getByRole("dialog", { name: "出处：rain deck，第 3 张幻灯片" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "关闭" }));

    await user.click(screen.getByRole("button", { name: "📄 gone，第 1 页" }));
    expect(screen.getByText("这份文档不在本会话中。")).toBeTruthy();
  });

  it("offers the original page in Chinese", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderInChinese(<SourceLink session={session} location={{ file: "The water cycle.html" }} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "📄 The water cycle" }));

    expect(screen.getByRole("link", { name: "🌐 打开原网页" }).getAttribute("href")).toBe(
      "https://example.com/guide/water.html",
    );
    vi.unstubAllGlobals();
  });
});
