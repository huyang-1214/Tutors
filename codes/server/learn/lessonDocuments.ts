// Learn's saved files, rendered from the Session and Learn progress (pure): a standalone page per Lesson in
// `learn/lessons/`, all sharing `learn/assets/lesson.css`. They hold no script, show maths as MathML so they need
// nothing else to open offline, and link their citations to the Document copies by relative paths, which work both
// through the app's routes and from disk.
import { readFileSync } from "node:fs";
import { readAsItIs } from "../../shared/fileTypes";
import { escapeHtml, renderMarkup } from "../../shared/lessonMarkup";
import { ideaLessonOf } from "../../shared/lessonProgress";
import { locationLabel } from "../../shared/locations";
import type { LearnProgress, Lesson, Session, SourceLocation } from "../../shared/schemas";

// `learn/`-relative path → file content.
export type LearnFiles = Map<string, string>;

export const lessonCssPath = "assets/lesson.css";
const lessonCss = readFileSync(new URL("./lesson.css", import.meta.url), "utf8");

export function renderLearnFiles(session: Session, learn: LearnProgress): LearnFiles {
  const files: LearnFiles = new Map([[lessonCssPath, lessonCss]]);
  for (const lesson of learn.lessons) files.set(`lessons/${lesson.fileName}`, renderLessonPage(session, learn, lesson));
  return files;
}

// One Lesson as a page of its own: what it builds on, why it matters, its sections with their citations, an example,
// a recap, and its Quiz with each answer folded away under "Show answer" (the page runs no script to check one).
export function renderLessonPage(session: Session, learn: LearnProgress, lesson: Lesson): string {
  const { content } = lesson;
  const block = (text: string) => renderMarkup(text, session.glossary, { block: true, maths: "mathml" });
  const inline = (text: string) => renderMarkup(text, session.glossary, { maths: "mathml" });
  const plain = (text: string) => renderMarkup(text, [], { maths: "mathml" });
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

  const body = [
    buildsOn.length === 0 ? "" : `<p class="builds-on">Builds on: ${buildsOn.join(" · ")}</p>`,
    `<h1>${inline(content.title)}</h1>`,
    `<div class="why">${block(content.whyItMatters)}</div>`,
    ...content.sections.map(
      (section) =>
        `<section><h2>${inline(section.heading)}</h2>${block(section.text)}${sources(section.sources)}</section>`,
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
    `<footer>${escapeHtml(session.title)} · Lesson ${lesson.number} · Learn &amp; Grill</footer>`,
  ].join("\n");

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(content.title)} · ${escapeHtml(session.title)}</title>`,
    `<link rel="stylesheet" href="../${lessonCssPath}">`,
    "</head>",
    '<body><main class="lesson">',
    body,
    "</main></body>",
    "</html>",
    "",
  ].join("\n");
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
