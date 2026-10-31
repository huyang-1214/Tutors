# Web pages are fetched by the app, once, as Documents

_Partly superseded by 0008: pages that only render with JavaScript are now rendered in the installed browser._

A Session can start from a Web link, but Claude never browses: the app itself crawls the pages under the link before the Session is created and keeps each one as a Document, a snapshot that is never fetched again. Giving Claude its web tools would have been less code, but every Session would then depend on the live site, citations could point at text that has since changed, each call would cost more, and Claude would no longer be limited to the learner's Documents. The price is a small crawler of our own (robots.txt, scope, limits, encodings) and pages that only render with JavaScript or behind a login being out of reach.
