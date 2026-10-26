// The Pieces of a Session (ADR 0005), pure: each kind's units, Modes and name in one table, the pieces in translation
// order, which of them are missing in a Language, and how long translating them takes.
import type { Language, Mode, TranslationOffer, TranslationPiece } from "./schemas";
import type { ServerStrings } from "./strings/server";
import { hasVersionIn, isLearnersOwn, type PieceUnit, type SessionRecords } from "./translations";

export type PieceKind = TranslationPiece["kind"];
export type PieceOf<K extends PieceKind> = Extract<TranslationPiece, { kind: K }>;

// What the app knows of each kind of piece.
type KindOfPiece<K extends PieceKind> = {
  // The units the piece is made of that are translated (the learner's own are left out); none for a piece the
  // records don't have.
  units(records: SessionRecords, piece: PieceOf<K>): PieceUnit[];
  // The Modes it belongs to, whose Start over cancels its translation: the Briefing is both Modes'.
  modes(piece: PieceOf<K>): Mode[];
  // The record that keeps it: the Session for the Briefing, else its Mode's progress.
  savedIn(piece: PieceOf<K>): keyof SessionRecords;
  // How the learner is told of it (Translate's messages).
  name(names: ServerStrings["translation"]["pieces"], piece: PieceOf<K>): string;
};

const pieceKinds: { [K in PieceKind]: KindOfPiece<K> } = {
  // Its summary, Claude's Key ideas and glossary entries.
  briefing: {
    units: ({ session }) =>
      session.briefing === undefined
        ? []
        : [
            { kind: "briefing" as const, unit: session.briefing },
            ...session.ideas.map((unit) => ({ kind: "idea" as const, unit })),
            ...session.glossary.map((unit) => ({ kind: "glossaryTerm" as const, unit })),
          ].filter((unit) => !isLearnersOwn(unit)),
    modes: () => ["grill", "learn"],
    savedIn: () => "session",
    name: (names) => names.briefing,
  },
  lesson: {
    units: ({ learn }, { lessonNumber }) => {
      const lesson = learn?.lessons.find(({ number }) => number === lessonNumber);
      return lesson === undefined ? [] : [{ kind: "lesson", unit: lesson }];
    },
    modes: () => ["learn"],
    savedIn: () => "learn",
    name: (names, { lessonNumber }) => names.lesson(lessonNumber),
  },
  round: {
    units: ({ grill }, { roundNumber }) => {
      const round = grill?.rounds.find(({ number }) => number === roundNumber);
      return round === undefined ? [] : [{ kind: "round", unit: round }];
    },
    modes: () => ["grill"],
    savedIn: () => "grill",
    name: (names, { roundNumber }) => names.round(roundNumber),
  },
  // Claude's answers to the Mode's Side questions; the questions are the learner's.
  sideQuestions: {
    units: (records, { mode }) => (records[mode]?.sideQuestions ?? []).map((unit) => ({ kind: "sideQuestion", unit })),
    modes: ({ mode }) => [mode],
    savedIn: ({ mode }) => mode,
    name: (names, { mode }) => names.sideQuestions[mode],
  },
  summary: {
    units: ({ grill }) => (grill?.summary === undefined ? [] : [{ kind: "summary", unit: grill.summary }]),
    modes: () => ["grill"],
    savedIn: () => "grill",
    name: (names) => names.summary,
  },
};

// The table's entry for a kind. Given a piece's own kind, its methods take that piece.
function kindOf<K extends PieceKind>(kind: K): KindOfPiece<K> {
  return pieceKinds[kind];
}

// Roughly how long Claude takes to translate one piece.
const secondsPerPiece = 25;

export function unitsOf(records: SessionRecords, piece: TranslationPiece): PieceUnit[] {
  return kindOf(piece.kind).units(records, piece);
}

export function modesOf(piece: TranslationPiece): Mode[] {
  return kindOf(piece.kind).modes(piece);
}

export function savedIn(piece: TranslationPiece): keyof SessionRecords {
  return kindOf(piece.kind).savedIn(piece);
}

export function pieceName(names: ServerStrings["translation"]["pieces"], piece: TranslationPiece): string {
  return kindOf(piece.kind).name(names, piece);
}

// Every piece the records have, in translation order: the Briefing first (its glossary is given to every later
// piece), then Learn's Lessons and Side questions, then Grill's Rounds, Side questions and Summary.
export function allPieces(records: SessionRecords): TranslationPiece[] {
  const { grill, learn } = records;
  return [
    { kind: "briefing" },
    ...(learn?.lessons ?? []).map(({ number }) => ({ kind: "lesson" as const, lessonNumber: number })),
    { kind: "sideQuestions", mode: "learn" },
    ...(grill?.rounds ?? []).map(({ number }) => ({ kind: "round" as const, roundNumber: number })),
    { kind: "sideQuestions", mode: "grill" },
    { kind: "summary" },
  ];
}

// The pieces with a unit that has no version in the Language, in translation order: what Translate translates.
export function missingPieces(records: SessionRecords, language: Language): TranslationPiece[] {
  return allPieces(records).filter((piece) =>
    unitsOf(records, piece).some(({ kind, unit }) => !hasVersionIn(kind, unit, language)),
  );
}

// About how long translating that many pieces takes, in whole minutes.
export function translationMinutes(pieceCount: number): number {
  return Math.ceil((pieceCount * secondsPerPiece) / 60);
}

// What the view offers to translate in the Language, or null when nothing is missing.
export function translationOffer(records: SessionRecords, language: Language): TranslationOffer | null {
  const missing = missingPieces(records, language).length;
  return missing === 0 ? null : { missingPieces: missing, minutes: translationMinutes(missing) };
}
