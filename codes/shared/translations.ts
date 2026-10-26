// The Translations module (ADR 0005), pure: which version of each piece of a Session is shown in a Language. A piece
// is what one translation call translates: the Briefing (its summary, Claude's Key ideas and glossary entries), a
// Lesson, a Round, a Mode's Ask Claude answers, or the Summary. Each is made of records ("units") that keep their own
// `writtenIn` and `translations`. The view, prompts, saved pages and the Summary file are built from the overlay;
// commands save to the original records.
import type { z } from "zod";
import {
  briefingTextSchema,
  glossaryTermTextSchema,
  grillSummaryTextSchema,
  keyIdeaTextSchema,
  languageSchema,
  lessonTextSchema,
  roundTextSchema,
  sideQuestionTextSchema,
  type GlossaryTerm,
  type GrillProgress,
  type GrillSummary,
  type KeyIdea,
  type Language,
  type LearnProgress,
  type Lesson,
  type Mode,
  type Round,
  type Session,
  type SideQuestion,
  type TranslationOffer,
} from "./schemas";

export type SessionRecords = { session: Session; grill: GrillProgress | null; learn: LearnProgress | null };

// One translation call's worth, in translation order (see `missingPieces`).
export type TranslationPiece =
  | { kind: "briefing" }
  | { kind: "lesson"; lessonNumber: number }
  | { kind: "round"; roundNumber: number }
  | { kind: "sideQuestions"; mode: Mode }
  | { kind: "summary" };

// The records that keep a Translation, by kind, with the shape of their translatable text.
type Units = {
  briefing: NonNullable<Session["briefing"]>;
  idea: KeyIdea;
  glossaryTerm: GlossaryTerm;
  lesson: Lesson;
  round: Round;
  sideQuestion: SideQuestion;
  summary: GrillSummary;
};
export type UnitKind = keyof Units;

const textSchemas = {
  briefing: briefingTextSchema,
  idea: keyIdeaTextSchema,
  glossaryTerm: glossaryTermTextSchema,
  lesson: lessonTextSchema,
  round: roundTextSchema,
  sideQuestion: sideQuestionTextSchema,
  summary: grillSummaryTextSchema,
} satisfies { [K in UnitKind]: z.ZodType };

// A unit's translatable text: `BriefingText`, `KeyIdeaText`, `GlossaryTermText`, `LessonText`, `RoundText`,
// `SideQuestionText` or `GrillSummaryText`.
export type UnitText<K extends UnitKind> = z.infer<(typeof textSchemas)[K]>;

// A unit of a piece, with its kind.
export type PieceUnit = { [K in UnitKind]: { kind: K; unit: Units[K] } }[UnitKind];

// Roughly how long Claude takes to translate one piece.
const secondsPerPiece = 25;

// Fields that name a part rather than say anything: kept from the original, and how array items are matched.
const identityKeys = ["id", "ideaId"];

const han = /\p{Script=Han}/u;

// Chinese if the text has a Han character, else English: how a record from before Translations is judged.
export function languageOfText(text: string): Language {
  return han.test(text) ? "zh" : "en";
}

// The unit's translatable text, as the original has it.
export function textOf<K extends UnitKind>(kind: K, unit: Units[K]): UnitText<K> {
  return textSchemas[kind].parse(unit) as UnitText<K>;
}

// The Language the unit was written in: recorded, else detected from its translatable text.
export function languageOf<K extends UnitKind>(kind: K, unit: Units[K]): Language {
  return unit.writtenIn ?? languageOfText(stringsOf(textOf(kind, unit)).join("\n"));
}

// Whether the unit can be shown in the Language: it was written in it, or its Translation into it has every text the
// original has (a Hint or feedback added since the Translation leaves it short).
export function hasVersionIn<K extends UnitKind>(kind: K, unit: Units[K], language: Language): boolean {
  if (languageOf(kind, unit) === language) return true;
  const translation = unit.translations?.[language];
  return translation !== undefined && covers(textOf(kind, unit), translation);
}

// The unit with `text` kept as its Translation into the Language, replacing any earlier one.
export function withTranslation<U extends Units[UnitKind]>(
  unit: U,
  language: Language,
  text: NonNullable<U["translations"]>[Language],
): U {
  return { ...unit, translations: { ...unit.translations, [language]: text } };
}

// The unit as shown in the Language: each text from its Translation where it has one (none when the unit is in the
// Language already), else from the original; everything else from the original. No `writtenIn` or `translations`.
export function shownIn<K extends UnitKind>(kind: K, unit: Units[K], language: Language): Units[K] {
  const { writtenIn: _writtenIn, translations, ...original } = unit;
  const translation = languageOf(kind, unit) === language ? undefined : translations?.[language];
  return (translation === undefined ? original : overlaid(original, translation)) as Units[K];
}

// The unit's text as it is shown in each Language, its original's among them: what the learner may have seen, so the
// commands that edit a Key idea or a glossary entry find it by any of these.
export function shownTexts<K extends UnitKind>(kind: K, unit: Units[K]): UnitText<K>[] {
  return languageSchema.options.map((language) => textOf(kind, shownIn(kind, unit, language)));
}

