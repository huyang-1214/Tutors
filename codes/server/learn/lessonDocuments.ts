// Learn's saved files, rendered from the Session and Learn progress (pure): a standalone page per Lesson in
// `learn/lessons/` and the printable reference sheets in `learn/reference/`, all sharing `learn/assets/lesson.css`.
// They hold no script, show maths as MathML so they need nothing else to open offline, and link their citations to
// the Document copies by relative paths, which work both through the app's routes and from disk.
import { readFileSync } from "node:fs";
import { readAsItIs } from "../../shared/fileTypes";
import { escapeHtml, renderMarkup } from "../../shared/lessonMarkup";
import { ideaLessonOf, writtenReferenceSheets, type ReferenceSheet } from "../../shared/lessonProgress";
import {
  textSizeScales,
  type Language,
  type LearnProgress,
  type Lesson,
  type Session,
  type SourceLocation,
  type TextSize,
  type Visual,
} from "../../shared/schemas";
import { languageTags, stringsFor } from "../../shared/strings";
import { renderVisual } from "../../shared/visualRenderer";

// `learn/`-relative path → file content.
export type LearnFiles = Map<string, string>;

export const lessonCssPath = "assets/lesson.css";
const lessonCss = readFileSync(new URL("./lesson.css", import.meta.url), "utf8");

// The rules added to the stylesheet as the app serves it, so the pages show the Text size: nothing at Normal. Text
// only and on screen only, so the reading width (42rem at Normal) and printed pages stay as they are.
export function lessonCssForTextSize(textSize: TextSize): string {
  const scale = textSizeScales[textSize];
  if (scale === 1) return "";
  return [
    "",
    "/* The Text size Setting, added as the app serves this stylesheet. */",
    "@media screen {",
    `  html { font-size: ${Math.round(scale * 100)}%; }`,
    "  body { font-size: 1.0625rem; }",
    "  .lesson, .sheet { max-width: 672px; }",
    "}",
    "",
  ].join("\n");
}

// The pages' fixed text and `lang` are in `language`; what Claude wrote stays as written.
export function renderLearnFiles(session: Session, learn: LearnProgress, language: Language): LearnFiles {
  const files: LearnFiles = new Map([[lessonCssPath, lessonCss]]);
  for (const lesson of learn.lessons) {
    files.set(`lessons/${lesson.fileName}`, renderLessonPage(session, learn, lesson, language));
  }
  for (const sheet of writtenReferenceSheets(learn)) {
    files.set(sheet.path, renderReferenceSheet(session, learn, sheet, language));
  }
  return files;
}

