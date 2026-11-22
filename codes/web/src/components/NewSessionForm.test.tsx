// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CopyPrefill, CrawlEnd, CrawlView, FoundItem, SessionView } from "../../../shared/schemas";
import { FakeEventSource } from "../fakeEventSource";
import { renderInChinese } from "../renderInChinese";
import { NewSessionForm } from "./NewSessionForm";

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
});

const home = {
  sessions: [],
  damagedFolders: [],
  takenNames: ["Water cycle"],
  sessionsRoot: "C:\\Study\\sessions",
  sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
};
const today = new Date(2026, 9, 24);

// The form ends with a Start button per Mode, disabled under the same rules: `start` is Grill's, and `starts()` says
// whether each is disabled, Learn's first.
function renderForm() {
  // A real drop ignores the input's accept list, so the form must cope with any file.
  const user = userEvent.setup({ applyAccept: false });
  render(<NewSessionForm home={home} today={today} />);
  const nameInput = screen.getByLabelText("Session name · also the folder name") as HTMLInputElement;
  const start = screen.getByRole("button", { name: "🔥 Start with Grill" }) as HTMLButtonElement;
  const startLearn = screen.getByRole("button", { name: "📘 Start with Learn" }) as HTMLButtonElement;
  const starts = () => [startLearn.disabled, start.disabled];
  const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
  return { user, nameInput, start, starts, drop };
}

const viewOf = (id: string): SessionView => ({
  session: {
    id,
    title: id,
    createdAt: "2026-10-24T10:00:00.000Z",
    updatedAt: "2026-10-24T10:00:00.000Z",
    directions: "",
    files: [{ name: "notes.txt", type: "txt", path: "docs/notes.txt", sha256: "a".repeat(64) }],
    ideas: [],
    glossary: [],
    notes: [],
  },
  grill: null,
  learn: null,
  translation: null,
  busy: null,
  error: null,
});

