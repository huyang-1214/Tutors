// Learn's saved files, rendered from the Session and Learn progress (pure): a standalone page per Lesson in
// `learn/lessons/` and the printable reference sheets in `learn/reference/`, all sharing `learn/assets/lesson.css`.
// They hold no script, show maths as MathML so they need nothing else to open offline, and link their citations to
// the Document copies by relative paths, which work both through the app's routes and from disk.
import { readFileSync } from "node:fs";
import { readAsItIs } from "../../shared/fileTypes";
import { escapeHtml, renderMarkup } from "../../shared/lessonMarkup";
import { ideaLessonOf, writtenReferenceSheets, type ReferenceSheet } from "../../shared/lessonProgress";
import { locationLabel } from "../../shared/locations";
import type { LearnProgress, Lesson, Session, SourceLocation } from "../../shared/schemas";

// `learn/`-relative path → file content.
export type LearnFiles = Map<string, string>;

export const lessonCssPath = "assets/lesson.css";
const lessonCss = readFileSync(new URL("./lesson.css", import.meta.url), "utf8");

export function renderLearnFiles(session: Session, learn: LearnProgress): LearnFiles {
  const files: LearnFiles = new Map([[lessonCssPath, lessonCss]]);
  for (const lesson of learn.lessons) files.set(`lessons/${lesson.fileName}`, renderLessonPage(session, learn, lesson));
  for (const sheet of writtenReferenceSheets(learn)) files.set(sheet.path, renderReferenceSheet(session, learn, sheet));
  return files;
}

// One Lesson as a page of its own: what it builds on, why it matters, its sections with their citations, an example,
// a recap, and its Quiz with each answer folded away under "Show answer" (the page runs no script to check one).
export function renderLessonPage(session: Session, learn: LearnProgress, lesson: Lesson): string {
  const { content } = lesson;
  const { block, inline, plain } = renderers(session);
  const sources = (locations: readonly SourceLocation[]) =>
    locations.length === 0
      ? ""
      : `<p class="sources">${locations.map((location) => citationLink(session, location)).join(" ")}</p>`;

  const buildsOn = content.buildsOnIdeaIds.flatMap((ideaId) => {
    const built = ideaLessonOf(learn, ideaId);
    const idea = session.ideas.find(({ id }) => id === ideaId);
    return built === undefined || idea === undefined
      ? []
      : [`<a href="${encodeURIComponent(built.fileName)}">${plain(idea.title)}</a>`];
  });
  // A Review lesson's section names the ideas it connects.
  const connects = (ideaIds: readonly string[] | undefined) =>
    ideaIds === undefined
      ? ""
      : `<p class="connects">Connects: ${ideaIds.map((ideaId) => plain(session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId)).join(", ")}</p>`;
  const sheets = writtenReferenceSheets(learn).map(
    ({ path, title }) => `<a href="../${path}">${escapeHtml(title)}</a>`,
  );

  const body = [
    buildsOn.length === 0 ? "" : `<p class="builds-on">Builds on: ${buildsOn.join(" · ")}</p>`,
    `<h1>${inline(content.title)}</h1>`,
    `<div class="why">${block(content.whyItMatters)}</div>`,
    ...content.sections.map(
      (section) =>
        `<section><h2>${inline(section.heading)}${section.addedFromQuestion === true ? ' <span class="added">✚ added from your question</span>' : ""}</h2>${connects(section.ideaIds)}${block(section.text)}${sources(section.sources)}</section>`,
    ),
    `<section><h2>Example</h2>${block(content.example.text)}${sources(content.example.source === undefined ? [] : [content.example.source])}</section>`,
    `<section><h2>Recap</h2><ul>${content.recap.map((line) => `<li>${inline(line)}</li>`).join("")}</ul></section>`,
    `<section class="quiz"><h2>Quiz</h2><ol>${lesson.quiz
      .map(
        (question) =>
          `<li><p>${inline(question.question)}${question.kind === "multiple" ? " (select all that apply)" : ""}</p>` +
          `<ul class="choices">${question.choices.map((choice) => `<li>${inline(choice)}</li>`).join("")}</ul>` +
          `<details><summary>Show answer</summary>` +
          `<p class="answer">${question.correctIndexes.map((index) => `<strong>${inline(question.choices[index] ?? "")}</strong>`).join("; ")}</p>` +
          `${block(question.explanation)}</details></li>`,
      )
      .join("")}</ol></section>`,
    sheets.length === 0 ? "" : `<p class="sheets">Reference: ${sheets.join(" · ")}</p>`,
    `<footer>${escapeHtml(session.title)} · Lesson ${lesson.number} · Learn &amp; Grill</footer>`,
  ].join("\n");

  return page(`${escapeHtml(content.title)} · ${escapeHtml(session.title)}`, "lesson", body);
}

