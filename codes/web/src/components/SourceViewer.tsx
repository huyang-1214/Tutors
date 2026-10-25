import { useEffect, useRef, useState, type ReactElement } from "react";
import { readAsItIs } from "../../../shared/fileTypes";
import { locationLabel } from "../../../shared/locations";
import type { Session, SourceLocation } from "../../../shared/schemas";
import { ApiError, documentPath, fetchDocumentText } from "../api";
import { MathText } from "./MathText";

// A location as a link that opens the source viewer on it. The viewer renders in place, so the link can't sit in a <p>.
export function SourceLink({
  session,
  location,
  quote,
}: {
  session: Session;
  location: SourceLocation;
  quote?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link-button" title="Open the source" onClick={() => setOpen(true)}>
        📄 {locationLabel(location)}
      </button>
      {open && <SourceViewer session={session} location={location} quote={quote} onClose={() => setOpen(false)} />}
    </>
  );
}

// An overlay showing the Document at the location: a PDF (or a Document's PDF export) at its page or slide, else the
// Document's text with the passage marked. Escape or a click outside closes it.
function SourceViewer({
  session,
  location,
  quote,
  onClose,
}: {
  session: Session;
  location: SourceLocation;
  quote?: string;
  onClose: () => void;
}): ReactElement {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const sessionDocument = session.files.find(({ name }) => name === location.file);
  const page = location.page ?? location.slide;
  let body: ReactElement;
  if (sessionDocument === undefined) {
    body = <p className="muted">This document isn't in the session.</p>;
  } else if (readAsItIs(sessionDocument.type) === "pdf" || sessionDocument.pdfExportPath !== undefined) {
    const src = documentPath(session.id, sessionDocument.name, "pdf") + (page === undefined ? "" : `#page=${page}`);
    body = <iframe className="source-pdf" src={src} title={locationLabel(location)} />;
  } else {
    body = <DocumentText sessionId={session.id} location={location} quote={quote} />;
  }

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="source-viewer" role="dialog" aria-label={`Source: ${locationLabel(location)}`}>
        <header className="source-header">
          <strong>📄 {locationLabel(location)}</strong>
          <button type="button" className="link-button" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        {quote !== undefined && (
          <blockquote className="source-quote">
            “<MathText text={quote} glossary={session.glossary} />”
          </blockquote>
        )}
        {body}
      </div>
    </div>
  );
}

type TextState = { status: "loading" } | { status: "failed"; problem: string } | { status: "loaded"; text: string };

// The Document's text, with the first passage found marked and scrolled to the middle.
function DocumentText({
  sessionId,
  location,
  quote,
}: {
  sessionId: string;
  location: SourceLocation;
  quote?: string;
}): ReactElement {
  const [state, setState] = useState<TextState>({ status: "loading" });
  useEffect(() => {
    let current = true;
    fetchDocumentText(sessionId, location.file).then(
      (text) => current && setState({ status: "loaded", text }),
      (error: unknown) =>
        current &&
        setState({
          status: "failed",
          problem: error instanceof ApiError ? error.message : "The server didn't respond.",
        }),
    );
    return () => {
      current = false;
    };
  }, [sessionId, location.file]);

  const box = useRef<HTMLPreElement>(null);
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    if (box.current === null || mark.current === null) return;
    box.current.scrollTop = mark.current.offsetTop - (box.current.clientHeight - mark.current.offsetHeight) / 2;
  }, [state]);

  if (state.status === "loading") return <p className="muted">Loading…</p>;
  if (state.status === "failed") return <p className="problem">{state.problem}</p>;
  const { text } = state;
  const found = findPassage(text, location, quote);
  return (
    <pre ref={box} className="source-text">
      {found === null ? (
        text
      ) : (
        <>
          {text.slice(0, found.start)}
          <mark ref={mark}>{text.slice(found.start, found.end)}</mark>
          {text.slice(found.end)}
        </>
      )}
    </pre>
  );
}

// The first found of: the quote, the sheet's section, the slide's section, the heading. Case and runs of whitespace
// are ignored, since a quote rarely keeps the text's line breaks.
function findPassage(
  text: string,
  { sheet, slide, heading }: SourceLocation,
  quote: string | undefined,
): { start: number; end: number } | null {
  const patterns = [
    quote === undefined ? null : loosePattern(quote),
    sheet === undefined ? null : loosePattern(`## Sheet: ${sheet}`),
    // Slide 1 isn't the start of Slide 10.
    slide === undefined ? null : new RegExp(`## Slide ${slide}(?!\\d)`, "i"),
    heading === undefined ? null : loosePattern(heading),
  ];
  for (const pattern of patterns) {
    const match = pattern?.exec(text);
    if (match !== null && match !== undefined) return { start: match.index, end: match.index + match[0].length };
  }
  return null;
}

function loosePattern(needle: string): RegExp | null {
  const words = needle.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return new RegExp(words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "i");
}
