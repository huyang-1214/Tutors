// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Effort,
  Language,
  ModelList,
  QuestionFormat,
  Settings,
  SettingsChange,
  TextSize,
} from "../../../shared/schemas";
import { ApiError } from "../api";
import { LanguageProvider } from "../language";
import { renderInChinese } from "../renderInChinese";
import { SettingsPage } from "./SettingsPage";

// The Settings API as the Text size, Quiz length, Grill question formats, Model and Effort rows use it: GET answers the
// Settings, with `textSize`, `quizLength`, `grillFormats`, `model`, `effort` and `modelList` saved. `model` and
// `effort` are what the server answers as resolved, so each test sets them as the server would give them. PUT answers
// `putReply` for the change, by default the change saved as it was sent. `puts` lists each PUT's body. POST
// /api/settings/models ("Update models") answers `postReply`, by default `offeredList` saved as the Model list with
// its default row at High; `posts` counts them.
// The built-in Model list: Opus 5.5 at High only.
const builtInList: ModelList = {
  updatedAt: null,
  models: [
    {
      value: "claude-opus-5-5",
      displayName: "Opus 5.5",
      description: "Claude Opus 5.5",
      supportsEffort: true,
      supportedEffortLevels: ["high"],
    },
  ],
};
let textSize: TextSize = "normal";
let quizLength = 4;
let grillFormats: QuestionFormat[] = ["open"];
let model = "claude-opus-5-5";
let effort: Effort | undefined = "high";
let modelList: ModelList = builtInList;
let putReply: (change: SettingsChange) => Promise<Response>;
let puts: unknown[] = [];
let postReply: () => Promise<Response>;
let posts = 0;
// What "Update models" finds the login offers, updated at noon UTC on 21 November 2026: the default alias, Opus 5.5
// with every Effort, and Fable 5.2 (low and max).
const offeredList: ModelList = {
  updatedAt: "2026-11-21T12:00:00.000Z",
  models: [
    {
      value: "default",
      displayName: "Default (recommended)",
      description: "Opus 5.5 for most work",
      resolvedModel: "claude-opus-5-5",
      supportsEffort: true,
      supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      value: "claude-fable-5-2",
      displayName: "Fable 5.2",
      description: "Stories",
      supportsEffort: true,
      supportedEffortLevels: ["low", "max"],
    },
  ],
};
const savedSettings = (): Settings => ({
  language: "en",
  quizLength,
  grillFormats,
  textSize,
  model,
  ...(effort === undefined ? {} : { effort }),
  modelList,
});
beforeEach(() => {
  textSize = "normal";
  quizLength = 4;
  grillFormats = ["open"];
  model = "claude-opus-5-5";
  effort = "high";
  modelList = builtInList;
  puts = [];
  posts = 0;
  postReply = async () => {
    modelList = offeredList;
    model = "default";
    effort = "high";
    return Response.json(savedSettings());
  };
  putReply = async (change) => {
    textSize = change.textSize ?? textSize;
    quizLength = change.quizLength ?? quizLength;
    grillFormats = change.grillFormats ?? grillFormats;
    model = change.model ?? model;
    effort = change.effort ?? effort;
    return Response.json(savedSettings());
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/settings/models" && init?.method === "POST") {
        posts += 1;
        return postReply();
      }
      if (path !== "/api/settings") return Response.json({ error: "Not found." }, { status: 404 });
      if (init?.method !== "PUT") return Response.json(savedSettings());
      const change = JSON.parse(String(init.body)) as SettingsChange;
      puts.push(change);
      return putReply(change);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.fontSize = "";
  localStorage.clear();
});

