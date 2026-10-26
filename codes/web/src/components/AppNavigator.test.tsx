// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderInChinese } from "../renderInChinese";
import { AppNavigator } from "./AppNavigator";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
});

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("the left bar", () => {
  it("opens Settings, marked active there, and the Mode buttons lead on from it", async () => {
    history.replaceState(null, "", "/grill");
    render(<AppNavigator />);
    const user = userEvent.setup();

    await user.click(button("⚙️ Settings"));

    expect(location.pathname).toBe("/settings");
    expect(button("⚙️ Settings").className).toBe("nav-button active");
    expect(button("📘 Learn").className).toBe("nav-button");
    expect(button("🔥 Grill").className).toBe("nav-button");
    await user.click(button("🔥 Grill"));
    expect(location.pathname).toBe("/grill");
    expect(button("⚙️ Settings").className).toBe("nav-button");
  });

  it("opens the Welcome page from Home and from the title, with no Mode active there", async () => {
    history.replaceState(null, "", "/sessions/Tides/grill");
    render(<AppNavigator />);
    const user = userEvent.setup();

    await user.click(button("🏠 Home"));
    expect(location.pathname).toBe("/");
    expect(button("🏠 Home").className).toBe("nav-button active");
    expect(button("📘 Learn").className).toBe("nav-button");
    expect(button("🔥 Grill").className).toBe("nav-button");

    await user.click(button("🔥 Grill"));
    expect(button("🏠 Home").className).toBe("nav-button");
    await user.click(button("Tutors"));
    expect(location.pathname).toBe("/");
  });

  it("shows its labels in Chinese", () => {
    renderInChinese(<AppNavigator />);

    button("🏠 首页");
    expect(button("📘 学习").title).toBe("学习：用短课学懂你的文档");
    expect(button("🔥 考问").title).toBe("考问：不断提问，直到你真正理解");
    button("🌙 深色模式");
    button("⚙️ 设置");
    expect(document.documentElement.lang).toBe("zh-CN");
  });
});