describe("new-Session form", () => {
  // The Model is a Setting for the whole app (ADR 0010), chosen on the Settings page only.
  it("has no model picker, in English or Chinese", () => {
    renderForm();
    expect(screen.queryByLabelText("Model")).toBeNull();
    cleanup();

    renderInChinese(<NewSessionForm home={home} today={today} />);
    expect(screen.queryByLabelText("模型")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  // The Directions can be edited later, in the Session top bar.
  it("says the name and documents lock once you start, and holds the Directions to 2000 characters", () => {
    renderForm();

    expect(screen.getByText("Name and documents lock once you start.")).toBeTruthy();
    expect((screen.getByLabelText(/^Directions/) as HTMLTextAreaElement).maxLength).toBe(2000);
  });

  it("suggests a name from today's date and the first file, and shows the folder it will create", async () => {
    const { nameInput, starts, drop } = renderForm();
    expect(starts()).toEqual([true, true]);

    await drop(new File(["abc"], "Media granularity.pdf"), new File(["xyz"], "notes.txt"));

    expect(nameInput.value).toBe("2026-10-24 Media granularity");
    expect(await screen.findByText("📁 C:\\Study\\sessions\\2026-10-24 Media granularity\\")).toBeTruthy();
    expect(starts()).toEqual([false, false]);
  });

  it.each([
    ["📘 Start with Learn", "learn", "/sessions/2026-10-24%20notes"],
    ["🔥 Start with Grill", "grill", "/sessions/2026-10-24%20notes/grill"],
  ])("creates the Session from “%s”, sending its Mode, and opens the Session in it", async (name, mode, path) => {
    const posted: FormData[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_path: string, init?: RequestInit) => {
        posted.push(init?.body as FormData);
        return Response.json(viewOf("2026-10-24 notes"), { status: 201 });
      }),
    );
    const { user, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.click(screen.getByRole("button", { name }));

    await waitFor(() => expect(location.pathname).toBe(path));
    expect(vi.mocked(fetch).mock.calls.map(([called]) => called)).toEqual(["/api/sessions"]);
    expect(posted[0]!.get("startWith")).toBe(mode);
    expect(posted[0]!.get("name")).toBe("2026-10-24 notes");
    vi.unstubAllGlobals();
  });

  it("starts nothing when Enter is pressed in the name, since no Mode was chosen", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { user, nameInput, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.type(nameInput, "{Enter}");

    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each([
    ["water CYCLE", "A Session called “Water cycle” already exists in this folder."],
    ["Notes.", "The name can't end with a space or a dot."],
    [" Notes", "The name can't start with a space."],
    ["Notes: week 1", "Use only letters, digits, spaces and - _ . · ( )"],
    ["NUL", "“NUL” is reserved by Windows. Choose another name."],
    ["x".repeat(61), "Keep the name to 60 characters or fewer."],
  ])("shows the problem with %j as it's typed and disables Start", async (name, problem) => {
    const { user, nameInput, starts, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.clear(nameInput);
    await user.type(nameInput, name);

    expect(screen.getByText(problem)).toBeTruthy();
    expect(screen.queryByText(/^📁 /)).toBeNull();
    expect(starts()).toEqual([true, true]);
  });

  it("asks for a name once the suggestion is cleared", async () => {
    const { user, nameInput, starts, drop } = renderForm();
    await drop(new File(["abc"], "notes.txt"));
    await screen.findByText(/^📁 /);

    await user.clear(nameInput);

    expect(screen.getByText("Give the Session a name.")).toBeTruthy();
    expect(starts()).toEqual([true, true]);
  });

  it("leaves out a file with the same content as another, lists unsupported files, and removes files", async () => {
    const { user, starts, drop } = renderForm();

    await drop(new File(["abc"], "notes.txt"), new File(["abc"], "copy.md"));
    await drop(new File(["x"], "slides.key", { type: "" }));
    await user.click(screen.getByRole("button", { name: "remove" }));

    expect(screen.getByText("copy.md has the same content as notes.txt, so it was left out.")).toBeTruthy();
    expect(
      screen.getByText("slides.key: only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported"),
    ).toBeTruthy();
    expect(screen.queryByText("📄 copy.md")).toBeNull();
    expect(screen.queryByText("📄 notes.txt")).toBeNull();
    expect(starts()).toEqual([true, true]);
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
    const { starts, drop } = renderForm();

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
    expect(starts()).toEqual([true, true]);

    answer([
      { name: "lecture.docx", conversion: "cached" },
      { name: "rain.xlsx", conversion: "needed" },
    ]);

    expect(await screen.findByText("✓ already converted")).toBeTruthy();
    expect(screen.getByText("will be converted")).toBeTruthy();
    expect(screen.queryByText("checking…")).toBeNull();
    expect(starts()).toEqual([false, false]);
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
    const { starts, drop } = renderForm();

    await drop(new File(["abc"], "lecture.docx"));
    await waitFor(() => expect(asked).toHaveLength(1));
    answer([{ name: "lecture.docx", conversion: "needed", problem: "Word isn't installed" }]);

    expect(await screen.findByText("Word isn't installed")).toBeTruthy();
    expect(starts()).toEqual([true, true]);
  });

  describe("copying a Session", () => {
    const prefill = {
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "Focus on rain.",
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
      render(<NewSessionForm home={home} today={today} prefill={prefill} />);
      const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
      return { user, drop };
    }

    it("is filled with the original's name, Directions and Documents, under the copy banner, with no model", async () => {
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
      expect(screen.queryByLabelText("Model")).toBeNull();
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
      await user.click(screen.getByRole("button", { name: "🔥 Start with Grill" }));

      expect(posted).toHaveLength(1);
      const form = posted[0]!;
      expect(form.getAll("keptFileNames")).toEqual(["water-cycle.docx"]);
      expect(form.getAll("files").map((file) => (file as File).name)).toEqual(["ice.txt"]);
      expect(Object.fromEntries([...form].filter(([key]) => key !== "files" && key !== "keptFileNames"))).toEqual({
        name: "Water cycle copy",
        directions: "Focus on rain.",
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
  const running = (url: string): CrawlView => ({
    id: `crawl ${url}`,
    url,
    maxPages: 50,
    reach: "under",
    state: "running",
    found: 0,
    fetching: null,
    rendering: false,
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

  // Every request the form and its "Save pages from a link" dialog make, and the answers: a started crawl runs, a
  // check answers "cached" for each file; the folder picker answers `browsed`, saving a Page set saves every item;
  // Start never answers.
  const requests: { path: string; body: unknown }[] = [];
  let browsed: string | null = null;
  // What opening a Page set answers.
  let openAnswer: (body: { folder: string }) => Response = () => new Response(null, { status: 404 });

  beforeEach(() => {
    requests.length = 0;
    localStorage.clear();
    FakeEventSource.opened = [];
    browsed = null;
    openAnswer = () => new Response(null, { status: 404 });
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        const body = init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : null;
        requests.push({ path, body });
        if (path === "/api/crawls") {
          return Response.json(running((body as { url: string }).url), { status: 201 });
        }
        if (path === "/api/documents/check") {
          const { files } = body as { files: { name: string }[] };
          return Response.json({ files: files.map(({ name }) => ({ name, conversion: "cached" })) });
        }
        if (path === "/api/page-sets/browse") return Response.json({ folder: browsed });
        if (path === "/api/page-sets/save") {
          const { folder, items } = body as { folder: string; items: unknown[] };
          return Response.json({ folder, added: items.length, replaced: 0, kept: 0 });
        }
        if (path === "/api/page-sets/open") return openAnswer(body as { folder: string });
        return new Promise(() => {});
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderLinkForm(prefill?: CopyPrefill) {
    const user = userEvent.setup({ applyAccept: false });
    render(<NewSessionForm home={home} today={today} prefill={prefill} />);
    const start = screen.getByRole("button", { name: "📘 Start with Learn" }) as HTMLButtonElement;
    // Finds a link's pages in the "Save pages from a link" dialog, opening it first.
    const find = async (link: string, maxPages?: string) => {
      if (screen.queryByRole("dialog") === null) {
        await user.click(screen.getByRole("button", { name: "💾 Save pages from a link…" }));
      }
      await user.type(screen.getByLabelText("Web link"), link);
      if (maxPages !== undefined) {
        await user.clear(screen.getByLabelText("Most pages to find"));
        await user.type(screen.getByLabelText("Most pages to find"), maxPages);
      }
      await user.click(screen.getByRole("button", { name: "Find pages" }));
    };
    const stream = () => FakeEventSource.opened.at(-1)!;
    // Finds the guide's pages in the dialog and saves them as a Page set, which the form adds as the server opens it
    // (`opened`, by default the pages found).
    const saveFromLink = async (found: FoundItem[], opened: FoundItem[] = found) => {
      openAnswer = (body) => Response.json({ folder: body.folder, webLinks: [underGuide], items: opened });
      await find(guide);
      stream().emit(ended("done", found));
      await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
      await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Study\\Guide");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await showPages(user);
    };
    const drop = (...files: File[]) => user.upload(screen.getByLabelText("Choose documents"), files);
    return { user, start, find, stream, drop, saveFromLink };
  }
  const ticks = () =>
    (screen.queryAllByRole("checkbox") as HTMLInputElement[]).map((box) => [
      box.closest("label")!.textContent,
      box.checked,
      box.disabled,
    ]);
  const posted = (): FormData => requests.find(({ path }) => path === "/api/sessions")!.body as FormData;
  // Unfolds every Page set's pages in the Documents list, folded away when it is added.
  const showPages = async (user: ReturnType<typeof userEvent.setup>, name = "▸ Show pages") => {
    for (const button of screen.queryAllByRole("button", { name })) await user.click(button);
  };

  it("offers Save pages from a link beside Add a Page set, opening the link dialog, with no link row in the form", async () => {
    const { user } = renderLinkForm();
    expect(screen.queryByLabelText("Web link")).toBeNull();
    expect(screen.queryByText("🌐 Add pages from a link:")).toBeNull();
    const entry = screen.getByRole("button", { name: "💾 Save pages from a link…" });
    expect(entry.parentElement!.contains(screen.getByRole("button", { name: "📂 Add a Page set…" }))).toBe(true);

    await user.click(entry);
    const dialog = screen.getByRole("dialog", { name: "Save pages from a link" });
    expect(dialog.textContent).toContain(
      "Find a link's pages, tick the ones to keep, and save them to a folder as a Page set. It then joins this session's documents.",
    );
    expect((screen.getByLabelText("Web link") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Reach") as HTMLSelectElement).value).toBe("under");

    await user.click(screen.getByTitle("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds the Page set the dialog saves to the Documents list, as Add a Page set does, and closes the dialog", async () => {
    const { user, find, stream, start } = renderLinkForm();
    const folder = "D:\\Study\\The water cycle";
    const nameField = () => (screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value;
    openAnswer = (body) =>
      Response.json({
        folder: body.folder,
        webLinks: [underGuide],
        items: [page(1, { name: "The water cycle.html" })],
      });

    await find(guide);
    stream().emit(ended("done", [page(1, { name: "The water cycle.html" }), page(2)]));
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    await user.type(screen.getByLabelText("Folder for the Page set"), folder);
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await showPages(user);
    expect(requests.filter(({ path }) => path === "/api/page-sets/save").map(({ body }) => body)).toEqual([
      {
        folder,
        webLinks: [underGuide],
        items: [{ id: page(1).id, name: "The water cycle.html", address: page(1).address }],
      },
    ]);
    expect(requests.filter(({ path }) => path === "/api/page-sets/open").map(({ body }) => body)).toEqual([{ folder }]);
    expect(screen.getByText("📂 The water cycle")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 The water cycle.html", true, false]]);
    expect(screen.getByText("from Page set The water cycle")).toBeTruthy();
    expect(screen.getByText("In all: 1,000 words")).toBeTruthy();
    expect(nameField()).toBe("2026-10-24 The water cycle");

    await user.click(start);
    expect(
      posted()
        .getAll("fetchedItems")
        .map((item) => JSON.parse(item as string)),
    ).toEqual([{ id: page(1).id, name: "The water cycle.html", address: page(1).address }]);
    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([underGuide]);
  });

  it("keeps the dialog open, saying why, when the Page set saved can't be added", async () => {
    const { user, find, stream } = renderLinkForm();
    openAnswer = () => Response.json({ error: "This folder isn't a Page set." }, { status: 400 });

    await find(guide);
    stream().emit(ended("done", [page(1)]));
    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Study\\Rain");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This folder isn't a Page set.")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 Page 1.html", true, false]]);
  });

  it("keeps the dialog's Save panel in its footer below the list, the folder row wrapping, with the refusal in it", async () => {
    const { user, find, stream } = renderLinkForm();
    openAnswer = () => Response.json({ error: "This folder isn't a Page set." }, { status: 400 });

    await find(guide);
    stream().emit(
      ended(
        "done",
        Array.from({ length: 30 }, (_, i) => page(i + 1)),
      ),
    );
    expect(screen.getByRole("checkbox", { name: "🌐 Page 30.html" }).closest(".save-pages-footer")).toBeNull();
    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    const folderRow = screen.getByLabelText("Folder for the Page set").closest(".page-set-row")!;
    const footer = folderRow.closest(".save-pages-footer")!;
    expect(footer.closest(".save-pages-body")).toBeNull();
    expect(folderRow.classList.contains("wrapping-row")).toBe(true);
    await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Study\\Rain");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect((await screen.findByText("This folder isn't a Page set.")).closest(".save-pages-footer")).toBe(footer);
  });

  it("sends the ticked pages, with the addresses they were found at, and the links with the files at Start, leaving out a page with a file's content", async () => {
    const { user, saveFromLink, drop, start } = renderLinkForm();
    const pages = [page(1), page(2), page(3, { id: abc }), page(4, { readable: false, words: 3 })];

    await drop(new File(["abc"], "notes.txt"));
    await saveFromLink([page(1)], pages);
    expect(screen.getByText("1 page found is already in the list, so it was left out.")).toBeTruthy();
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
    const { user, saveFromLink, start } = renderLinkForm();
    const warning = "⚠ Claude may not read all of this; untick some pages.";

    await saveFromLink([page(1, { words: 100_000 }), page(2, { words: 50_001 })]);
    expect(screen.getByText("In all: 150,001 words")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();

    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    expect(screen.queryByText(warning)).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    await user.click(start);
    expect(posted().getAll("fetchedItems")).toHaveLength(2);
  });

  it("on Copy, lists kept web Documents with their address, and finds each link again in the dialog, filled with its Reach", async () => {
    const kept = "4".repeat(64);
    const linkedGuide = { address: guide, reach: "linked", clicks: 1 } as const;
    const notes = { address: "https://example.org/notes", reach: "under" } as const;
    const folder = "D:\\Study\\Guide";
    const { user, stream, start } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      files: [{ name: "Page 4.html", sha256: kept, address: `${guide}page-4.html` }],
      webLinks: [linkedGuide, notes],
    });
    openAnswer = (body) => Response.json({ folder: body.folder, webLinks: [linkedGuide], items: [page(4), page(5)] });
    expect(await screen.findByText("🌐 Page 4.html")).toBeTruthy();
    // (Copy's kept web Documents are listed as they are; only a Page set added is folded.)
    expect(screen.getByText(`${guide}page-4.html`)).toBeTruthy();
    expect(screen.getByText(guide)).toBeTruthy();
    expect(screen.getByText("Linked from this page, 1 click")).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: "Find pages again…" })[0]!);
    expect(screen.getByRole("dialog", { name: "Save pages from a link" })).toBeTruthy();
    expect((screen.getByLabelText("Web link") as HTMLInputElement).value).toBe(guide);
    expect((screen.getByLabelText("Reach") as HTMLSelectElement).value).toBe("linked");
    expect((screen.getByLabelText("Clicks away") as HTMLSelectElement).value).toBe("1");
    expect(requests.filter(({ path }) => path === "/api/crawls")).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Find pages" }));
    expect(requests.find(({ path }) => path === "/api/crawls")?.body).toEqual({
      url: guide,
      maxPages: 50,
      reach: "linked",
      clicks: 1,
    });
    stream().emit(linkedEnded([page(4), page(5)], 1));
    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    await user.type(screen.getByLabelText("Folder for the Page set"), folder);
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await showPages(user);
    expect(screen.getByText("1 page found is already in the list, so it was left out.")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 Page 5.html", true, false]]);
    // The link found again is now the Page set's; the other is still the Copy's.
    expect(screen.queryByText("Linked from this page, 1 click")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Find pages again…" })).toHaveLength(1);
    await user.click(start);
    expect(posted().getAll("keptFileNames")).toEqual(["Page 4.html"]);
    expect(posted().getAll("fetchedItems")).toHaveLength(1);
    expect(
      posted()
        .getAll("webLinks")
        .map((link) => JSON.parse(link as string)),
    ).toEqual([notes, linkedGuide]);
  });

  it("on Copy, keeps a link the dialog was closed on without saving", async () => {
    const { user, find } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
      files: [{ name: "notes.txt", sha256: abc }],
      webLinks: [underGuide],
    });

    await user.click(screen.getByRole("button", { name: "Find pages again…" }));
    await user.click(screen.getByTitle("Close"));
    await find("https://example.org/notes");
    await user.click(screen.getByTitle("Close"));

    expect(screen.getByText(guide)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find pages again…" })).toBeTruthy();
  });

  it("suggests the name from the first page Start would send", async () => {
    const { user, saveFromLink } = renderLinkForm();
    const nameField = () => (screen.getByLabelText("Session name · also the folder name") as HTMLInputElement).value;

    await saveFromLink(
      [page(3, { name: "The water cycle.html" })],
      [
        page(1, {
          id: null,
          name: "gone.html",
          readable: false,
          words: null,
          problem: "The site answered with HTTP status 404.",
        }),
        page(2, { name: "Sign in.html", readable: false, words: 3 }),
        page(3, { name: "The water cycle.html" }),
      ],
    );
    expect(nameField()).toBe("2026-10-24 The water cycle");

    await user.click(screen.getByRole("checkbox", { name: "🌐 Sign in.html" }));
    expect(nameField()).toBe("2026-10-24 Sign in");
    await user.click(screen.getByRole("checkbox", { name: "🌐 Sign in.html" }));
    await user.click(screen.getByRole("checkbox", { name: "🌐 The water cycle.html" }));
    expect(nameField()).toBe("");
  });

  it("counts a Copy's kept Documents whose words are known in the total, and warns when it is large", async () => {
    const { user, drop, saveFromLink } = renderLinkForm({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "",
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
    await saveFromLink([page(1, { words: 10_001 })]);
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
    openAnswer = (body) =>
      Response.json({
        folder: body.folder,
        webLinks: [underGuide],
        items: [page(1, { words: 160_000 }), page(2, { words: 3, readable: false })],
      });
    renderInChinese(
      <NewSessionForm
        home={home}
        today={today}
        prefill={{
          copiedFrom: "Water cycle",
          suggestedName: "Water cycle copy",
          directions: "",
          files: [],
          webLinks: [underGuide],
        }}
      />,
    );
    expect(screen.getByRole("button", { name: "💾 从链接保存网页…" })).toBeTruthy();
    expect(screen.getByText("此地址下的网页")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "重新查找网页…" }));
    const dialog = screen.getByRole("dialog", { name: "从链接保存网页" });
    expect(dialog.textContent).toContain(
      "查找链接的网页，勾选要保留的，然后作为网页集保存到文件夹。保存后它会加入本会话的文档。",
    );
    expect((screen.getByLabelText("网址") as HTMLInputElement).value).toBe(guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(ended("done", [page(1, { words: 160_000 })]));
    await user.click(screen.getByRole("button", { name: "💾 保存到文件夹…" }));
    await user.type(screen.getByLabelText("网页集的文件夹"), "D:\\Study\\Guide");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("📂 Guide")).toBeTruthy();
    await showPages(user, "▸ 显示网页");
    expect(screen.getAllByText("来自网页集 Guide")).toHaveLength(2);
    expect(screen.getByText("这里没有可读的内容；可能需要登录或 JavaScript。")).toBeTruthy();
    expect(screen.getByText("合计 160,000 字")).toBeTruthy();
    expect(screen.getByText("⚠ Claude 可能读不完这么多内容；请取消勾选一些网页。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "重新查找网页…" })).toBeNull();
  });

  it("suggests the dialog's folder beside a Page set added to the form, named after the link's start page", async () => {
    const { user, find, stream } = renderLinkForm();
    browsed = "D:\\Notes\\Water cycle";
    openAnswer = () => Response.json({ folder: browsed, webLinks: [], items: [page(7, { name: "Evaporation.html" })] });
    await user.click(screen.getByRole("button", { name: "📂 Add a Page set…" }));
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
    await find(guide);
    stream().emit(ended("done", [page(1, { name: "Rain.html" })]));

    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    const folderField = screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
    expect(folderField.value).toBe("D:\\Notes\\Rain");
    browsed = "E:\\Keep";
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect(folderField.value).toBe("E:\\Keep\\Rain");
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
      // Folded away at first: how many pages are ticked, their words, and how many can't be used.
      expect(ticks()).toEqual([]);
      expect(screen.getByText("2 of 3 pages ticked · 2,000 words · 1 can't be used")).toBeTruthy();
      expect(screen.getByRole("button", { name: "▸ Show pages" }).getAttribute("aria-expanded")).toBe("false");
      await showPages(user);
      expect(screen.getByRole("button", { name: "▾ Hide pages" }).getAttribute("aria-expanded")).toBe("true");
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
      expect(screen.getByText("1 of 3 pages ticked · 1,500 words · 1 can't be used")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "▾ Hide pages" }));
      expect(ticks()).toEqual([]);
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
      renderInChinese(<NewSessionForm home={home} today={today} />);

      await user.click(screen.getByRole("button", { name: "📂 添加网页集…" }));
      expect(screen.getByRole("button", { name: "添加" })).toBeTruthy();
      expect(screen.getByLabelText("要添加的网页集")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "📂 浏览…" }));

      expect(await screen.findByText("📂 Water cycle")).toBeTruthy();
      expect(screen.getByText("已勾选 2 个，共 3 个网页 · 2,000 字 · 1 个无法使用")).toBeTruthy();
      await showPages(user, "▸ 显示网页");
      expect(screen.getByRole("button", { name: "▾ 收起网页" })).toBeTruthy();
      expect(screen.getAllByText("来自网页集 Water cycle")).toHaveLength(2);
    });
  });
});

describe("the new-Session form in Chinese", () => {
  it("shows its labels, the name rules and the file problems in Chinese", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderInChinese(<NewSessionForm home={home} today={today} />);
    const nameInput = screen.getByLabelText("会话名称 · 也是文件夹名称") as HTMLInputElement;
    expect(screen.getByText("把文档拖到这里")).toBeTruthy();
    expect((screen.getByLabelText(/^学习方向/) as HTMLTextAreaElement).maxLength).toBe(2000);
    expect(screen.getByText("开始后，名称和文档都将锁定。")).toBeTruthy();
    expect((screen.getByRole("button", { name: "📘 从学习开始" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "🔥 从考问开始" }) as HTMLButtonElement).disabled).toBe(true);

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