// `reply` answers each Language save: the saved Settings, or a refusal.
function renderPage(
  initial: Language,
  reply: (change: SettingsChange) => Settings = (change) => ({ ...savedSettings(), language: initial, ...change }),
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
const select = (name = "Questions per quiz") => screen.getByRole<HTMLSelectElement>("combobox", { name });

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

describe("the Text size row", () => {
  const sizes = ["Small", "Normal", "Large", "Extra large"];
  const help = "How large the app's text is. Your browser's zoom (Ctrl + / Ctrl −) makes everything larger instead.";

  it("shows the saved Text size pressed under the Language, before the Quiz length, with its help", async () => {
    textSize = "large";
    renderPage("en");

    const group = await screen.findByRole("group", { name: "Text size" });
    expect(sizes.map(pressed)).toEqual(["false", "false", "true", "false"]);
    expect(screen.getByRole("group", { name: "Language" }).compareDocumentPosition(group)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(group.compareDocumentPosition(select())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    screen.getByText(help);
  });

  it("saves a choice and shows the app's text at that size at once, keeping a copy in the browser", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Text size" });

    await user.click(screen.getByRole("button", { name: "Extra large" }));

    expect(puts).toEqual([{ textSize: "extraLarge" }]);
    await vi.waitFor(() => expect(pressed("Extra large")).toBe("true"));
    expect(pressed("Normal")).toBe("false");
    expect(document.documentElement.style.fontSize).toBe("130%");
    expect(localStorage.getItem("grill-tutor-text-size")).toBe("extraLarge");

    await user.click(screen.getByRole("button", { name: "Normal" }));

    await vi.waitFor(() => expect(pressed("Normal")).toBe("true"));
    expect(document.documentElement.style.fontSize).toBe("");
    expect(localStorage.getItem("grill-tutor-text-size")).toBe("normal");
  });

  it("saves nothing when the current size is chosen again", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Text size" });

    await user.click(screen.getByRole("button", { name: "Normal" }));

    expect(puts).toEqual([]);
  });

  it("shows a failed save's problem and keeps the old size", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Text size" });
    putReply = async () => Response.json({ error: "Invalid request." }, { status: 400 });

    await user.click(screen.getByRole("button", { name: "Small" }));

    expect((await screen.findByText("Invalid request.")).className).toBe("problem");
    expect(pressed("Normal")).toBe("true");
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("is in Chinese with 中文 chosen", async () => {
    renderInChinese(<SettingsPage />);

    await screen.findByRole("group", { name: "文字大小" });
    expect(["小", "标准", "大", "特大"].map(pressed)).toEqual(["false", "true", "false", "false"]);
    screen.getByText("应用里文字的大小。浏览器的缩放（Ctrl + / Ctrl −）则会放大所有内容。");
  });
});

describe("the Quiz length row", () => {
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
      return Response.json(savedSettings());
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
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("group", { name: "Text size" })).toBeNull();
  });

  it("is in Chinese with 中文 chosen", async () => {
    renderInChinese(<SettingsPage />);

    await screen.findByRole("option", { name: "4", selected: true });
    select("每次测验的题数");
    screen.getByText("每个新测验的题数。已经写好的测验保持原样，直到你重新生成那节课。");
  });
});

