// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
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
  render(<NewSessionForm home={home} today={today} />);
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
    await drop(new File(["x"], "slides.pptx", { type: "" }));
    await user.click(screen.getByRole("button", { name: "remove" }));

    expect(screen.getByText("copy.md has the same content as notes.txt, so it was left out.")).toBeTruthy();
    expect(screen.getByText("slides.pptx: only PDF, TXT and MD files are supported")).toBeTruthy();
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
