// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../language";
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

describe("the new-Session form in Chinese", () => {
  it("shows its labels, the name rules and the file problems in Chinese", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(
      <LanguageProvider initial="zh">
        <NewSessionForm mode="grill" home={home} today={today} />
      </LanguageProvider>,
    );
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
