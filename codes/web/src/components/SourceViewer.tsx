import { useEffect, useRef, useState, type ReactElement } from "react";
import { readAsItIs } from "../../../shared/fileTypes";
import type { Session, SourceLocation } from "../../../shared/schemas";
import { documentPath, fetchDocumentText } from "../api";
import { findPassage } from "../findPassage";
import { useProblemOf, useStrings } from "../language";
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
  const { labels, shell } = useStrings();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link-button" title={shell.source.open} onClick={() => setOpen(true)}>
        📄 {labels.locationLabel(location)}
      </button>
      {open && <SourceViewer session={session} location={location} quote={quote} onClose={() => setOpen(false)} />}
    </>
  );
}

// An overlay showing the Document at the location: a PDF (or a Document's PDF export) at its page or slide, else the
// Document's text with the passage marked; a web Document also links to its original page. Escape or a click outside
// closes it.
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
  const { labels, shell } = useStrings();
  const label = labels.locationLabel(location);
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
    body = <p className="muted">{shell.source.notInSession}</p>;
  } else if (readAsItIs(sessionDocument.type) === "pdf" || sessionDocument.pdfExportPath !== undefined) {
    const src = documentPath(session.id, sessionDocument.name, "pdf") + (page === undefined ? "" : `#page=${page}`);
    body = <iframe className="source-pdf" src={src} title={label} />;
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
      <div className="source-viewer" role="dialog" aria-label={shell.source.viewer(label)}>
        <header className="source-header">
          <strong>📄 {label}</strong>
          <button type="button" className="link-button" title={shell.close} aria-label={shell.close} onClick={onClose}>
            ✕
          </button>
        </header>
        {sessionDocument?.address !== undefined && (
          <p className="source-original">
            <a href={sessionDocument.address} target="_blank" rel="noreferrer">
              {shell.source.openOriginal}
            </a>
          </p>
        )}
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

type TextState = { status: "loading" } | { status: "failed"; error: unknown } | { status: "loaded"; text: string };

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
  const strings = useStrings().shell;
  const problemOf = useProblemOf();
  const [state, setState] = useState<TextState>({ status: "loading" });
  useEffect(() => {
    let current = true;
    fetchDocumentText(sessionId, location.file).then(
      (text) => current && setState({ status: "loaded", text }),
      (error: unknown) =>
        current &&
        setState({
          status: "failed",
          error,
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

  if (state.status === "loading") return <p className="muted">{strings.loading}</p>;
  if (state.status === "failed") return <p className="problem">{problemOf(state.error)}</p>;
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
