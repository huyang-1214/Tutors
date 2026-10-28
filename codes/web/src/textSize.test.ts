// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { applyTextSize, storedTextSize } from "./textSize";

afterEach(() => {
  document.documentElement.style.fontSize = "";
  localStorage.clear();
});

describe("the Text size the app's text is shown at", () => {
  it.each([
    ["small", "90%"],
    ["large", "115%"],
    ["extraLarge", "130%"],
  ] as const)("scales the page's text for %s and keeps a copy in the browser", (size, fontSize) => {
    applyTextSize(size);

    expect(document.documentElement.style.fontSize).toBe(fontSize);
    expect(storedTextSize()).toBe(size);
  });

  it("leaves the browser's own text size at Normal", () => {
    applyTextSize("large");

    applyTextSize("normal");

    expect(document.documentElement.style.fontSize).toBe("");
    expect(storedTextSize()).toBe("normal");
  });

  it.each([
    ["nothing kept", null],
    ["a size it doesn't know", "huge"],
  ])("is Normal at launch with %s in the browser", (_, kept) => {
    if (kept !== null) localStorage.setItem("grill-tutor-text-size", kept);

    expect(storedTextSize()).toBe("normal");
  });
});
