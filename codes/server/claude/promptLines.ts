// Prompt lines both Modes' Tutors write the same way (guide §3.3).
import type { KeyIdea, Session, SessionDocument } from "../../shared/schemas";

// What a fresh Claude conversation is told of the Session before its first step (guide §3.3).
export function freshContext(session: Session): string {
  return [
    "This conversation continues an existing session.",
    directionsLine(session),
    "Documents:",
    ...session.files.map(documentLine),
    "Key ideas:",
    ...session.ideas.map(ideaLine),
  ].join("\n");
}

export function directionsLine(session: Session): string {
  return `Directions from the learner: ${directionsText(session)}`;
}

// Said once in each Mode's conversation, in its first message after the learner edits the Directions (guide §3.3).
export function directionsChangedLine(session: Session): string {
  return `The learner changed their Directions; follow these from now on: ${directionsText(session)}`;
}

// The Directions as both lines give them, or what to do when none are given.
function directionsText(session: Session): string {
  const directions = session.directions.trim();
  return directions === "" ? "(none given: cover the documents' main ideas)" : directions;
}

// Where Claude reads a Document (guide §3.3), in the Briefing and the fresh-conversation prefix alike: its extracted
// text, and its PDF export when it has one, which Claude opens only for what text can't carry. A Document that is
// itself its text or its PDF (PDF, TXT, MD) has its one path.
export function documentLine(document: SessionDocument): string {
  if (document.extractedPath === undefined) return `- ${document.name}: ${document.path}`;
  const pdf =
    document.pdfExportPath === undefined
      ? ""
      : `; PDF ${document.pdfExportPath} (open it only for pages with equations, charts or images)`;
  return `- ${document.name}: text ${document.extractedPath}${pdf}`;
}

export function ideaLine({ id, title, description }: KeyIdea): string {
  return `- ${id}: ${title}. ${description}`;
}

// Keeps a learner's or Claude's text on its prompt line.
export function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

// Words joined as a prompt or fix request lists them: "open", "open or multiple", "open, single or multiple".
export function orList(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
}

// Ends every step that may bring in jargon.
export function glossaryLine(session: Session): string {
  const terms = session.glossary.map(({ term }) => term).join(", ");
  return `Glossary so far: ${terms === "" ? "(empty)" : terms}. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.`;
}

// The learner's Notes for Claude that apply where `ideaIds` are involved: every unpinned note, and those pinned to one
// of the ideas. None apply: no lines at all.
export function notesLines(session: Session, ideaIds: readonly string[]): string[] {
  const notes = session.notes.filter(({ ideaId }) => ideaId === undefined || ideaIds.includes(ideaId));
  if (notes.length === 0) return [];
  return [
    "Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):",
    ...notes.map(({ ideaId, text }) =>
      ideaId === undefined ? `- ${oneLine(text)}` : `- (on ${ideaId}) ${oneLine(text)}`,
    ),
  ];
}

export function ideaOf(session: Session, ideaId: string): KeyIdea {
  const idea = session.ideas.find(({ id }) => id === ideaId);
  if (idea === undefined) throw new Error(`The Session has no key idea ${ideaId}.`);
  return idea;
}
