// The Translations module (ADR 0005), pure: which version of each part of a Session is shown in a Language. Each
// Piece (see `translationPieces.ts`) is made of records ("units") that keep their own `writtenIn` and `translations`.
// The view, prompts, saved pages and the Summary file are built from the overlay; commands save to the original
// records. Text Claude adds later is kept by `translationAdditions.ts`.
import type { z } from "zod";
import { covers, overlaid, stringsOf } from "./jsonWalk";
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
  type Round,
  type Session,
  type SideQuestion,
} from "./schemas";
import { hasHan } from "./words";

export type SessionRecords = { session: Session; grill: GrillProgress | null; learn: LearnProgress | null };

// The records that keep a Translation, by kind, with the shape of their translatable text.
export type Units = {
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

// The Language a Translation is into: the other one, as there are two.
export function otherLanguage(language: Language): Language {
  return language === "en" ? "zh" : "en";
}

// Chinese if the text has a Han character, else English: how a record from before Translations is judged.
export function languageOfText(text: string): Language {
  return hasHan(text) ? "zh" : "en";
}

// The unit's translatable text, as the original has it.
export function textOf<K extends UnitKind>(kind: K, unit: Units[K]): UnitText<K> {
  return textSchemas[kind].parse(unit) as UnitText<K>;
}

// The value as a translatable text of the kind's shape, or undefined when it isn't one.
export function asTextOf<K extends UnitKind>(kind: K, value: unknown): UnitText<K> | undefined {
  const parsed = textSchemas[kind].safeParse(value);
  return parsed.success ? (parsed.data as UnitText<K>) : undefined;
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

// The learner's own words are never translated: Key ideas they added or reworded, glossary entries they edited.
export function isLearnersOwn(unit: PieceUnit): boolean {
  if (unit.kind === "idea") return unit.unit.addedByYou === true || unit.unit.rewordedByYou === true;
  if (unit.kind === "glossaryTerm") return unit.unit.editedByYou === true;
  return false;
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