describe("the Grill question formats row", () => {
  const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
  const ticks = () => ["Open answer", "Single choice", "Multiple choice"].map((name) => box(name).checked);
  const help =
    "Choice questions are checked instantly. At Apply and Grill level they're multiple choice or open answer, so guesses rarely count.";
  const singleOnlyHelp = "Choice questions are checked instantly. With single choice only, a lucky guess can count.";

  it("shows the saved formats ticked under the Quiz length, with its help", async () => {
    grillFormats = ["open", "multiple"];
    renderPage("en");

    const group = await screen.findByRole("group", { name: "Grill question formats" });
    expect(ticks()).toEqual([true, false, true]);
    expect([box("Open answer"), box("Single choice"), box("Multiple choice")].some(({ disabled }) => disabled)).toBe(
      false,
    );
    expect(select("Questions per quiz").compareDocumentPosition(group)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    screen.getByText(help);
    expect(screen.queryByText(singleOnlyHelp)).toBeNull();
  });

  it("keeps the last ticked format ticked: its box is disabled", async () => {
    renderPage("en");

    await screen.findByRole("group", { name: "Grill question formats" });
    expect(ticks()).toEqual([true, false, false]);
    expect(box("Open answer").disabled).toBe(true);
    expect(box("Single choice").disabled).toBe(false);
    expect(box("Multiple choice").disabled).toBe(false);
  });

  it("saves a tick at once, every box disabled while it saves", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Grill question formats" });
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    putReply = async (change) => {
      await answered;
      grillFormats = change.grillFormats ?? grillFormats;
      return Response.json(savedSettings());
    };

    const ticking = user.click(box("Multiple choice"));
    await vi.waitFor(() => expect(box("Multiple choice").disabled).toBe(true));
    expect(box("Single choice").disabled).toBe(true);
    expect(select().disabled).toBe(true);
    answer();
    await ticking;

    expect(puts).toEqual([{ grillFormats: ["open", "multiple"] }]);
    await vi.waitFor(() => expect(box("Open answer").disabled).toBe(false));
    expect(ticks()).toEqual([true, false, true]);
  });

  it("saves an untick, and warns about guesses after the first sentence once only Single choice is left", async () => {
    grillFormats = ["open", "single"];
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Grill question formats" });

    await user.click(box("Open answer"));

    await vi.waitFor(() => expect(ticks()).toEqual([false, true, false]));
    expect(puts).toEqual([{ grillFormats: ["single"] }]);
    expect(box("Single choice").disabled).toBe(true);
    screen.getByText(singleOnlyHelp);
    expect(screen.queryByText(help)).toBeNull();
  });

  it("shows a failed save's problem and keeps the old formats", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("group", { name: "Grill question formats" });
    putReply = async () => Response.json({ error: "Invalid request." }, { status: 400 });

    await user.click(box("Single choice"));

    expect((await screen.findByText("Invalid request.")).className).toBe("problem");
    expect(ticks()).toEqual([true, false, false]);
    expect(box("Single choice").disabled).toBe(false);
  });

  it("is in Chinese with 中文 chosen, its warning too", async () => {
    const user = userEvent.setup();
    renderInChinese(<SettingsPage />);

    await screen.findByRole("group", { name: "考问题型" });
    expect(box("开放回答").checked).toBe(true);
    box("单选");
    box("多选");
    screen.getByText("选择题会立即判分。在应用级和考问级，题目是多选题或开放回答，所以靠猜很难算对。");

    await user.click(box("单选"));
    await vi.waitFor(() => expect(box("开放回答").disabled).toBe(false));
    await user.click(box("开放回答"));

    await screen.findByText("选择题会立即判分。只选单选题时，碰巧猜对也会算对。");
  });
});

