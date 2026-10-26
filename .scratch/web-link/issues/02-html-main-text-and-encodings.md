# 02: HTML main text, titles and encodings

**What to build:** HTML Documents keep only the page's main text, whether fetched or dropped in. That means `<main>` or `<article>` when present; menus, headers, footers, sidebars and forms are dropped. The page's title becomes the first heading, and images keep their alt text. Pages are read in their declared encoding, so GBK and Big5 pages aren't garbled. Cached HTML text is rebuilt once. Spec: `.scratch/web-link/spec.md` (settled Q12, Q13, Q18; Modules: HTML conversion).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] A real HTML parser as a direct dependency; the HTML converter parses, picks `<main>`/`<article>` (else `<body>`), drops `nav`, `header`, `footer`, `aside`, `form`, `script`, `style`, `noscript`, `iframe`, `svg` and elements with role navigation/banner/contentinfo
- [ ] The `<title>` (else the first heading) as an `#` heading at the top; images as their alt text (nothing when empty)
- [ ] Encoding: a charset given by the caller (from HTTP) wins, else `<meta charset>` / `http-equiv`, else UTF-8; decoded with the platform's decoders (GBK, GB18030, Big5, Shift_JIS…)
- [ ] The converter exposes a page's title and main-text word count (shared word counter) for the Crawler's list and the "nothing readable" rule (< 30 words)
- [ ] Converter version bumped so cached HTML text is rebuilt; other types unchanged
- [ ] Converter tests: a page with chrome and `<main>`, without `<main>`, a title-less page, images with and without alt, a GBK page by meta and by caller's charset, an existing dropped-HTML test still sensible

## Comments
