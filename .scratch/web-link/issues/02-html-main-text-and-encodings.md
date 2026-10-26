# 02: HTML main text, titles and encodings

**What to build:** HTML Documents keep only the page's main text, whether fetched or dropped in. That means `<main>` or `<article>` when present; menus, headers, footers, sidebars and forms are dropped. The page's title becomes the first heading, and images keep their alt text. Pages are read in their declared encoding, so GBK and Big5 pages aren't garbled. Cached HTML text is rebuilt once. Spec: `.scratch/web-link/spec.md` (settled Q12, Q13, Q18; Modules: HTML conversion).

**Blocked by:** none

**Status:** ready-for-agent

- [x] A real HTML parser as a direct dependency; the HTML converter parses, picks `<main>`/`<article>` (else `<body>`), drops `nav`, `header`, `footer`, `aside`, `form`, `script`, `style`, `noscript`, `iframe`, `svg` and elements with role navigation/banner/contentinfo
- [x] The `<title>` (else the first heading) as an `#` heading at the top; images as their alt text (nothing when empty)
- [x] Encoding: a charset given by the caller (from HTTP) wins, else `<meta charset>` / `http-equiv`, else UTF-8; decoded with the platform's decoders (GBK, GB18030, Big5, Shift_JIS…)
- [x] The converter exposes a page's title and main-text word count (shared word counter) for the Crawler's list and the "nothing readable" rule (< 30 words)
- [x] Converter version bumped so cached HTML text is rebuilt; other types unchanged
- [x] Converter tests: a page with chrome and `<main>`, without `<main>`, a title-less page, images with and without alt, a GBK page by meta and by caller's charset, an existing dropped-HTML test still sensible

## Comments

**2026-10-25 — built (branch `web-link-02`).**

- **Parser:** `parse5` 8.0.1 is now a direct dependency (it was already in the tree through jsdom, so the lock barely changes). It is the spec-compliant HTML5 parser jsdom uses; linkedom was tried and dropped because it doesn't build a proper tree for fragments or unclosed tags. Turndown still does the Markdown, from the cleaned tree serialised back to HTML. Ticket 01's Crawler can use parse5 for link extraction rather than adding another parser.
- **Module:** everything lives in `codes/server/ingest/converters.ts`, beside the other converters:
  - `readHtmlPage(bytes: Uint8Array, charset?: string): HtmlPage`, where `HtmlPage = { title: string | null; text: string; words: number }`. `title` is the `<title>` (whitespace collapsed), else the main text's first heading, else `null` (ticket 03 then names the page by its address's last part). `text` is the Document's text exactly as Ingest writes it. `words` is `countWords` (`shared/words.ts`) of the main text's Markdown, leaving out the prepended title heading and tokens that are only Markdown marks (`#`, `-`, `|`, `---`…). A Han character counts as one word.
  - `charsetOfContentType(contentType: string): string | undefined` gives `"gbk"` for `text/html; charset=gbk`, and `undefined` when there's no charset.
  - **Ticket 03** gets a fetched page's title and size with `const { title, words } = readHtmlPage(bytes, charsetOfContentType(contentType))`, using the WebFetcher result's `contentType` and `bytes`. "Nothing readable" is `words < 30`. Pass the same charset again at Start (below).
  - `convertToText(name, type, bytes, charset?)`: the new optional 4th argument is only used for HTML.
- **Ingest:** `DroppedDocument` gains an optional `charset?: string`, passed to the converter, so a fetched page is converted at Start in the encoding its server declared. **Ticket 03/04:** keep the HTTP charset (or the whole Content-Type) in the fetched-pages store with the bytes, and set `charset` on the `DroppedDocument` built from a fetched item. The conversion cache is still keyed by content hash alone: identical bytes are assumed to decode the same way. The only exception is the same bytes dropped as a file without a `<meta>` and fetched with an HTTP charset, which share one entry. That is rare, and it is accepted.
- **Encoding order:** a byte-order mark first (as the HTML standard does, which the ticket didn't mention), then the caller's charset, then a `<meta charset>` / `http-equiv` found before `</head>` or `<body` (within the first 64 KB, read as Latin-1), then UTF-8. A label the platform's `TextDecoder` doesn't know is skipped. A `<meta>` that claims UTF-16 is read as UTF-8, as browsers do. Tests cover GBK (by meta, by `http-equiv` GB2312, by the caller's charset overriding a wrong meta, and at the ingest seam), Big5 and Shift_JIS.
- **Main text:** the first `<main>` or `role="main"` element, else every top-level `<article>`, else `<body>`. Inside that, these are dropped:
  - `nav`, `aside`, `form`, `script`, `style`, `noscript`, `iframe`, `svg`, plus `template` and form controls (`button`, `input`, `select`, `textarea`)
  - elements with role navigation, banner or contentinfo
  - comments

  Decisions where the spec was silent:
  - `header`/`footer` are dropped only when they aren't inside `article`/`aside`/`main`/`nav`/`section`. That is how ARIA reads them: an article's own `<header>` holds its `<h1>`, so it stays.
  - A `<form>` holding more than half of the chosen root's text is kept, with only its controls dropped. ASP.NET/SharePoint intranet pages wrap the whole body in one form, so dropping it would leave nothing (spec story 33).
- **Title heading:** `# <title>` is prepended unless the main text's first heading has exactly that text, so a page titled "Snow" with `<h1>Snow</h1>` doesn't repeat it. With no `<title>`, the first heading becomes `title` and nothing is prepended (it is already in the text). Images become their alt text, collapsed and padded with spaces, or nothing when the alt is empty or missing. Links stay as Markdown links, as before.
- **Converter versions are per type now:** `converterVersions = { docx: 2, pptx: 2, xlsx: 2, csv: 2, html: 3 }` in `server/ingest/ingest.ts`. The cache folder is `<sha256>-v<the type's version>`, so only HTML entries are rebuilt, and Word/PowerPoint PDF exports aren't redone. `createIngest`'s test option `converterVersion?: number` became `converterVersions?: Partial<Record<DocumentType, number>>`, merged over the defaults. `createConversionCache(cacheDir, converterVersionOf: (type) => number)`.
- Tests: `server/ingest/converters.test.ts` (new) and `server/ingest/ingest.test.ts`. The dropped-HTML test now expects the title heading, and there are new tests for the GBK charset at ingest, the per-type bump, and old v2 HTML entries being rebuilt while a v2 Word entry is reused. `guidance/02-ARCHITECTURE.md` (stack, cache, HTML converter row) was updated.
