import { describe, expect, it } from "vitest";
import { charsetOfContentType, mimeTypeOf } from "./contentType";

describe("a Content-Type header", () => {
  it("gives its charset", () => {
    expect(charsetOfContentType('text/html; charset="GBK"')).toBe("GBK");
    expect(charsetOfContentType("text/html")).toBeUndefined();
  });

  it("gives its bare MIME type, lowercased", () => {
    expect(mimeTypeOf("Text/HTML; charset=utf-8")).toBe("text/html");
    expect(mimeTypeOf("")).toBe("");
  });
});
