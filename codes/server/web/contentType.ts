// Reading a web server's Content-Type header: the type it says a response is, and the charset its text is in.

// The charset a Content-Type header declares, such as "gbk" in "text/html; charset=gbk".
export function charsetOfContentType(contentType: string): string | undefined {
  return /;\s*charset\s*=\s*"?([^\s";]+)/i.exec(contentType)?.[1];
}

// The bare MIME type, lowercased, such as "text/html" in "text/html; charset=gbk" ("" when there is none).
export function mimeTypeOf(contentType: string): string {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}