// The unit once Claude has added text to it in the Language: `after` is `before` with the addition made on the original
// by the rules (a Hint, feedback, a simpler version). The addition belongs on the unit's version in the Language. When
// that version is a Translation, it becomes the original, addition and all, and the old original becomes the
// Translation into its own Language: the overlay and the rules take a unit's structure from the original, so the
// addition must be there. Otherwise the addition stays on the original, which keeps the Language it was in. Either way,
// every other version keeps only the texts whose original is unchanged: it lacks the addition, and any text the
// addition replaced (an older simpler version), so it counts as missing until translated again.
export function withAddedText<K extends UnitKind>(
  kind: K,
  before: Units[K],
  after: Units[K],
  language: Language,
): Units[K] {
  const beforeText = textOf(kind, before);
  const afterText = textOf(kind, after);
  if (JSON.stringify(beforeText) === JSON.stringify(afterText)) return after;
  // What of a version still translates the unit, while that is still a text of the unit's shape.
  const stillTranslating = (translation: Json) => {
    const still = textSchemas[kind].safeParse(stillTranslates(beforeText, afterText, translation));
    return still.success ? still.data : undefined;
  };
  const versions = (kept: [string, Json][]) => {
    const whole = kept.filter(([, translation]) => translation !== undefined);
    return whole.length === 0 ? {} : { translations: Object.fromEntries(whole) };
  };
  const writtenIn = languageOf(kind, before);
  const { writtenIn: _writtenIn, translations, ...original } = after;
  if (writtenIn !== language && hasVersionIn(kind, before, language)) {
    return {
      ...(overlaid(original, stillTranslating(translations?.[language])) as object),
      writtenIn: language,
      ...versions([[writtenIn, stillTranslating(beforeText)]]),
    } as Units[K];
  }
  return {
    ...original,
    writtenIn,
    ...versions(
      Object.entries(translations ?? {}).map(([other, translation]) => [other, stillTranslating(translation)]),
    ),
  } as Units[K];
}

// Grill progress once Claude has added text in the Language to its Rounds or Ask Claude answers: `after` is `before`
// with the additions made on the originals by the rules. Each changed unit is kept as `withAddedText` keeps it.
export function grillWithAddedText(before: GrillProgress, after: GrillProgress, language: Language): GrillProgress {
  return {
    ...after,
    rounds: after.rounds.map((round) => {
      const was = before.rounds.find(({ number }) => number === round.number);
      return was === undefined ? round : withAddedText("round", was, round, language);
    }),
    sideQuestions: after.sideQuestions.map((asked, index) => {
      const was = before.sideQuestions[index];
      return was === undefined ? asked : withAddedText("sideQuestion", was, asked, language);
    }),
  };
}

// The learner's own words are never translated: Key ideas they added or reworded, glossary entries they edited.
export function isLearnersOwn(unit: PieceUnit): boolean {
  if (unit.kind === "idea") return unit.unit.addedByYou === true || unit.unit.rewordedByYou === true;
  if (unit.kind === "glossaryTerm") return unit.unit.editedByYou === true;
  return false;
}

// The units a piece is made of that are translated: the learner's own are left out. Empty for a piece the records
// don't have.
export function unitsOf(records: SessionRecords, piece: TranslationPiece): PieceUnit[] {
  const { session, grill, learn } = records;
  switch (piece.kind) {
    case "briefing":
      if (session.briefing === undefined) return [];
      return [
        { kind: "briefing" as const, unit: session.briefing },
        ...session.ideas.map((unit) => ({ kind: "idea" as const, unit })),
        ...session.glossary.map((unit) => ({ kind: "glossaryTerm" as const, unit })),
      ].filter((unit) => !isLearnersOwn(unit));
    case "lesson": {
      const lesson = learn?.lessons.find(({ number }) => number === piece.lessonNumber);
      return lesson === undefined ? [] : [{ kind: "lesson", unit: lesson }];
    }
    case "round": {
      const round = grill?.rounds.find(({ number }) => number === piece.roundNumber);
      return round === undefined ? [] : [{ kind: "round", unit: round }];
    }
    case "sideQuestions":
      return ((piece.mode === "grill" ? grill : learn)?.sideQuestions ?? []).map((unit) => ({
        kind: "sideQuestion",
        unit,
      }));
    case "summary":
      return grill?.summary === undefined ? [] : [{ kind: "summary", unit: grill.summary }];
  }
}

// Every piece the records have, in translation order: the Briefing first (its glossary is given to every later
// piece), then Learn's Lessons and Ask Claude answers, then Grill's Rounds, Ask Claude answers and Summary.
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

