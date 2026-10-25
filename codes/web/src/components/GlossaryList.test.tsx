// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { SessionCommand, SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
import { GlossaryList } from "./GlossaryList";

afterEach(cleanup);

const glossary = [
  { term: "Vapour", definition: "Water as a gas." },
  { term: "Cloud", definition: "Water drops in the air." },
];

// `reached` says whether each command gets to the server; the view sent back is never looked into.
function renderGlossary(reached = true) {
  const sent: SessionCommand[] = [];
  const send = async (command: SessionCommand) => {
    sent.push(command);
    return reached ? ({} as SessionView) : null;
  };
  render(<GlossaryList glossary={glossary} editable={{ busy: false, send }} />);
  return { user: userEvent.setup(), sent };
}

describe("the editable glossary", () => {
  it("says there are no terms yet when it is empty", () => {
    render(<GlossaryList glossary={[]} editable={{ busy: false, send: async () => null }} />);

    expect(screen.getByText("No terms yet. Claude adds them as jargon comes up.")).toBeTruthy();
  });

  it("edits a term and its definition, with Save disabled while either is blank", async () => {
    const { user, sent } = renderGlossary();

    await user.click(screen.getAllByTitle("Edit this term")[0]!);
    const term = screen.getByLabelText("Term");
    await user.clear(term);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(term, "Water vapour");
    await user.type(screen.getByLabelText("Definition"), " Invisible.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(sent).toEqual([
      { type: "editGlossaryTerm", term: "Vapour", newTerm: "Water vapour", definition: "Water as a gas. Invisible." },
    ]);
    expect(screen.queryByLabelText("Term")).toBeNull();
  });

  it("keeps the edit open when the server refuses it or doesn't respond", async () => {
    const { user } = renderGlossary(false);

    await user.click(screen.getAllByTitle("Edit this term")[0]!);
    await user.type(screen.getByLabelText("Term"), "!");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect((screen.getByLabelText("Term") as HTMLInputElement).value).toBe("Vapour!");
  });

  it("deletes a term without asking first", async () => {
    const { user, sent } = renderGlossary();

    await user.click(screen.getAllByTitle("Delete this term")[1]!);

    expect(sent).toEqual([{ type: "deleteGlossaryTerm", term: "Cloud" }]);
  });

  it("cancels an edit without sending it", async () => {
    const { user, sent } = renderGlossary();

    await user.click(screen.getAllByTitle("Edit this term")[0]!);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(sent).toEqual([]);
    expect(screen.queryByLabelText("Term")).toBeNull();
  });
});

describe("the glossary in Chinese", () => {
  it("shows its buttons and editor in Chinese", async () => {
    render(
      <LanguageProvider initial="zh">
        <GlossaryList glossary={glossary} editable={{ busy: false, send: async () => null }} />
      </LanguageProvider>,
    );
    const user = userEvent.setup();

    expect(screen.getAllByRole("button", { name: "🗑" })[0]?.title).toBe("删除这个术语");
    await user.click(screen.getAllByRole("button", { name: "✎" })[0]!);

    expect(screen.getByLabelText("术语")).toBeTruthy();
    expect(screen.getByLabelText("释义")).toBeTruthy();
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });
});
