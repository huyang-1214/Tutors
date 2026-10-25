import { describe, expect, it } from "vitest";
import { countWords } from "./words";

describe("word counter", () => {
  it.each([
    ["English, split by any whitespace", "Heat  from\nthe sun", 4],
    ["English punctuation, part of its word", "Sun's heat, mostly.", 3],
    ["Chinese, one word per character", "太阳的热量", 5],
    ["Chinese punctuation, one word per run", "热量，来自太阳。", 8],
    ["mixed, each Latin run one word", "DNA 分子很长", 5],
    ["mixed with no spaces", "用pH值测量", 5],
    ["nothing", "  ", 0],
  ])("counts %s", (_case, text, words) => {
    expect(countWords(text)).toBe(words);
  });
});
