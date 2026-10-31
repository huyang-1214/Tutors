# Pages built by JavaScript are rendered in the installed Edge or Chrome

_Notion pages: see 0009 (read from Notion's page data first; this browser route is their fallback)._

Many sites (Notion, most wikis and single-page apps) send an empty shell and build the page with JavaScript, so a plain fetch finds no text to read and no links to follow; ADR 0006 left them out of reach. The app now renders such pages in the installed Microsoft Edge or Google Chrome, run headless, and keeps the finished page. It is still the app that fetches, once, as a snapshot, and Claude still never browses. A Notion-only reader would have been lighter but tied to one site's unofficial interface, and telling learners to export and drop files in left the most common case unsolved. The price is a dependency on an installed browser (as ADR 0004 depends on Office), slower crawls, and running a site's scripts on the learner's computer.
