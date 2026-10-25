// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Note, Session, SessionCommand, SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
import { NotesForClaude, type NoteDraft } from "./NotesForClaude";

afterEach(cleanup);

const sessionWith = (notes: Note[]): Session => ({
  id: "Water cycle",
  title: "Water cycle",
  createdAt: "2026-10-24T10:00:00.000Z",
  updatedAt: "2026-10-24T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "",
  files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
  ideas: [
    { id: "i1", title: "Evaporation", description: "", sources: [] },
    { id: "i2", title: "Rain", description: "", sources: [] },
  ],
  glossary: [],
  notes,
});

const note = (id: string, text: string, ideaId?: string): Note => ({
  id,
  text,
  ...(ideaId === undefined ? {} : { ideaId }),
  createdAt: "2026-10-24T10:00:00.000Z",
});

// The panel with its own draft state, as the Learn screen holds it; `reply` is what the server answers.
function renderNotes(
  notes: Note[],
  {
    busy = null,
    firstIdeaId,
    initialDraft = null,
    reply = {} as SessionView | null,
  }: {
    busy?: SessionView["busy"];
    firstIdeaId?: string;
    initialDraft?: NoteDraft | null;
    reply?: SessionView | null;
  } = {},
) {
  const sent: SessionCommand[] = [];
  function Panel() {
    const [draft, setDraft] = useState<NoteDraft | null>(initialDraft);
    return (
      <NotesForClaude
        session={sessionWith(notes)}
        busy={busy}
        send={async (command) => {
          sent.push(command);
          return reply;
        }}
        draft={draft}
        onDraft={setDraft}
        firstIdeaId={firstIdeaId}
      />
    );
  }
  render(<Panel />);
  return { user: userEvent.setup(), sent };
}

describe("Notes for Claude", () => {
  it("says there are none yet, with what notes do", () => {
    renderNotes([]);

    expect(screen.getByText("No notes yet.")).toBeTruthy();
    expect(
      screen.getByText(
        "Corrections Claude follows in every lesson and answer from now on. ↻ Regenerate a lesson to apply them to it.",
      ),
    ).toBeTruthy();
  });

  it("lists each note with what it applies to", () => {
    renderNotes([note("n1", "Slide 7 says 0.3."), note("n2", "Use rivers.", "i2")]);

    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["Slide 7 says 0.3.All lessons✎🗑", "Use rivers.Only: Rain✎🗑"]);
  });

  it("adds a note pinned to an idea, offering the open Lesson's idea first", async () => {
    const { user, sent } = renderNotes([], { firstIdeaId: "i2" });

    await user.click(screen.getByRole("button", { name: "＋ Add" }));
    const options = [...(screen.getByRole("combobox") as HTMLSelectElement).options].map(
      ({ textContent }) => textContent,
    );
    expect(options).toEqual(["All lessons", "Only: Rain", "Only: Evaporation"]);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).maxLength).toBe(2000);
    await user.type(screen.getByRole("textbox"), "Use rivers.");
    await user.selectOptions(screen.getByRole("combobox"), "Only: Rain");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(sent).toEqual([{ type: "addNote", text: "Use rivers.", ideaId: "i2" }]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("edits a note in place and deletes another without asking", async () => {
    const { user, sent } = renderNotes([note("n1", "Slide 7 says 0.3.", "i1"), note("n2", "Delete me.")]);

    const [first, second] = screen.getAllByRole("listitem");
    await user.click(within(first!).getByRole("button", { name: "✎" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Slide 7 says 0.3.");
    await user.selectOptions(screen.getByRole("combobox"), "All lessons");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(within(second!).getByRole("button", { name: "🗑" }));

    expect(sent).toEqual([
      { type: "editNote", noteId: "n1", text: "Slide 7 says 0.3." },
      { type: "deleteNote", noteId: "n2" },
    ]);
  });

  it("opens prefilled from a draft the page starts, as “📌 Add as note” does", () => {
    renderNotes([], { initialDraft: { text: "Vapour is water as a gas." } });

    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Vapour is water as a gas.");
  });

  it("keeps the editor open when the server refuses the note", async () => {
    const { user } = renderNotes([], { reply: null });

    await user.click(screen.getByRole("button", { name: "＋ Add" }));
    await user.type(screen.getByRole("textbox"), "A note.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("A note.");
  });

  it("is in Chinese with 中文 selected, the editor included", async () => {
    render(
      <LanguageProvider initial="zh">
        <NotesForClaude
          session={sessionWith([note("n1", "第 7 张幻灯片写的是 0.3。"), note("n2", "多讲河流。", "i2")])}
          busy={null}
          send={async () => null}
          draft={{ text: "" }}
          onDraft={() => {}}
          firstIdeaId="i1"
        />
      </LanguageProvider>,
    );

    expect(screen.getByRole("heading", { name: "给 Claude 的备注" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 添加" })).toBeTruthy();
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["第 7 张幻灯片写的是 0.3。所有课✎🗑", "多讲河流。仅限：Rain✎🗑"]);
    expect(screen.getAllByTitle("编辑这条备注")).toHaveLength(2);
    expect(screen.getAllByTitle("删除这条备注")).toHaveLength(2);
    expect(screen.getByRole("textbox", { name: "给 Claude 的备注" })).toBeTruthy();
    const options = [...(screen.getByRole("combobox", { name: /^适用于/ }) as HTMLSelectElement).options].map(
      ({ textContent }) => textContent,
    );
    expect(options).toEqual(["所有课", "仅限：Evaporation", "仅限：Rain"]);
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });

  it("says in Chinese that there are no notes yet", () => {
    render(
      <LanguageProvider initial="zh">
        <NotesForClaude session={sessionWith([])} busy={null} send={async () => null} draft={null} onDraft={() => {}} />
      </LanguageProvider>,
    );

    expect(screen.getByText("还没有备注。")).toBeTruthy();
  });

  it("can't save, edit or delete while Claude is busy", () => {
    renderNotes([note("n1", "A note.")], {
      busy: { command: { type: "openLesson" }, message: "Writing your lesson…" },
      initialDraft: { text: "Draft." },
    });

    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "✎" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "🗑" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
