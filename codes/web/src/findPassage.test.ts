import { describe, expect, it } from "vitest";
import { findPassage } from "./findPassage";

const found = (text: string, quote: string) => {
  const passage = findPassage(text, { file: "notes.pdf" }, quote);
  return passage === null ? null : text.slice(passage.start, passage.end);
};

describe("finding a quote in a Document's extracted text", () => {
  it("ignores case and matches any run of whitespace for the quote's whitespace", () => {
    expect(found("Rain falls\n  from clouds.", "rain falls from")).toBe("Rain falls\n  from");
  });

  it("finds a Chinese quote across a line break the extraction put inside it", () => {
    expect(found("第一章\n银行按复利计\n算存款。", "按复利计算存款")).toBe("按复利计\n算存款");
  });

  it("finds a Chinese quote across spaces between its characters", () => {
    expect(found("银行按 复 利 计算。", "按复利计算")).toBe("按 复 利 计算");
  });

  it("still needs whitespace between Latin words, so a quote isn't found inside glued words", () => {
    expect(found("Rainfalls.", "Rain falls")).toBeNull();
  });
});
