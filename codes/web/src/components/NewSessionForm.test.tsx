// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopyPrefill, CrawlEnd, CrawlView, FoundItem } from "../../../shared/schemas";
import { FakeEventSource } from "../fakeEventSource";
import { renderInChinese } from "../renderInChinese";
import { NewSessionForm } from "./NewSessionForm";

afterEach(cleanup);

const home = {
  sessions: [],
  damagedFolders: [],
  takenNames: ["Water cycle"],
  sessionsRoot: "C:\\Study\\sessions",
  sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
};
const today = new Date(2026, 9, 24);

function renderForm() {
  // A real drop ignores the input's accept list, so the form must cope with any file.
  const user = userEvent.setup({ applyAccept: false });
  render(<NewSessionForm mode="grill" home={home} today={today} />);
  const nameInput = screen.getByLabelText("Session name · also the folder name") as HTMLInputElement;
  const start = screen.getByRole("button", { name: "Start →" }) as HTMLButtonElement;
  const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
  return { user, nameInput, start, drop };
}

describe("new-Session form", () => {
  it("suggests a name from today's date and the first file, and shows the folder it will create", async () => {
    const { nameInput, start, drop } = renderForm();
    expect(start.disabled).toBe(true);

    await drop(new File(["abc"], "Media granularity.pdf"), new File(["xyz"], "notes.txt"));

    expect(nameInput.value).toBe("2026-10-24 Media granularity");
    expect(await screen.findByText("📁 C:\\Study\\sessions\\2026-10-24 Media granularity\\")).toBeTruthy();
    expect(start.disabled).toBe(false);
  });

  it.each([
    ["water CYCLE", "A Session called “Water cycle” already exists in this folder."],
    ["Notes.", "The name can't end with a space or a dot."],
    [" Notes", "The name can't start with a space."],
    ["Notes: week 1", "Use only letters, digits, spaces and - _ . · ( )"],
    ["NUL", "“NUL” is reserved by Windows. Choose another name."],
    ["x".repeat(61), "Keep the name to 60 characters or fewer."],
  ])("shows the problem with %j as it's typed and disables Start", async (name, problem) => {
    const { user, nameInput, start, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.clear(nameInput);
    await user.type(nameInput, name);

    expect(screen.getByText(problem)).toBeTruthy();
    expect(screen.queryByText(/^📁 /)).toBeNull();
    expect(start.disabled).toBe(true);
  });

  it("asks for a name once the suggestion is cleared", async () => {
    const { user, nameInput, start, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.clear(nameInput);

    expect(screen.getByText("Give the Session a name.")).toBeTruthy();
    expect(start.disabled).toBe(true);
  });

  it("leaves out a file with the same content as another, lists unsupported files, and removes files", async () => {
    const { user, start, drop } = renderForm();

    await drop(new File(["abc"], "notes.txt"), new File(["abc"], "copy.md"));
    await drop(new File(["x"], "slides.key", { type: "" }));
    await user.click(screen.getByRole("button", { name: "remove" }));

    expect(screen.getByText("copy.md has the same content as notes.txt, so it was left out.")).toBeTruthy();
    expect(
      screen.getByText("slides.key: only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported"),
    ).toBeTruthy();
    expect(screen.queryByText("📄 copy.md")).toBeNull();
    expect(screen.queryByText("📄 notes.txt")).toBeNull();
    expect(start.disabled).toBe(true);
  });

  it("stops suggesting once the learner has typed a name", async () => {
    const { user, nameInput, drop } = renderForm();

    await user.type(nameInput, "Mine");
    await drop(new File(["abc"], "notes.txt"));

    expect(await screen.findByText("📁 C:\\Study\\sessions\\Mine\\")).toBeTruthy();
    expect(nameInput.value).toBe("Mine");
  });
});

describe("converted documents on the new-Session form", () => {
  const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  const xyz = "3608bca1e44ea6c4d268eb6db02260269892c0b42b86bbf1e77a6fa16c3c9282";
  // The check endpoint's answer for each file asked about, by name; every other request waits forever.
  const checks: { name: string; conversion: string; problem?: string }[] = [];
  const asked: unknown[] = [];
  let answerCheck: (response: Response) => void = () => {};

  beforeEach(() => {
    checks.length = 0;
    asked.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string, init?: RequestInit) => {
        if (path !== "/api/documents/check") return new Promise(() => {});
        asked.push(JSON.parse(String(init?.body)));
        return new Promise<Response>((resolve) => (answerCheck = resolve));
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const answer = (files: typeof checks): void => answerCheck(Response.json({ files }));

  it("shows checking… until the server answers, then whether each converted file is already converted", async () => {
    const { start, drop } = renderForm();

    await drop(new File(["abc"], "lecture.docx"), new File(["xyz"], "rain.xlsx"), new File(["def"], "notes.txt"));
    await waitFor(() => expect(asked).toHaveLength(1));

    expect(asked).toEqual([
      {
        files: [
          { name: "lecture.docx", sha256: abc },
          { name: "rain.xlsx", sha256: xyz },
        ],
      },
    ]);
    expect(screen.getAllByText("checking…")).toHaveLength(2);
    expect(start.disabled).toBe(true);

    answer([
      { name: "lecture.docx", conversion: "cached" },
      { name: "rain.xlsx", conversion: "needed" },
    ]);

    expect(await screen.findByText("✓ already converted")).toBeTruthy();
    expect(screen.getByText("will be converted")).toBeTruthy();
    expect(screen.queryByText("checking…")).toBeNull();
    expect(start.disabled).toBe(false);
  });

  it("treats a failed check as will be converted", async () => {
    const { start, drop } = renderForm();

    await drop(new File(["abc"], "lecture.docx"));
    await waitFor(() => expect(asked).toHaveLength(1));
    answerCheck(new Response("down", { status: 500 }));

    expect(await screen.findByText("will be converted")).toBeTruthy();
    expect(start.disabled).toBe(false);
  });

  it("shows a problem the check finds on a file and disables Start", async () => {
    const { start, drop } = renderForm();

    await drop(new File(["abc"], "lecture.docx"));
    await waitFor(() => expect(asked).toHaveLength(1));
    answer([{ name: "lecture.docx", conversion: "needed", problem: "Word isn't installed" }]);

    expect(await screen.findByText("Word isn't installed")).toBeTruthy();
    expect(start.disabled).toBe(true);
  });

  describe("copying a Session", () => {
    const prefill = {
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "Focus on rain.",
      model: "claude-sonnet-5-5" as const,
      files: [
        { name: "water-cycle.docx", sha256: xyz },
        { name: "notes.md", sha256: abc },
      ],
      webLinks: [],
    };
    const posted: FormData[] = [];

    function renderCopy() {
      posted.length = 0;
      const fetchCheck = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation((path, init) => {
        if (path === "/api/sessions") {
          posted.push(init?.body as FormData);
          return new Promise(() => {});
        }
        return fetchCheck(path, init);
      });
      const user = userEvent.setup({ applyAccept: false });
      render(<NewSessionForm mode="grill" home={home} today={today} prefill={prefill} />);
      const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
      return { user, drop };
    }

    it("is filled with the original's name, Directions, model and Documents, under the copy banner", async () => {
      renderCopy();
      await waitFor(() => expect(asked).toHaveLength(1));
      answer([{ name: "water-cycle.docx", conversion: "cached" }]);

      expect(screen.getByText(/^⧉ Copying/).textContent).toBe(
        "⧉ Copying Water cycle. The original session is untouched; change anything before Start.",
      );
      expect((screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value).toBe(
        "Water cycle copy",
      );
      expect((screen.getByLabelText(/^Directions/) as HTMLTextAreaElement).value).toBe("Focus on rain.");
      expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("claude-sonnet-5-5");
      expect(asked).toEqual([{ files: [{ name: "water-cycle.docx", sha256: xyz }] }]);
      expect(await screen.findByText("✓ already converted")).toBeTruthy();
      expect(screen.getByText("📄 notes.md")).toBeTruthy();
    });

    it("sends the kept Documents by name, the dropped files, and the original's id", async () => {
      const { user, drop } = renderCopy();
      await waitFor(() => expect(asked).toHaveLength(1));
      answer([{ name: "water-cycle.docx", conversion: "cached" }]);
      await screen.findByText("✓ already converted");

      await user.click(screen.getAllByRole("button", { name: "remove" })[1]!);
      await drop(new File(["ice"], "ice.txt"));
      await user.click(screen.getByRole("button", { name: "Start →" }));

      expect(posted).toHaveLength(1);
      const form = posted[0]!;
      expect(form.getAll("keptFileNames")).toEqual(["water-cycle.docx"]);
      expect(form.getAll("files").map((file) => (file as File).name)).toEqual(["ice.txt"]);
      expect(Object.fromEntries([...form].filter(([key]) => key !== "files" && key !== "keptFileNames"))).toEqual({
        name: "Water cycle copy",
        directions: "Focus on rain.",
        model: "claude-sonnet-5-5",
        startWith: "grill",
        copiedFrom: "Water cycle",
      });
    });

    it("leaves out a dropped file with the same content as a kept Document", async () => {
      const { drop } = renderCopy();

      await drop(new File(["abc"], "rain.md"));

      expect(await screen.findByText("rain.md has the same content as notes.md, so it was left out.")).toBeTruthy();
      expect(screen.queryByText("📄 rain.md")).toBeNull();
    });
  });

  it.each([
    [["needed", "needed", "cached"], "⏳ Converting 2 new files, reusing 1…"],
    [["needed", "cached", "cached"], "⏳ Converting 1 new file, reusing 2…"],
    [["needed", "needed", "needed"], "⏳ Converting 3 new files…"],
    [["cached", "cached", "cached"], "⏳ Saving your documents…"],
  ])("says what it converts and reuses while creating (%j)", async (conversions, message) => {
    const { user, start, drop } = renderForm();
    const names = ["a.docx", "b.csv", "c.html"];

    await drop(...names.map((name, index) => new File([`content ${index}`], name)));
    await waitFor(() => expect(asked).toHaveLength(1));
    answer(names.map((name, index) => ({ name, conversion: conversions[index]! })));
    await waitFor(() => expect(start.disabled).toBe(false));
    await user.click(start);

    expect(screen.getByText(message)).toBeTruthy();
  });
});

describe("a Web link on the new-Session form", () => {
  const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  const guide = "https://example.com/guide/";
  const underGuide = { address: guide, reach: "under" } as const;
  const page = (n: number, item: Partial<FoundItem> = {}): FoundItem => ({
    id: String(n).repeat(64),
    name: `Page ${n}.html`,
    address: `${guide}page-${n}.html`,
    type: "html",
    words: 1000,
    readable: true,
    alreadyFetched: false,
    ...item,
  });
  const running = (url = guide, found = 0, fetching: string | null = null, rendering = false): CrawlView => ({
    id: `crawl ${url}`,
    url,
    maxPages: 50,
    reach: "under",
    state: "running",
    found,
    fetching,
    rendering,
  });
  const ended = (state: CrawlEnd, items: FoundItem[], url = guide, duplicates = 0): CrawlView => ({
    id: `crawl ${url}`,
    url,
    maxPages: 50,
    reach: "under",
    state,
    items,
    duplicates,
    onlyStartPage: false,
    noBrowser: false,
  });
  // A Linked-from-this-page crawl ended with these items.
  const linkedEnded = (items: FoundItem[], clicks: number, url = guide): CrawlView =>
    ({ ...ended("done", items, url), reach: "linked", clicks }) as CrawlView;

  // Every request the form makes, and the answers: a started crawl runs, a cancel answers `cancelled`, a check
  // answers "none" for each file; the folder picker answers `browsed`, saving a Page set `saveAnswer`, opening its
  // folder nothing; Start never answers.
  const requests: { path: string; body: unknown }[] = [];
  let cancelled: CrawlView = ended("cancelled", []);
  let startAnswer: (url: string) => Response = (url) => Response.json(running(url), { status: 201 });
  let browsed: string | null = null;
  const savedAll = (body: { folder: string; items: unknown[] }) =>
    Response.json({ folder: body.folder, added: body.items.length, replaced: 0, kept: 0 });
  let saveAnswer: (body: { folder: string; items: unknown[] }) => Response = savedAll;
  // What opening a Page set answers.
  let openAnswer: (body: { folder: string }) => Response = () => new Response(null, { status: 404 });

  beforeEach(() => {
    requests.length = 0;
    localStorage.clear();
    FakeEventSource.opened = [];
    startAnswer = (url) => Response.json(running(url), { status: 201 });
    browsed = null;
    saveAnswer = savedAll;
    openAnswer = () => new Response(null, { status: 404 });
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : null;
        requests.push({ path, body });
        if (path === "/api/crawls") return startAnswer((body as { url: string }).url);
        if (path.endsWith("/cancel")) return Response.json(cancelled);
        if (path === "/api/documents/check") {
          const { files } = body as { files: { name: string }[] };
          return Response.json({ files: files.map(({ name }) => ({ name, conversion: "cached" })) });
        }
        if (path === "/api/page-sets/browse") return Response.json({ folder: browsed });
        if (path === "/api/page-sets/save") return saveAnswer(body as { folder: string; items: unknown[] });
        if (path === "/api/page-sets/reveal") return new Response(null, { status: 204 });
        if (path === "/api/page-sets/open") return openAnswer(body as { folder: string });
        return new Promise(() => {});
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderLinkForm(prefill?: CopyPrefill) {
    const user = userEvent.setup({ applyAccept: false });
    render(<NewSessionForm mode="learn" home={home} today={today} prefill={prefill} />);
    const start = screen.getByRole("button", { name: "Start →" }) as HTMLButtonElement;
    const find = async (link: string, maxPages?: string) => {
      await user.type(screen.getByLabelText("Web link"), link);
      if (maxPages !== undefined) {
        await user.clear(screen.getByLabelText("Most pages to find"));
        await user.type(screen.getByLabelText("Most pages to find"), maxPages);
      }
      await user.click(screen.getByRole("button", { name: "Find pages" }));
    };
    const stream = () => FakeEventSource.opened.at(-1)!;
    const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
    return { user, start, find, stream, drop };
  }
  const ticks = () =>
    (screen.queryAllByRole("checkbox") as HTMLInputElement[]).map((box) => [
      box.closest("label")!.textContent,
      box.checked,
      box.disabled,
    ]);
  const posted = (): FormData => requests.find(({ path }) => path === "/api/sessions")!.body as FormData;

  it("finds a link's pages with progress, then lists them with tick boxes, words and whether already fetched", async () => {
    const { start, find, stream } = renderLinkForm();
    expect(screen.getByText("🌐 Add pages from a link:")).toBeTruthy();
    expect((screen.getByLabelText("Most pages to find") as HTMLInputElement).value).toBe("50");

    await find(guide);
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: guide, maxPages: 50, reach: "under" } }]);
    expect(stream().url).toBe("/api/crawls/crawl%20https%3A%2F%2Fexample.com%2Fguide%2F/events");
    stream().emit(running(guide, 2, `${guide}page-2.html`));
    expect(screen.getByText(`⏳ Found 2 pages… ${guide}page-2.html`)).toBeTruthy();
    expect(start.disabled).toBe(true);

    stream().emit(
      ended("done", [
        page(1, { name: "The water cycle.html", words: 1200, alreadyFetched: true }),
        page(2, { name: "rain.pdf", type: "pdf", words: null }),
        page(3, { name: "Sign in.html", words: 4, readable: false }),
        page(4, {
          id: null,
          name: "gone.html",
          words: null,
          readable: false,
          problem: "The site answered with HTTP status 404.",
        }),
      ]),
    );

    expect(stream().readyState).toBe(FakeEventSource.CLOSED);
    expect(screen.queryByText(/^⏳ Found/)).toBeNull();
    expect(ticks()).toEqual([
      ["🌐 The water cycle.html", true, false],
      ["🌐 rain.pdf", true, false],
      ["🌐 Sign in.html", false, false],
      ["🌐 gone.html", false, true],
    ]);
    expect(screen.getByText("1,200 words")).toBeTruthy();
    expect(screen.getByText("✓ already fetched")).toBeTruthy();
    expect(screen.getAllByText("newly fetched")).toHaveLength(2);
    expect(screen.getByText(`${guide}page-1.html`)).toBeTruthy();
    expect(screen.getByText("Nothing readable here; it may need a login or JavaScript.")).toBeTruthy();
    expect(screen.getByText("The site answered with HTTP status 404.")).toBeTruthy();
    expect(screen.getByText("In all: 1,200 words, plus 1 file not counted")).toBeTruthy();
    expect((screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value).toBe(
      "2026-10-24 The water cycle",
    );
    expect(start.disabled).toBe(false);
  });

  it.each([
    ["example.com/guide/", "50", "This isn't a web address."],
    ["ftp://example.com/guide/", "50", "Only http:// and https:// addresses can be fetched."],
    [guide, "201", "The page limit is a whole number from 1 to 200."],
    [guide, "0", "The page limit is a whole number from 1 to 200."],
  ])("explains what is wrong with %j (at most %s pages) before crawling", async (link, maxPages, problem) => {
    const { find } = renderLinkForm();

    await find(link, maxPages);

    expect(screen.getByText(problem)).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it("shows the server's refusal: a site that asks not to be crawled", async () => {
    const { find, stream } = renderLinkForm();
    const refusal =
      "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in.";

    await find(guide);
    stream().emit({ ...running(), state: "refused", refusal } as CrawlView);

    expect(screen.getByText(refusal)).toBeTruthy();
    expect(ticks()).toEqual([]);
  });

  it("cancels a crawl, keeping the pages found so far", async () => {
    const { user, find } = renderLinkForm();
    cancelled = ended("cancelled", [page(1)]);

    await find(guide);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(requests.at(-1)?.path).toBe("/api/crawls/crawl%20https%3A%2F%2Fexample.com%2Fguide%2F/cancel");
    expect(await screen.findByText("cancelled; the pages found by then are kept")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 Page 1.html", true, false]]);
  });

  it("takes several links one after another, says where a crawl stopped at the limit, and removes a link's pages", async () => {
    const { user, start, find, stream } = renderLinkForm();
    const other = "https://example.org/notes";

    await find(guide, "4");
    expect(requests[0]?.body).toEqual({ url: guide, maxPages: 4, reach: "under" });
    const gone = page(9, {
      id: null,
      readable: false,
      words: null,
      problem: "The site answered with HTTP status 404.",
    });
    stream().emit({ ...ended("stoppedAtLimit", [page(1), page(2), gone], guide, 1), maxPages: 4 } as CrawlView);
    // Every page checked counts towards the limit: those listed, those the same as another, and those that failed.
    expect(screen.getByText("Stopped after checking 4 pages: 2 listed, 1 the same as another, 1 failed")).toBeTruthy();
    expect(screen.getByText("Pages under https://example.com/guide/")).toBeTruthy();
    expect((screen.getByLabelText("Web link") as HTMLInputElement).value).toBe("");

    await find(other);
    stream().emit(ended("done", [page(3, { address: `${other}/page-3.html` })], other));
    expect(screen.getByText("Pages under https://example.org/notes/")).toBeTruthy();
    expect(ticks().map(([name]) => name)).toEqual([
      "🌐 Page 1.html",
      "🌐 Page 2.html",
      "🌐 Page 9.html",
      "🌐 Page 3.html",
    ]);

    await user.click(screen.getAllByRole("button", { name: "remove" })[0]!);
    expect(ticks().map(([name]) => name)).toEqual(["🌐 Page 3.html"]);
    await user.click(screen.getByRole("button", { name: "remove" }));
    expect(ticks()).toEqual([]);
    expect(start.disabled).toBe(true);
  });

  it("sends the ticked pages, with the addresses they were found at, and the links with the files at Start, leaving out a page with a file's content", async () => {
    const { user, find, stream, drop, start } = renderLinkForm();

    await drop(new File(["abc"], "notes.txt"));
    await find(guide);
    stream().emit(ended("done", [page(1), page(2), page(3, { id: abc }), page(4, { readable: false, words: 3 })]));
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    await user.click(start);

    const form = posted();
    expect(form.getAll("files").map((file) => (file as File).name)).toEqual(["notes.txt"]);
    expect(form.getAll("fetchedItems").map((item) => JSON.parse(item as string))).toEqual([
      { id: page(1).id, name: "Page 1.html", address: page(1).address },
    ]);
    expect(form.getAll("webLinks").map((link) => JSON.parse(link as string))).toEqual([underGuide]);
  });

  it("warns above 150,000 words that Claude may not read it all, yet still starts", async () => {
    const { user, find, stream, start } = renderLinkForm();
    const warning = "⚠ Claude may not read all of this; untick some pages.";

    await find(guide);
    stream().emit(ended("done", [page(1, { words: 100_000 }), page(2, { words: 50_001 })]));
    expect(screen.getByText("In all: 150,001 words")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();

    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    expect(screen.queryByText(warning)).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    await user.click(start);
    expect(posted().getAll("fetchedItems")).toHaveLength(2);
  });

  it("on Copy, offers the original's links to find again and lists kept web Documents with their address", async () => {
    const kept = "4".repeat(64);
    const { user, stream, start } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      model: "claude-opus-5-5",
      files: [{ name: "Page 4.html", sha256: kept, address: `${guide}page-4.html` }],
      webLinks: [underGuide],
    });
    expect(await screen.findByText("🌐 Page 4.html")).toBeTruthy();
    expect(screen.getByText(`${guide}page-4.html`)).toBeTruthy();
    expect(screen.getByText(guide)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Find pages again" }));
    expect(requests.find(({ path }) => path === "/api/crawls")?.body).toEqual({
      url: guide,
      maxPages: 50,
      reach: "under",
    });
    stream().emit(ended("done", [page(4), page(5)]));

    expect(screen.getByText("1 page found is already in the list, so it was left out.")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 Page 5.html", true, false]]);
    await user.click(start);
    expect(posted().getAll("keptFileNames")).toEqual(["Page 4.html"]);
    expect(posted().getAll("fetchedItems")).toHaveLength(1);
    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([underGuide]);
  });

  it("suggests the name from the first page Start would send", async () => {
    const { user, find, stream } = renderLinkForm();
    const nameField = () => (screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value;

    await find(guide);
    stream().emit(
      ended("done", [
        page(1, {
          id: null,
          name: "gone.html",
          readable: false,
          words: null,
          problem: "The site answered with HTTP status 404.",
        }),
        page(2, { name: "Sign in.html", readable: false, words: 3 }),
        page(3, { name: "The water cycle.html" }),
      ]),
    );
    expect(nameField()).toBe("2026-10-24 The water cycle");

    await user.click(screen.getByRole("checkbox", { name: "🌐 Sign in.html" }));
    expect(nameField()).toBe("2026-10-24 Sign in");
    await user.click(screen.getByRole("checkbox", { name: "🌐 Sign in.html" }));
    await user.click(screen.getByRole("checkbox", { name: "🌐 The water cycle.html" }));
    expect(nameField()).toBe("");
  });

  it("counts a Copy's kept Documents whose words are known in the total, and warns when it is large", async () => {
    const { user, drop, find, stream } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      model: "claude-opus-5-5",
      files: [
        { name: "Page 4.html", sha256: "4".repeat(64), address: `${guide}page-4.html`, words: 100_000 },
        { name: "notes.txt", sha256: abc, words: 40_000 },
        { name: "rain.pdf", sha256: "6".repeat(64) },
      ],
      webLinks: [],
    });
    const warning = "⚠ Claude may not read all of this; untick some pages.";
    expect(await screen.findByText("In all: 140,000 words, plus 1 file not counted")).toBeTruthy();
    expect(screen.queryByText(warning)).toBeNull();

    // A dropped file's words aren't known, so it isn't counted.
    await drop(new File(["more"], "more.txt"));
    expect(await screen.findByText("In all: 140,000 words, plus 2 files not counted")).toBeTruthy();
    await find(guide);
    stream().emit(ended("done", [page(1, { words: 10_001 })]));
    expect(screen.getByText("In all: 150,001 words, plus 2 files not counted")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: "remove" })[0]!);
    expect(screen.getByText("In all: 50,001 words, plus 2 files not counted")).toBeTruthy();
  });

  it("keeps a Copy's links at Start without finding them again", async () => {
    const { user, start } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      model: "claude-opus-5-5",
      files: [{ name: "notes.txt", sha256: abc }],
      webLinks: [underGuide],
    });

    await user.click(start);

    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([underGuide]);
  });

  it("speaks Chinese", async () => {
    const user = userEvent.setup();
    renderInChinese(<NewSessionForm mode="learn" home={home} today={today} />);
    expect(screen.getByText("🌐 从链接添加网页：")).toBeTruthy();

    await user.type(screen.getByLabelText("网址"), "example.com");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    expect(screen.getByText("这不是网址。")).toBeTruthy();

    await user.clear(screen.getByLabelText("网址"));
    await user.type(screen.getByLabelText("网址"), guide);
    await user.clear(screen.getByLabelText("最多查找的网页数"));
    await user.type(screen.getByLabelText("最多查找的网页数"), "2");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(running(guide, 1, null));
    expect(screen.getByText("⏳ 已找到 1 个网页…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
    FakeEventSource.opened.at(-1)!.emit({
      ...ended("stoppedAtLimit", [
        page(1, { words: 160_000, alreadyFetched: true }),
        page(2, { words: 3, readable: false }),
      ]),
      maxPages: 2,
    } as CrawlView);

    expect(screen.getByText("检查了 2 个网页后停止：列出 2 个")).toBeTruthy();
    expect(screen.getByText("https://example.com/guide/ 下的网页")).toBeTruthy();
    expect(screen.getByText("160,000 字")).toBeTruthy();
    expect(screen.getByText("✓ 已抓取过")).toBeTruthy();
    expect(screen.getByText("新抓取")).toBeTruthy();
    expect(screen.getByText("这里没有可读的内容；可能需要登录或 JavaScript。")).toBeTruthy();
    expect(screen.getByText("合计 160,000 字")).toBeTruthy();
    expect(screen.getByText("⚠ Claude 可能读不完这么多内容；请取消勾选一些网页。")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "移除" })).toHaveLength(1);
  });

  it("offers each link's Reach: Under this address by default, or Linked from this page within 1–3 clicks", async () => {
    const { user, find, stream, start } = renderLinkForm();
    const reach = screen.getByLabelText("Reach") as HTMLSelectElement;
    expect(reach.value).toBe("under");
    expect([...reach.options].map((option) => option.text)).toEqual(["Under this address", "Linked from this page"]);
    expect(screen.queryByLabelText("Clicks away")).toBeNull();

    await user.selectOptions(reach, "linked");
    const clicks = screen.getByLabelText("Clicks away") as HTMLSelectElement;
    expect(clicks.value).toBe("2");
    expect([...clicks.options].map((option) => option.text)).toEqual(["1", "2", "3"]);
    expect(screen.getByText("clicks")).toBeTruthy();
    await user.selectOptions(clicks, "3");
    await find(guide);
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: guide, maxPages: 50, reach: "linked", clicks: 3 } }]);

    stream().emit(linkedEnded([page(1), page(2)], 3));
    expect(screen.getByText("Pages linked from https://example.com/guide/ (3 clicks)")).toBeTruthy();
    await user.click(start);
    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([{ address: guide, reach: "linked", clicks: 3 }]);
  });

  it("says one click as one", async () => {
    const { user, find, stream } = renderLinkForm();
    await user.selectOptions(screen.getByLabelText("Reach"), "linked");
    await user.selectOptions(screen.getByLabelText("Clicks away"), "1");
    await find(guide);
    stream().emit(linkedEnded([page(1)], 1));
    expect(screen.getByText("Pages linked from https://example.com/guide/ (1 click)")).toBeTruthy();
  });

  it("hints at Linked from this page when Under this address found only the start page", async () => {
    const { find, stream } = renderLinkForm();
    const hint = "Nothing found under this address. Try 'Linked from this page'.";

    await find(guide);
    stream().emit({ ...ended("done", [page(1)]), onlyStartPage: true } as CrawlView);

    expect(screen.getByText(hint)).toBeTruthy();
    expect(screen.getByText("Pages under https://example.com/guide/")).toBeTruthy();
  });

  it("on Copy, finds a link again with its own Reach and keeps it at Start", async () => {
    const linkedGuide = { address: guide, reach: "linked", clicks: 1 } as const;
    const { user, stream, start } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      model: "claude-opus-5-5",
      files: [{ name: "notes.txt", sha256: abc }],
      webLinks: [linkedGuide],
    });
    expect(screen.getByText("Linked from this page, 1 click")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Find pages again" }));
    expect(requests.find(({ path }) => path === "/api/crawls")?.body).toEqual({
      url: guide,
      maxPages: 50,
      reach: "linked",
      clicks: 1,
    });
    stream().emit(linkedEnded([page(1)], 1));
    expect(screen.getByText("Pages linked from https://example.com/guide/ (1 click)")).toBeTruthy();
    await user.click(start);
    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([linkedGuide]);
  });

  it("says when it reads pages with the browser, and when no browser was found to read them", async () => {
    const { find, stream } = renderLinkForm();
    const noBrowser = "Install Microsoft Edge or Google Chrome to read pages like this.";

    await find(guide);
    stream().emit(running(guide, 12, `${guide}page-13`, true));
    expect(
      screen.getByText(`⏳ Found 12 pages… (reading with the browser, this is slower) ${guide}page-13`),
    ).toBeTruthy();
    stream().emit({ ...ended("done", [page(1, { words: 0, readable: false })]), noBrowser: true } as CrawlView);

    expect(screen.getByText(noBrowser)).toBeTruthy();
    expect(screen.getByText("Nothing readable here; it may need a login or JavaScript.")).toBeTruthy();
  });

  it("speaks Chinese about reading with the browser", async () => {
    const user = userEvent.setup();
    renderInChinese(<NewSessionForm mode="learn" home={home} today={today} />);
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    const stream = FakeEventSource.opened.at(-1)!;

    stream.emit(running(guide, 12, null, true));
    expect(screen.getByText("⏳ 已找到 12 个网页…（正在用浏览器读取，会慢一些）")).toBeTruthy();
    stream.emit({ ...ended("done", [page(1, { words: 0, readable: false })]), noBrowser: true } as CrawlView);
    expect(screen.getByText("安装 Microsoft Edge 或 Google Chrome 后才能读取这类网页。")).toBeTruthy();
  });

  it("speaks Chinese about Reach", async () => {
    const user = userEvent.setup();
    renderInChinese(<NewSessionForm mode="learn" home={home} today={today} />);
    const reach = screen.getByLabelText("范围") as HTMLSelectElement;
    expect([...reach.options].map((option) => option.text)).toEqual(["此地址下的网页", "此网页链接到的网页"]);

    await user.selectOptions(reach, "linked");
    expect((screen.getByLabelText("最多点击几次") as HTMLSelectElement).value).toBe("2");
    expect(screen.getByText("次点击以内")).toBeTruthy();
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(linkedEnded([page(1)], 2));
    expect(screen.getByText("https://example.com/guide/ 链接到的网页（2 次点击以内）")).toBeTruthy();

    await user.selectOptions(reach, "under");
    await user.type(screen.getByLabelText("网址"), "https://example.org/");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened
      .at(-1)!
      .emit({ ...ended("done", [page(2)], "https://example.org/"), onlyStartPage: true } as CrawlView);
    expect(screen.getByText("这个地址下没有找到其他网页。试试“此网页链接到的网页”。")).toBeTruthy();
  });

  describe("saving the ticked pages as a Page set", () => {
    const saveTicked = "💾 Save ticked pages to a folder…";
    const pathOf = (path: string) => requests.filter((request) => request.path === path);

    it("offers Save beside Start once pages are listed, suggests a folder named after the start page, and saves the ticked pages", async () => {
      const { user, find, stream, start } = renderLinkForm();
      browsed = "D:\\Study";
      expect(screen.queryByRole("button", { name: saveTicked })).toBeNull();

      await find(guide);
      stream().emit(ended("done", [page(1, { name: "The water cycle.html" }), page(2), page(3, { readable: false })]));
      const save = screen.getByRole("button", { name: saveTicked });
      expect(save.closest(".form-footer")).not.toBeNull();
      await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
      await user.click(save);
      await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
      expect(pathOf("/api/page-sets/browse")).toHaveLength(1);
      const folder = screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
      expect(folder.value).toBe("D:\\Study\\The water cycle");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(pathOf("/api/page-sets/save").map(({ body }) => body)).toEqual([
        {
          folder: "D:\\Study\\The water cycle",
          webLinks: [underGuide],
          items: [{ id: page(1).id, name: "The water cycle.html", address: page(1).address }],
        },
      ]);
      expect(await screen.findByText("Saved 1 page to D:\\Study\\The water cycle")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "📂 Open folder" }));
      expect(pathOf("/api/page-sets/reveal").map(({ body }) => body)).toEqual([
        { folder: "D:\\Study\\The water cycle" },
      ]);
      expect(pathOf("/api/sessions")).toEqual([]);
      expect(start.disabled).toBe(false);
    });

    it("keeps a chosen folder that is already named after the start page, and says what saving into a Page set did", async () => {
      const { user, find, stream } = renderLinkForm();
      browsed = "D:\\Study\\Page 1";
      saveAnswer = (body) => Response.json({ folder: body.folder, added: 1, replaced: 1, kept: 4 });

      await find(guide);
      stream().emit(ended("done", [page(1), page(2)]));
      await user.click(screen.getByRole("button", { name: saveTicked }));
      await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
      expect((screen.getByLabelText("Folder for the Page set") as HTMLInputElement).value).toBe("D:\\Study\\Page 1");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Saved 2 pages to D:\\Study\\Page 1")).toBeTruthy();
      expect(screen.getByText("1 new, 1 updated; the Page set's other pages are kept")).toBeTruthy();
    });

    it("shows why a folder was refused, and saves to a typed folder", async () => {
      const { user, find, stream } = renderLinkForm();
      const refusal =
        "D:\\Thesis holds other files and isn't a Page set. Choose an empty folder, or a Page set to add to.";
      saveAnswer = (body) =>
        body.folder === "D:\\Thesis"
          ? Response.json({ error: refusal }, { status: 400 })
          : Response.json({ folder: body.folder, added: 1, replaced: 0, kept: 0 });

      await find(guide);
      stream().emit(ended("done", [page(1)]));
      await user.click(screen.getByRole("button", { name: saveTicked }));
      await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Thesis");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(refusal)).toBeTruthy();

      await user.type(screen.getByLabelText("Folder for the Page set"), "\\Rain");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Saved 1 page to D:\\Thesis\\Rain")).toBeTruthy();
      expect(screen.queryByText(refusal)).toBeNull();
    });

    it("suggests a folder beside the last Page set saved to, named after the start page", async () => {
      const first = renderLinkForm();
      const folderField = () => screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
      await first.find(guide);
      first.stream().emit(ended("done", [page(1, { name: "The water cycle.html" })]));
      await first.user.click(screen.getByRole("button", { name: saveTicked }));
      expect(folderField().value).toBe("");
      await first.user.type(folderField(), "D:\\Study\\Rain");
      await first.user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Saved 1 page to D:\\Study\\Rain")).toBeTruthy();
      cleanup();

      const again = renderLinkForm();
      await again.find(guide);
      again.stream().emit(ended("done", [page(2, { name: "Tides.html" })]));
      await again.user.click(screen.getByRole("button", { name: saveTicked }));

      expect(folderField().value).toBe("D:\\Study\\Tides");
    });

    it("names the folder after a found link's start page, not an added Page set's, and suggests it beside that Page set", async () => {
      const { user, find, stream } = renderLinkForm();
      browsed = "D:\\Notes\\Water cycle";
      openAnswer = () =>
        Response.json({ folder: browsed, webLinks: [], items: [page(7, { name: "Evaporation.html" })] });
      await user.click(screen.getByRole("button", { name: "📂 Add a Page set…" }));
      await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
      expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
      await find(guide);
      stream().emit(ended("done", [page(1, { name: "Rain.html" })]));

      await user.click(screen.getByRole("button", { name: saveTicked }));
      const folderField = screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
      expect(folderField.value).toBe("D:\\Notes\\Rain");
      browsed = "E:\\Keep";
      await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
      expect(folderField.value).toBe("E:\\Keep\\Rain");
    });

    it("speaks Chinese", async () => {
      const user = userEvent.setup();
      browsed = "D:\\Study";
      saveAnswer = (body) => Response.json({ folder: body.folder, added: 1, replaced: 1, kept: 0 });
      renderInChinese(<NewSessionForm mode="learn" home={home} today={today} />);
      await user.type(screen.getByLabelText("网址"), guide);
      await user.click(screen.getByRole("button", { name: "查找网页" }));
      FakeEventSource.opened.at(-1)!.emit(ended("done", [page(1), page(2)]));

      await user.click(screen.getByRole("button", { name: "💾 把勾选的网页保存到文件夹…" }));
      await user.click(screen.getByRole("button", { name: "📂 浏览…" }));
      expect((screen.getByLabelText("网页集的文件夹") as HTMLInputElement).value).toBe("D:\\Study\\Page 1");
      expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "保存" }));

      expect(await screen.findByText("已把 2 个网页保存到 D:\\Study\\Page 1")).toBeTruthy();
      expect(screen.getByText("新增 1 个，更新 1 个；网页集里的其他网页都保留")).toBeTruthy();
      expect(screen.getByRole("button", { name: "📂 打开文件夹" })).toBeTruthy();
    });
  });
  describe("adding a Page set", () => {
    const addPageSet = "📂 Add a Page set…";
    const pathOf = (path: string) => requests.filter((request) => request.path === path);
    // Opens the row under the link row, then the Windows folder picker.
    const browseForPageSet = async (user: ReturnType<typeof userEvent.setup>) => {
      if (screen.queryByLabelText("Page set to add") === null) {
        await user.click(screen.getByRole("button", { name: addPageSet }));
      }
      await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    };
    const folder = "D:\\Study\\Water cycle";
    const linkedGuide = { address: guide, reach: "linked", clicks: 1 } as const;
    // A Page set saved from the guide: its start page second, and a page whose file is gone.
    const opened = {
      folder,
      webLinks: [linkedGuide],
      items: [
        page(2, { name: "Evaporation.html", words: 500 }),
        page(1, { name: "The water cycle.html", address: guide, words: 1500 }),
        page(3, {
          id: null,
          name: "notes.txt",
          type: "txt",
          words: null,
          readable: false,
          problem: "Missing from the Page set.",
        }),
      ],
    };

    it("lists its pages with the Documents, ticked, with their addresses and fetching nothing, and starts with its links", async () => {
      const { user, start } = renderLinkForm();
      browsed = folder;
      openAnswer = () => Response.json(opened);
      const nameField = () => (screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value;

      await browseForPageSet(user);

      expect(pathOf("/api/page-sets/browse")).toHaveLength(1);
      expect(pathOf("/api/page-sets/open").map(({ body }) => body)).toEqual([{ folder }]);
      expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
      expect(ticks()).toEqual([
        ["🌐 Evaporation.html", true, false],
        ["🌐 The water cycle.html", true, false],
        ["🌐 notes.txt", false, true],
      ]);
      expect(screen.getAllByText("from Page set Water cycle")).toHaveLength(2);
      expect(screen.getByText(guide)).toBeTruthy();
      expect(screen.getByText("Missing from the Page set.")).toBeTruthy();
      expect(screen.getByText("In all: 2,000 words")).toBeTruthy();
      // The name follows the first Web link's start page.
      expect(nameField()).toBe("2026-10-24 The water cycle");
      expect(pathOf("/api/crawls")).toEqual([]);

      await user.click(screen.getByRole("checkbox", { name: "🌐 Evaporation.html" }));
      await user.click(start);
      const form = posted();
      expect(form.getAll("fetchedItems").map((item) => JSON.parse(item as string))).toEqual([
        { id: page(1).id, name: "The water cycle.html", address: guide },
      ]);
      expect(form.getAll("webLinks").map((link) => JSON.parse(link as string))).toEqual([linkedGuide]);
    });

    it("counts its pages in the large-total warning, and removes them", async () => {
      const { user } = renderLinkForm();
      browsed = folder;
      openAnswer = () => Response.json({ ...opened, items: [page(1, { words: 100_000 }), page(2, { words: 50_001 })] });

      await browseForPageSet(user);
      expect(await screen.findByText("⚠ Claude may not read all of this; untick some pages.")).toBeTruthy();

      await user.click(screen.getByRole("button", { name: "remove" }));
      expect(ticks()).toEqual([]);
      expect(screen.queryByText("📂 Water cycle")).toBeNull();
    });

    it("does nothing when no folder is chosen, and shows why a folder isn't a Page set", async () => {
      const { user } = renderLinkForm();
      await browseForPageSet(user);
      expect(pathOf("/api/page-sets/open")).toEqual([]);

      browsed = "D:\\Thesis";
      openAnswer = () => Response.json({ error: "This folder isn't a Page set." }, { status: 400 });
      await browseForPageSet(user);
      expect(await screen.findByText("This folder isn't a Page set.")).toBeTruthy();
    });

    it("adds a Page set from a typed folder, and closes its row once it is added", async () => {
      const { user } = renderLinkForm();
      const wet = "D:\\Study\\Wet";
      openAnswer = (body) =>
        body.folder === folder
          ? Response.json(opened)
          : Response.json({ error: "This folder isn't a Page set." }, { status: 400 });

      await user.click(screen.getByRole("button", { name: addPageSet }));
      await user.type(screen.getByLabelText("Page set to add"), `${wet}{Enter}`);
      expect(await screen.findByText("This folder isn't a Page set.")).toBeTruthy();
      await user.clear(screen.getByLabelText("Page set to add"));
      await user.type(screen.getByLabelText("Page set to add"), folder);
      await user.click(screen.getByRole("button", { name: "Add" }));

      expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
      expect(pathOf("/api/page-sets/open").map(({ body }) => body)).toEqual([{ folder: wet }, { folder }]);
      expect(pathOf("/api/page-sets/browse")).toEqual([]);
      expect(pathOf("/api/sessions")).toEqual([]);
      expect(screen.queryByLabelText("Page set to add")).toBeNull();
      expect(screen.queryByText("This folder isn't a Page set.")).toBeNull();
    });

    it("speaks Chinese", async () => {
      const user = userEvent.setup();
      browsed = folder;
      openAnswer = () => Response.json(opened);
      renderInChinese(<NewSessionForm mode="learn" home={home} today={today} />);

      await user.click(screen.getByRole("button", { name: "📂 添加网页集…" }));
      expect(screen.getByRole("button", { name: "添加" })).toBeTruthy();
      expect(screen.getByLabelText("要添加的网页集")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "📂 浏览…" }));

      expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
      expect(screen.getAllByText("来自网页集 Water cycle")).toHaveLength(2);
    });
  });
});