// One Lesson as a page of its own: what it builds on, why it matters, its sections with their citations, an example,
// a recap, and its Quiz with each answer folded away under "Show answer" (the page runs no script to check one). Its
// fixed headings are the Learn screen's, so the page matches the app.
export function renderLessonPage(session: Session, learn: LearnProgress, lesson: Lesson, language: Language): string {
  const { content } = lesson;
  const { labels, learn: learnText, server } = stringsFor(language);
  const pagesText = server.learnPages;
  const { block, inline, plain } = renderers(session);
  const sources = (locations: readonly SourceLocation[]) =>
    locations.length === 0
      ? ""
      : `<p class="sources">${locations.map((location) => citationLink(session, location, language)).join(" ")}</p>`;
  // A section's or the Example's Visual, after its text and citations, with its own citations under it.
  const visual = (shown: Visual | undefined) =>
    shown === undefined
      ? ""
      : `${renderVisual(shown, session.glossary, language, { maths: "mathml" })}${sources(shown.sources)}`;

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
      : `<p class="connects">${escapeHtml(learnText.lesson.connects)}${ideaIds.map((ideaId) => plain(session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId)).join(labels.ideaSeparator)}</p>`;
  const sheets = writtenReferenceSheets(learn).map(
    ({ path, from }) => `<a href="../${path}">${escapeHtml(labels.referenceSheetTitles[from])}</a>`,
  );

  const body = [
    buildsOn.length === 0
      ? ""
      : `<p class="builds-on">${escapeHtml(learnText.lesson.buildsOn)}${buildsOn.join(" · ")}</p>`,
    `<h1>${inline(content.title)}</h1>`,
    `<div class="why">${block(content.whyItMatters)}</div>`,
    ...content.sections.map(
      (section) =>
        `<section><h2>${inline(section.heading)}${section.addedFromQuestion === true ? ` <span class="added">${escapeHtml(learnText.lesson.addedPill)}</span>` : ""}</h2>${connects(section.ideaIds)}${block(section.text)}${sources(section.sources)}${visual(section.visual)}</section>`,
    ),
    `<section><h2>${escapeHtml(learnText.lesson.example)}</h2>${block(content.example.text)}${sources(content.example.source === undefined ? [] : [content.example.source])}${visual(content.example.visual)}</section>`,
    `<section><h2>${escapeHtml(learnText.lesson.recap)}</h2><ul>${content.recap.map((line) => `<li>${inline(line)}</li>`).join("")}</ul></section>`,
    `<section class="quiz"><h2>${escapeHtml(learnText.quiz.heading)}</h2><ol>${lesson.quiz
      .map(
        (question) =>
          `<li><p>${inline(question.question)}${question.kind === "multiple" ? escapeHtml(learnText.quiz.selectAll) : ""}</p>` +
          `<ul class="choices">${question.choices.map((choice) => `<li>${inline(choice)}</li>`).join("")}</ul>` +
          `<details><summary>${pagesText.showAnswer}</summary>` +
          `<p class="answer">${question.correctIndexes.map((index) => `<strong>${inline(question.choices[index] ?? "")}</strong>`).join("; ")}</p>` +
          `${block(question.explanation)}</details></li>`,
      )
      .join("")}</ol></section>`,
    sheets.length === 0 ? "" : `<p class="sheets">${pagesText.reference}${sheets.join(" · ")}</p>`,
    `<footer>${escapeHtml(session.title)} · ${pagesText.lessonNumber(lesson.number)} · Learn &amp; Grill</footer>`,
  ].join("\n");

  return page(`${escapeHtml(content.title)} · ${escapeHtml(session.title)}`, "lesson", body, language);
}

// A printable sheet built from the Lessons' reference entries, each group headed by a link to its Lesson: the idea
// Lessons in Briefing order ("Key ideas at a glance"), or the Review lessons in the order written ("How it all fits
// together").
export function renderReferenceSheet(
  session: Session,
  learn: LearnProgress,
  sheet: ReferenceSheet,
  language: Language,
): string {
  const { labels, server } = stringsFor(language);
  const title = escapeHtml(labels.referenceSheetTitles[sheet.from]);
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
      : server.learnPages.reviewLessonHeading(index + 1, plain(lesson.content.title));

  const body = [
    `<h1>${title}</h1>`,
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

  return page(`${title} · ${escapeHtml(session.title)}`, "sheet", body, language);
}

// The page around a body: one folder below `learn/`, so its stylesheet is `../assets/lesson.css`.
function page(title: string, kind: "lesson" | "sheet", body: string, language: Language): string {
  return [
    "<!doctype html>",
    `<html lang="${languageTags[language]}">`,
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
// HTML, Word, PowerPoint or spreadsheet file: a dropped HTML file opened from disk would run. A web Document's
// citation shows the address it was fetched from beside it, as text, so the page still needs nothing online.
export function citationLink(session: Session, location: SourceLocation, language: Language): string {
  const label = `📄 ${escapeHtml(stringsFor(language).labels.locationLabel(location))}`;
  const target = citationTarget(session, location);
  const link =
    target === null ? `<span class="citation">${label}</span>` : `<a href="${escapeHtml(target)}">${label}</a>`;
  const address = session.files.find(({ name }) => name === location.file)?.address;
  return address === undefined ? link : `${link}<span class="address">🌐 ${escapeHtml(address)}</span>`;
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
