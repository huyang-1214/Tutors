import { describe, expect, it } from "vitest";
import { stringsFor } from ".";

describe("a Web link's problems", () => {
  it("are worded in both Languages", () => {
    const en = stringsFor("en").server.web;
    const zh = stringsFor("zh").server.web;
    expect(en.problem({ kind: "status", status: 404 })).toBe("The site answered with HTTP status 404.");
    expect(zh.problem({ kind: "status", status: 404 })).toBe("网站返回了 HTTP 状态码 404。");
    expect(en.problem({ kind: "timeout", seconds: 20 })).toBe("It took longer than 20 seconds to load.");
    expect(zh.problem({ kind: "tooLarge", megabytes: 10 })).toBe("大于 10 MB。");
    expect(en.problem({ kind: "movedOutsideReach", to: "https://x.com/a" })).toBe(
      "It moved outside the link's reach, to https://x.com/a.",
    );
    expect(zh.problem({ kind: "movedOutsideReach", to: "https://x.com/a" })).toBe(
      "跳转到了链接的范围之外：https://x.com/a",
    );
    expect(en.problem({ kind: "unsupportedType", contentType: "" })).toBe("It isn't a web page or a supported file.");
  });

  it("refuse a crawl plainly when the site asks not to be crawled, saying how to add its pages instead", () => {
    expect(stringsFor("en").server.web.refusal({ kind: "robotsDisallowed" })).toBe(
      "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in.",
    );
    expect(stringsFor("zh").server.web.refusal({ kind: "robotsDisallowed" })).toBe(
      "这个网站要求不要被抓取。要学习它的网页，可以在浏览器里保存（Ctrl+S），再把文件拖进来。",
    );
    expect(stringsFor("en").server.web.refusal({ kind: "thisComputer" })).toBe(
      "Addresses on this computer can't be fetched.",
    );
  });

  it("refuse link-local addresses as they refuse this computer's", () => {
    expect(stringsFor("en").server.web.refusal({ kind: "linkLocal" })).toBe(
      "Link-local addresses (such as a cloud server's metadata service) can't be fetched.",
    );
    expect(stringsFor("zh").server.web.problem({ kind: "linkLocal" })).toBe(
      "不能抓取链路本地地址（比如云服务器的元数据服务）。",
    );
  });
});