describe("the new-Session form in Chinese", () => {
  it("shows its labels, the name rules and the file problems in Chinese", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderInChinese(<NewSessionForm mode="grill" home={home} today={today} />);
    const nameInput = screen.getByLabelText("会话名称 · 也是文件夹名称") as HTMLInputElement;
    expect(screen.getByText("把文档拖到这里")).toBeTruthy();
    expect(screen.getByLabelText(/^学习方向/)).toBeTruthy();
    expect(screen.getByText("开始后，名称、文档和学习方向都将锁定。")).toBeTruthy();
    expect((screen.getByRole("button", { name: "开始 →" }) as HTMLButtonElement).disabled).toBe(true);

    await user.upload(screen.getByLabelText("选择文档"), [
      new File(["abc"], "notes.txt"),
      new File(["abc"], "copy.md"),
      new File(["x"], "slides.key", { type: "" }),
    ]);
    expect(await screen.findByText("copy.md 与 notes.txt 内容相同，已略过。")).toBeTruthy();
    expect(screen.getByText("slides.key：只支持 PDF、DOCX、PPTX、XLSX、CSV、HTML、TXT 和 MD 文件")).toBeTruthy();
    expect(screen.getByRole("button", { name: "移除" })).toBeTruthy();

    await user.clear(nameInput);
    await user.type(nameInput, "water CYCLE");
    expect(screen.getByText("这个文件夹里已经有名为“Water cycle”的会话了。")).toBeTruthy();
  });
});
