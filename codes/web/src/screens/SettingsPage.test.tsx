// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Language, Settings, SettingsChange } from "../../../shared/schemas";
import { ApiError } from "../api";
import { LanguageProvider } from "../language";
import { renderInChinese } from "../renderInChinese";
import { SettingsPage } from "./SettingsPage";

// The Settings API as the Quiz length row uses it: GET answers the Settings, with `quizLength` saved; PUT answers
// `putReply` for the change, by default the change saved. `puts` lists each PUT's body.
let quizLength = 4;
let putReply: (change: SettingsChange) => Promise<Response>;
let puts: unknown[] = [];
beforeEach(() => {
  quizLength = 4;
  puts = [];
  putReply = async (change) => {
    quizLength = change.quizLength ?? quizLength;
    return Response.json({ language: "en", quizLength });
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== "/api/settings") return Response.json({ error: "Not found." }, { status: 404 });
      if (init?.method !== "PUT") return Response.json({ language: "en", quizLength });
      const change = JSON.parse(String(init.body)) as SettingsChange;
      puts.push(change);
      return putReply(change);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// `reply` answers each Language save: the saved Settings, or a refusal.
function renderPage(
  initial: Language,
  reply: (change: SettingsChange) => Settings = (change) => ({ language: initial, quizLength: 4, ...change }),
) {
  const saved: SettingsChange[] = [];
  const save = vi.fn(async (change: SettingsChange) => {
    saved.push(change);
    return reply(change);
  });
  render(
    <LanguageProvider initial={initial} save={save}>
      <SettingsPage />
    </LanguageProvider>,
  );
  return { user: userEvent.setup(), saved };
}

const pressed = (name: string): string | null => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("the Settings page", () => {
  it("shows the current Language pressed, in that Language, with each Language named in its own", () => {
    renderPage("zh");

    screen.getByRole("heading", { name: "设置" });
    screen.getByRole("group", { name: "语言" });
    expect(pressed("中文")).toBe("true");
    expect(pressed("English")).toBe("false");
  });

  it("saves a choice and re-renders in that Language at once", async () => {
    const { user, saved } = renderPage("en");
    screen.getByRole("heading", { name: "Settings" });
    expect(pressed("English")).toBe("true");

    await user.click(screen.getByRole("button", { name: "中文" }));

    expect(saved).toEqual([{ language: "zh" }]);
    screen.getByRole("heading", { name: "设置" });
    expect(pressed("中文")).toBe("true");
    expect(pressed("English")).toBe("false");
    expect(document.documentElement.lang).toBe("zh-CN");

    await user.click(screen.getByRole("button", { name: "English" }));

    expect(saved).toEqual([{ language: "zh" }, { language: "en" }]);
    screen.getByRole("heading", { name: "Settings" });
    expect(document.documentElement.lang).toBe("en");
  });

  it("saves nothing when the current Language is chosen again", async () => {
    const { user, saved } = renderPage("en");

    await user.click(screen.getByRole("button", { name: "English" }));

    expect(saved).toEqual([]);
  });

  it("shows a failed save's problem and keeps the old choice", async () => {
    const { user } = renderPage("en", () => {
      throw new ApiError("Invalid request.");
    });

    await user.click(screen.getByRole("button", { name: "中文" }));

    expect(screen.getByText("Invalid request.").className).toBe("problem");
    screen.getByRole("heading", { name: "Settings" });
    expect(pressed("English")).toBe("true");
    expect(pressed("中文")).toBe("false");
  });
});

describe("the Quiz length row", () => {
  const select = (name = "Questions per quiz") => screen.getByRole<HTMLSelectElement>("combobox", { name });

  it("shows the saved Quiz length, chosen from 1 to 8, with its help", async () => {
    quizLength = 6;
    renderPage("en");

    expect((await screen.findByRole<HTMLSelectElement>("option", { name: "6", selected: true })).value).toBe("6");
    expect([...select().options].map(({ value }) => value)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    screen.getByText(
      "How many questions each new quiz has. Quizzes already written keep theirs until you regenerate the lesson.",
    );
  });

  it("saves a choice at once, disabled while it saves", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "4", selected: true });
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    putReply = async (change) => {
      await answered;
      quizLength = change.quizLength ?? quizLength;
      return Response.json({ language: "en", quizLength });
    };

    const choosing = user.selectOptions(select(), "3");
    await vi.waitFor(() => expect(select().disabled).toBe(true));
    answer();
    await choosing;

    expect(puts).toEqual([{ quizLength: 3 }]);
    await vi.waitFor(() => expect(select().disabled).toBe(false));
    expect(select().value).toBe("3");
  });

  it("shows a failed save's problem and keeps the old value", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "4", selected: true });
    putReply = async () => Response.json({ error: "Invalid request." }, { status: 400 });

    await user.selectOptions(select(), "7");

    expect((await screen.findByText("Invalid request.")).className).toBe("problem");
    expect(select().value).toBe("4");
    expect(select().disabled).toBe(false);
  });

  it("isn't shown when the Settings can't be loaded, which the page says", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage("en");

    expect((await screen.findByText("The server didn't respond.")).className).toBe("problem");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("is in Chinese with 中文 chosen", async () => {
    renderInChinese(<SettingsPage />);

    await screen.findByRole("option", { name: "4", selected: true });
    select("每次测验的题数");
    screen.getByText("每个新测验的题数。已经写好的测验保持原样，直到你重新生成那节课。");
  });
});
