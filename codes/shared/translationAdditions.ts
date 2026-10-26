// The additions rule (ADR 0005), pure: where text Claude adds to a piece later (a Hint, feedback, a simpler version)
// is kept. The rules make the addition on the original; these functions move it to the version in the Language the
// call was made in. Both versions are always kept.
import { overlaid, stillTranslates, type Json } from "./jsonWalk";
import { languageSchema, type GrillProgress, type Language } from "./schemas";
import { asTextOf, hasVersionIn, languageOf, textOf, withTranslation, type UnitKind, type Units } from "./translations";

// The unit once Claude has added text to it in the Language: `after` is `before` with the addition made on the
// original by the rules. The addition belongs on the unit's version in the Language:
// - When that version is a Translation, the unit is `promoted`: that version becomes the original, addition and all,
//   and the old original its Translation. The overlay and the rules take a unit's structure from the original, so
//   the addition must be there.
// - Otherwise the addition stays on the original, which keeps the Language it was in.
// Either way every other version is `trimmed`, so it counts as missing until translated again.
export function withAdditionIn<K extends UnitKind>(
  kind: K,
  before: Units[K],
  after: Units[K],
  language: Language,
): Units[K] {
  if (JSON.stringify(textOf(kind, before)) === JSON.stringify(textOf(kind, after))) return after;
  return languageOf(kind, before) !== language && hasVersionIn(kind, before, language)
    ? promoted(kind, before, after, language)
    : keptOnOriginal(kind, before, after);
}

// Grill progress once Claude has added text in the Language to its Rounds or Side questions' answers: `after` is
// `before` with the additions made on the originals by the rules. Each changed unit is kept as `withAdditionIn` keeps
// it.
export function grillWithAdditionsIn(before: GrillProgress, after: GrillProgress, language: Language): GrillProgress {
  return {
    ...after,
    rounds: after.rounds.map((round) => {
      const was = before.rounds.find(({ number }) => number === round.number);
      return was === undefined ? round : withAdditionIn("round", was, round, language);
    }),
    sideQuestions: after.sideQuestions.map((asked, index) => {
      const was = before.sideQuestions[index];
      return was === undefined ? asked : withAdditionIn("sideQuestion", was, asked, language);
    }),
  };
}

// Grill once the rules have closed a choice Question with its explanation as feedback: `after` is `before` with the
// Question closed. The explanation is the Round's own text, so the feedback is kept on the Round's original, in its
// Language, and each Translation of the Round takes its own version of the explanation as its feedback: the Round
// stays shown in either Language with no new Translation.
export function withExplanationAsFeedback(
  before: GrillProgress,
  after: GrillProgress,
  questionId: string,
): GrillProgress {
  const round = before.rounds.find(({ questions }) => questions.some(({ id }) => id === questionId));
  if (round === undefined) return after;
  const kept = grillWithAdditionsIn(before, after, languageOf("round", round));
  return {
    ...kept,
    rounds: kept.rounds.map((saved) =>
      saved.number !== round.number
        ? saved
        : languageSchema.options.reduce((unit, language) => {
            const text = unit.translations?.[language];
            if (text === undefined) return unit;
            return withTranslation(unit, language, {
              questions: text.questions.map((question) =>
                question.id === questionId && question.explanation !== undefined
                  ? { ...question, feedback: question.explanation }
                  : question,
              ),
            });
          }, saved),
    ),
  };
}

// The unit with its Translation into the Language as the original, with the addition, written in the Language; the
// old original becomes the Translation into its own Language, trimmed.
function promoted<K extends UnitKind>(kind: K, before: Units[K], after: Units[K], language: Language): Units[K] {
  const { writtenIn: _writtenIn, translations, ...original } = after;
  return {
    ...(overlaid(original, trimmed(kind, before, after, translations?.[language])) as object),
    writtenIn: language,
    ...translationsField([[languageOf(kind, before), trimmed(kind, before, after, textOf(kind, before))]]),
  } as Units[K];
}

// The unit with the addition on its original, `writtenIn` pinned to the Language it was in (so Han detection can't
// flip it for a Chinese Hint), and every Translation trimmed.
function keptOnOriginal<K extends UnitKind>(kind: K, before: Units[K], after: Units[K]): Units[K] {
  const { writtenIn: _writtenIn, translations, ...original } = after;
  return {
    ...original,
    writtenIn: languageOf(kind, before),
    ...translationsField(
      Object.entries(translations ?? {}).map(([other, translation]) => [
        other,
        trimmed(kind, before, after, translation),
      ]),
    ),
  } as Units[K];
}

// What of a version of the unit before the addition still translates it after: the texts whose original is
// unchanged, so neither the addition nor any text it replaced (an older simpler version). Nothing when that is no
// longer a text of the unit's shape.
function trimmed<K extends UnitKind>(kind: K, before: Units[K], after: Units[K], version: Json): Json {
  return asTextOf(kind, stillTranslates(textOf(kind, before), textOf(kind, after), version));
}

// The `translations` field holding the versions kept, by Language; none when no version is left.
function translationsField(kept: [string, Json][]): { translations?: Record<string, Json> } {
  const left = kept.filter(([, version]) => version !== undefined);
  return left.length === 0 ? {} : { translations: Object.fromEntries(left) };
}
