import { describe, expect, it } from "vitest";
import { sessionNameProblem, suggestSessionName } from "./sessionName";
import { stringsFor } from "./strings";

const chinese = stringsFor("zh").home.nameRules;

describe("the Session name rules", () => {
  it("allow Chinese names", () => {
    expect(sessionNameProblem("复利 · 第一章", [])).toBeNull();
    expect(suggestSessionName(new Date(2026, 9, 25), "复利讲义.pdf", [])).toBe("2026-10-25 复利讲义");
  });

  it.each([
    ["", "给会话起个名字。"],
    ["一".repeat(61), "名字不能超过 60 个字符。"],
    [" 复利", "名字不能以空格开头。"],
    ["复利.", "名字不能以空格或句点结尾。"],
    ["复利/利息", "只能使用字母、汉字、数字、空格以及 - _ . · ( )"],
    ["con", "“con”是 Windows 的保留名称，请换一个名字。"],
    ["水循环", "这个文件夹里已经有名为“水循环”的会话了。"],
  ])("explain in Chinese what is wrong with %j", (name, problem) => {
    expect(sessionNameProblem(name, ["水循环"], chinese)).toBe(problem);
  });

  it("explain in English without the strings", () => {
    expect(sessionNameProblem("Water cycle", ["water cycle"])).toBe(
      "A Session called “water cycle” already exists in this folder.",
    );
  });
});