// The Session as shown in the Language. The learner's own Key ideas and glossary entries are shown as they wrote them.
export function overlaySession(session: Session, language: Language): Session {
  return {
    ...session,
    ...(session.briefing === undefined ? {} : { briefing: shownIn("briefing", session.briefing, language) }),
    ideas: session.ideas.map((idea) =>
      isLearnersOwn({ kind: "idea", unit: idea }) ? withoutBookkeeping(idea) : shownIn("idea", idea, language),
    ),
    glossary: session.glossary.map((term) =>
      isLearnersOwn({ kind: "glossaryTerm", unit: term })
        ? withoutBookkeeping(term)
        : shownIn("glossaryTerm", term, language),
    ),
  };
}

export function overlayGrill(grill: GrillProgress, language: Language): GrillProgress {
  return {
    ...grill,
    rounds: grill.rounds.map((round) => shownIn("round", round, language)),
    sideQuestions: grill.sideQuestions.map((asked) => shownIn("sideQuestion", asked, language)),
    ...(grill.summary === undefined ? {} : { summary: shownIn("summary", grill.summary, language) }),
  };
}

export function overlayLearn(learn: LearnProgress, language: Language): LearnProgress {
  return {
    ...learn,
    lessons: learn.lessons.map((lesson) => shownIn("lesson", lesson, language)),
    sideQuestions: learn.sideQuestions.map((asked) => shownIn("sideQuestion", asked, language)),
  };
}

// The records as shown in the Language: what the view, prompts, saved pages and the Summary file are built from.
// Never saved: commands save to the originals.
export function overlayRecords(records: SessionRecords, language: Language): SessionRecords {
  return {
    session: overlaySession(records.session, language),
    grill: records.grill === null ? null : overlayGrill(records.grill, language),
    learn: records.learn === null ? null : overlayLearn(records.learn, language),
  };
}

function withoutBookkeeping<U extends Units[UnitKind]>(unit: U): U {
  const { writtenIn: _writtenIn, translations: _translations, ...rest } = unit;
  return rest as U;
}

// A record or its text, walked as plain JSON.
type Json = unknown;

const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The item of `translated` that stands for `item`: the one with the same id, else the one at the same place.
function counterpart(translated: readonly Json[], item: Json, index: number): Json {
  if (isRecord(item)) {
    const key = identityKeys.find((candidate) => typeof item[candidate] === "string");
    if (key !== undefined) return translated.find((other) => isRecord(other) && other[key] === item[key]);
  }
  return translated[index];
}

// The original with each of its texts replaced by the translation's, where it has one. The shape (which fields and
// items there are) is the original's.
function overlaid(original: Json, translation: Json): Json {
  if (typeof original === "string") return typeof translation === "string" ? translation : original;
  if (Array.isArray(original)) {
    if (!Array.isArray(translation)) return original;
    return original.map((item: Json, index) => overlaid(item, counterpart(translation, item, index)));
  }
  if (isRecord(original) && isRecord(translation)) {
    return Object.fromEntries(
      Object.entries(original).map(([key, value]) => [
        key,
        identityKeys.includes(key) || !(key in translation) ? value : overlaid(value, translation[key]),
      ]),
    );
  }
  return original;
}

// Whether the translation has every text `text` has.
function covers(text: Json, translation: Json): boolean {
  if (typeof text === "string") return typeof translation === "string";
  if (Array.isArray(text)) {
    return (
      Array.isArray(translation) &&
      text.every((item: Json, index) => covers(item, counterpart(translation, item, index)))
    );
  }
  if (isRecord(text)) {
    return (
      isRecord(translation) &&
      Object.entries(text).every(
        ([key, value]) => value === undefined || identityKeys.includes(key) || covers(value, translation[key]),
      )
    );
  }
  return true;
}

// What of `translation`, a Translation of the text `before`, still translates `after`: the texts whose original is
// unchanged. Array items are matched as the overlay matches them; from the first that no longer translates, the rest go,
// so every item kept stays in its place.
function stillTranslates(before: Json, after: Json, translation: Json): Json {
  if (typeof before === "string") return before === after && typeof translation === "string" ? translation : undefined;
  if (Array.isArray(translation)) {
    if (!Array.isArray(before) || !Array.isArray(after)) return undefined;
    const kept: Json[] = [];
    for (const [index, item] of translation.entries()) {
      const still = stillTranslates(counterpart(before, item, index), counterpart(after, item, index), item);
      if (still === undefined) break;
      kept.push(still);
    }
    return kept;
  }
  if (isRecord(translation)) {
    if (!isRecord(before) || !isRecord(after)) return undefined;
    return Object.fromEntries(
      Object.entries(translation).flatMap(([key, value]) => {
        if (identityKeys.includes(key)) return [[key, value]];
        const still = stillTranslates(before[key], after[key], value);
        return still === undefined ? [] : [[key, still]];
      }),
    );
  }
  return undefined;
}

// Every text in a unit's translatable text, ids left out.
function stringsOf(text: Json): string[] {
  if (typeof text === "string") return [text];
  if (Array.isArray(text)) return text.flatMap(stringsOf);
  if (isRecord(text)) {
    return Object.entries(text).flatMap(([key, value]) => (identityKeys.includes(key) ? [] : stringsOf(value)));
  }
  return [];
}