describe("the Model and Effort rows", () => {
  // A saved Model list: an alias default row, Sonnet 5.5 (low to high), Fable 5.2 (low and max) and Haiku 5 without
  // effort.
  const savedList: ModelList = {
    updatedAt: "2026-11-20T09:30:00.000Z",
    models: [
      {
        value: "default",
        displayName: "Default (recommended)",
        description: "Opus 5.5 for most work",
        resolvedModel: "claude-opus-5-5",
        supportsEffort: true,
        supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
      },
      {
        value: "claude-sonnet-5-5",
        displayName: "Sonnet 5.5",
        description: "Fast",
        resolvedModel: "claude-sonnet-5-5",
        supportsEffort: true,
        supportedEffortLevels: ["low", "medium", "high"],
      },
      {
        value: "claude-fable-5-2",
        displayName: "Fable 5.2",
        description: "Stories",
        supportsEffort: true,
        supportedEffortLevels: ["low", "max"],
      },
      {
        value: "claude-haiku-5",
        displayName: "Haiku 5",
        description: "Quickest",
        supportsEffort: false,
        supportedEffortLevels: [],
      },
    ],
  };
  const hint = "Press Update models to see every model your login offers";
  const chineseHint = "按“更新模型”即可看到你的 Claude 登录提供的所有模型";
  const modelSelect = () => select("Model");
  const effortSelect = () => select("Effort");
  const optionsOf = (element: HTMLSelectElement) => [...element.options].map(({ textContent }) => textContent);
  const shownOption = (element: HTMLSelectElement) => element.selectedOptions[0]?.textContent;

  it("shows Opus 5.5 at High from the built-in list, after the Grill question formats, with the hint to update", async () => {
    renderPage("en");

    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    expect(optionsOf(modelSelect())).toEqual(["Opus 5.5"]);
    expect(optionsOf(effortSelect())).toEqual(["High"]);
    expect(shownOption(effortSelect())).toBe("High");
    expect(screen.getByRole("group", { name: "Grill question formats" }).compareDocumentPosition(modelSelect())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(modelSelect().compareDocumentPosition(effortSelect())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    screen.getByText(hint);
  });

  it("lists the saved Model list by display name, an alias with the model it points to, with no hint", async () => {
    modelList = savedList;
    model = "claude-sonnet-5-5";
    effort = "medium";
    renderPage("en");

    await screen.findByRole("option", { name: "Sonnet 5.5", selected: true });
    expect(optionsOf(modelSelect())).toEqual([
      "Default (recommended) · claude-opus-5-5",
      "Sonnet 5.5",
      "Fable 5.2",
      "Haiku 5",
    ]);
    expect(optionsOf(effortSelect())).toEqual(["Low", "Medium", "High"]);
    expect(shownOption(effortSelect())).toBe("Medium");
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("saves a Model at once, disabled while it saves, and shows the Effort the server gives it", async () => {
    modelList = savedList;
    model = "default";
    effort = "xhigh";
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Default (recommended) · claude-opus-5-5", selected: true });
    expect(shownOption(effortSelect())).toBe("Extra high");
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    putReply = async () => {
      await answered;
      model = "claude-sonnet-5-5";
      // The server saves the Effort the fallback gives: Sonnet lacks Extra high, so High.
      effort = "high";
      return Response.json(savedSettings());
    };

    const choosing = user.selectOptions(modelSelect(), "Sonnet 5.5");
    await vi.waitFor(() => expect(modelSelect().disabled).toBe(true));
    expect(effortSelect().disabled).toBe(true);
    answer();
    await choosing;

    expect(puts).toEqual([{ model: "claude-sonnet-5-5" }]);
    await vi.waitFor(() => expect(modelSelect().disabled).toBe(false));
    expect(shownOption(modelSelect())).toBe("Sonnet 5.5");
    expect(optionsOf(effortSelect())).toEqual(["Low", "Medium", "High"]);
    expect(shownOption(effortSelect())).toBe("High");
  });

  it("saves an Effort at once", async () => {
    modelList = savedList;
    model = "default";
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "High", selected: true });

    await user.selectOptions(effortSelect(), "Max");

    expect(puts).toEqual([{ effort: "max" }]);
    await vi.waitFor(() => expect(shownOption(effortSelect())).toBe("Max"));
  });

  it("hides the Effort row for a Model without effort", async () => {
    modelList = savedList;
    model = "claude-haiku-5";
    effort = undefined;
    renderPage("en");

    await screen.findByRole("option", { name: "Haiku 5", selected: true });
    expect(screen.queryByRole("combobox", { name: "Effort" })).toBeNull();
  });

  it("shows the Model's own default when it offers neither the saved Effort nor High", async () => {
    modelList = savedList;
    model = "claude-fable-5-2";
    // Fable 5.2 offers neither Medium nor High, so the server answers no Effort.
    effort = undefined;
    const { user } = renderPage("en");

    await screen.findByRole("option", { name: "Fable 5.2", selected: true });
    expect(optionsOf(effortSelect())).toEqual(["Model default", "Low", "Max"]);
    expect(shownOption(effortSelect())).toBe("Model default");

    await user.selectOptions(effortSelect(), "Low");

    expect(puts).toEqual([{ effort: "low" }]);
    await vi.waitFor(() => expect(optionsOf(effortSelect())).toEqual(["Low", "Max"]));
  });

  it("shows a failed save's problem and keeps the old Model", async () => {
    modelList = savedList;
    model = "default";
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Default (recommended) · claude-opus-5-5", selected: true });
    putReply = async () => Response.json({ error: "Invalid request." }, { status: 400 });

    await user.selectOptions(modelSelect(), "Haiku 5");

    expect((await screen.findByText("Invalid request.")).className).toBe("problem");
    expect(shownOption(modelSelect())).toBe("Default (recommended) · claude-opus-5-5");
    expect(shownOption(effortSelect())).toBe("High");
    expect(modelSelect().disabled).toBe(false);
  });

  it("is in Chinese with 中文 chosen", async () => {
    renderInChinese(<SettingsPage />);

    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    select("模型");
    expect(optionsOf(select("努力程度"))).toEqual(["高"]);
    screen.getByText(chineseHint);
    cleanup();

    modelList = savedList;
    model = "claude-fable-5-2";
    // Fable 5.2 offers neither Medium nor High, so the server answers no Effort.
    effort = undefined;
    renderInChinese(<SettingsPage />);
    await screen.findByRole("option", { name: "Fable 5.2", selected: true });
    expect(optionsOf(select("努力程度"))).toEqual(["模型默认", "低", "最高"]);
    expect(screen.queryByText(chineseHint)).toBeNull();
  });
});

describe("the Update models button", () => {
  const button = () => screen.getByRole<HTMLButtonElement>("button", { name: "Update models" });
  const optionsOf = (element: HTMLSelectElement) => [...element.options].map(({ textContent }) => textContent);
  const hint = "Press Update models to see every model your login offers";

  it("sits under the Model rows with the hint to press it while the list is the built-in one", async () => {
    renderPage("en");

    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    expect(select("Model").compareDocumentPosition(button())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(button().disabled).toBe(false);
    screen.getByText(hint);
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it("fetches the Model list, disabled while it runs, then offers its models with when it was updated", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    postReply = async () => {
      await answered;
      modelList = offeredList;
      model = "default";
      return Response.json(savedSettings());
    };

    const pressing = user.click(button());
    await vi.waitFor(() => expect(button().disabled).toBe(true));
    expect(select("Model").disabled).toBe(true);
    answer();
    await pressing;

    expect(posts).toBe(1);
    await vi.waitFor(() => expect(button().disabled).toBe(false));
    expect(optionsOf(select("Model"))).toEqual(["Default (recommended) · claude-opus-5-5", "Fable 5.2"]);
    expect(select("Model").selectedOptions[0]?.textContent).toBe("Default (recommended) · claude-opus-5-5");
    expect(optionsOf(select("Effort"))).toEqual(["Low", "Medium", "High", "Extra high", "Max"]);
    screen.getByText("Last updated 2026-11-21");
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("shows the notice when the saved Model is no longer offered", async () => {
    model = "claude-opus-5-5";
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    postReply = async () => {
      modelList = offeredList;
      model = "default";
      return Response.json({ ...savedSettings(), notice: { from: "Opus 5.5", to: "Default (recommended)" } });
    };

    await user.click(button());

    await screen.findByText("Opus 5.5 is no longer offered, so the Model is now Default (recommended).");
    expect(select("Model").selectedOptions[0]?.textContent).toBe("Default (recommended) · claude-opus-5-5");
  });

  it("shows why a failed update failed and keeps the list it had", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    postReply = async () => Response.json({ error: "Claude Code process exited with code 1" }, { status: 502 });

    await user.click(button());

    expect((await screen.findByText("Couldn't update models: Claude Code process exited with code 1")).className).toBe(
      "problem",
    );
    expect(optionsOf(select("Model"))).toEqual(["Opus 5.5"]);
    screen.getByText(hint);
    expect(button().disabled).toBe(false);
  });

  it("clears the error once an update succeeds", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    postReply = async () => Response.json({ error: "No network." }, { status: 502 });
    await user.click(button());
    await screen.findByText("Couldn't update models: No network.");
    postReply = async () => {
      modelList = offeredList;
      model = "default";
      return Response.json(savedSettings());
    };

    await user.click(button());

    await screen.findByText("Last updated 2026-11-21");
    expect(screen.queryByText(/Couldn't update models/)).toBeNull();
  });

  it("says the server didn't answer when no answer came", async () => {
    const { user } = renderPage("en");
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    postReply = async () => {
      throw new TypeError("Failed to fetch");
    };

    await user.click(button());

    await screen.findByText("Couldn't update models: The server didn't respond.");
  });

  it("is in Chinese with 中文 chosen: the button, the last-updated line, the notice and the error", async () => {
    model = "claude-opus-5-5";
    const user = userEvent.setup();
    renderInChinese(<SettingsPage />);
    await screen.findByRole("option", { name: "Opus 5.5", selected: true });
    postReply = async () => Response.json({ error: "No network." }, { status: 502 });

    await user.click(screen.getByRole("button", { name: "更新模型" }));

    await screen.findByText("无法更新模型：No network.");
    postReply = async () => {
      modelList = offeredList;
      model = "default";
      return Response.json({ ...savedSettings(), notice: { from: "Opus 5.5", to: "Default (recommended)" } });
    };

    await user.click(screen.getByRole("button", { name: "更新模型" }));

    await screen.findByText("上次更新：2026-11-21");
    screen.getByText("你的登录不再提供 Opus 5.5，模型已换成 Default (recommended)。");
    expect(screen.queryByText(/无法更新模型/)).toBeNull();
  });
});
