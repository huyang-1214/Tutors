// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Language, Settings, SettingsChange } from "../../../shared/schemas";
import { ApiError } from "../api";
import { LanguageProvider } from "../language";
import { SettingsPage } from "./SettingsPage";

afterEach(cleanup);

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
