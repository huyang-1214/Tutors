import { describe, expect, it } from "vitest";
import { stringsFor } from ".";

describe("the shared labels", () => {
  it("show a source location in each Language", () => {
    const location = { file: "budget.xlsx", page: 3, slide: 2, sheet: "Totals", heading: "Setup" };

    expect(stringsFor("en").labels.locationLabel(location)).toBe("budget, p.3, slide 2, sheet Totals, § Setup");
    expect(stringsFor("zh").labels.locationLabel(location)).toBe(
      "budget，第 3 页，第 2 张幻灯片，工作表 Totals，§ Setup",
    );
  });

  it("name Levels, Verdicts and Statuses in Chinese", () => {
    const { levelNames, verdictNames, statusNames } = stringsFor("zh").labels;

    expect([levelNames[1], verdictNames["gave-up"], statusNames.understood]).toEqual(["热身", "已放弃", "已理解"]);
  });
});