// A printable sheet built from the Lessons' reference entries, each group headed by a link to its Lesson: the idea
// Lessons in Briefing order ("Key ideas at a glance"), or the Review lessons in the order written ("How it all fits
// together").
export function renderReferenceSheet(session: Session, learn: LearnProgress, sheet: ReferenceSheet): string {
  const { inline, plain } = renderers(session);
  const lessons =
    sheet.from === "idea"
      ? session.ideas.flatMap(({ id }) => {
          const lesson = ideaLessonOf(learn, id);
          return lesson === undefined ? [] : [lesson];
        })
      : learn.lessons.filter(({ kind }) => kind === "review");
  const headingOf = (lesson: Lesson, index: number) =>
    sheet.from === "idea"
      ? plain(session.ideas.find(({ id }) => id === lesson.ideaIds[0])?.title ?? lesson.content.title)
      : `Review lesson ${index + 1}: ${plain(lesson.content.title)}`;

  const body = [
    `<h1>${escapeHtml(sheet.title)}</h1>`,
    ...lessons.map(
      (lesson, index) =>
        `<section><h2><a href="../lessons/${encodeURIComponent(lesson.fileName)}">${headingOf(lesson, index)}</a></h2>` +
        (lesson.content.referenceEntries.length === 0
          ? ""
          : `<dl>${lesson.content.referenceEntries
              .map(({ label, text }) => `<dt>${inline(label)}</dt><dd>${inline(text)}</dd>`)
              .join("")}</dl>`) +
        "</section>",
    ),
    `<footer>${escapeHtml(session.title)} · Learn &amp; Grill</footer>`,
  ].join("\n");

  return page(`${escapeHtml(sheet.title)} · ${escapeHtml(session.title)}`, "sheet", body);
}

// The page around a body: one folder below `learn/`, so its stylesheet is `../assets/lesson.css`.
function page(title: string, kind: "lesson" | "sheet", body: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<link rel="stylesheet" href="../${lessonCssPath}">`,
    "</head>",
    `<body><main class="${kind}">`,
    body,
    "</main></body>",
    "</html>",
    "",
  ].join("\n");
}

// Claude text for a saved page: as a block or inline, with the glossary's tooltips, or plain (a link's text).
function renderers(session: Session) {
  return {
    block: (text: string) => renderMarkup(text, session.glossary, { block: true, maths: "mathml" }),
    inline: (text: string) => renderMarkup(text, session.glossary, { maths: "mathml" }),
    plain: (text: string) => renderMarkup(text, [], { maths: "mathml" }),
  };
}

// A citation as a link to the Document, relative to `learn/lessons/`: its PDF (the copy, or a Word or PowerPoint
// export) at the page or slide, else its extracted text, else the copy itself when it is text. Never an original
// HTML, Word, PowerPoint or spreadsheet file: a dropped HTML file opened from disk would run.
export function citationLink(session: Session, location: SourceLocation): string {
  const label = `📄 ${escapeHtml(locationLabel(location))}`;
  const target = citationTarget(session, location);
  return target === null ? `<span class="citation">${label}</span>` : `<a href="${escapeHtml(target)}">${label}</a>`;
}

function citationTarget(session: Session, { file, page, slide }: SourceLocation): string | null {
  const document = session.files.find(({ name }) => name === file);
  if (document === undefined) return null;
  const pdf = document.pdfExportPath ?? (readAsItIs(document.type) === "pdf" ? document.path : undefined);
  const at = page ?? slide;
  if (pdf !== undefined) return `${relative(pdf)}${at === undefined ? "" : `#page=${at}`}`;
  const text = document.extractedPath ?? (readAsItIs(document.type) === "text" ? document.path : undefined);
  return text === undefined ? null : relative(text);
}

// A Session-folder path (`docs/x.pdf`) as seen from `learn/lessons/`, each segment URL-encoded.
function relative(sessionPath: string): string {
  return `../../${sessionPath.split("/").map(encodeURIComponent).join("/")}`;
}
