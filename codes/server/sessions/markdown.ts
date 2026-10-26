// The Markdown files the store renders into a Session folder from its records.
import {
  ideaStandingOf,
  isChoiceQuestion,
  optionsAt,
  wasQuestionMissed,
  type ChoiceQuestion,
} from "../../shared/grillLimits";
import { statusIcons } from "../../shared/levels";
import type { GlossaryTerm, GrillProgress, GrillSummary, Language, Question, Session } from "../../shared/schemas";
import { stringsFor, type Strings } from "../../shared/strings";

type SummaryText = Strings["server"]["summary"];

// `GLOSSARY.md`: the Session glossary as Claude's /wait-what reads it, so "simpler" uses the learner's vocabulary.
// Always English: Claude reads it, not the learner.
export function renderGlossaryFile(glossary: readonly GlossaryTerm[]): string {
  const summaryText = stringsFor("en").server.summary;
  return `# Session glossary\n\n${glossary.length === 0 ? summaryText.noTerms : glossaryText(glossary, summaryText)}\n`;
}

// `grill/summary.md`: the Summary as the Summary screen shows it, to keep or share outside the app, with its fixed
// text in `language`: the Summary screen's own words, and the file's few more.
export function renderSummaryFile(
  session: Session,
  grill: GrillProgress,
  summary: GrillSummary,
  language: Language,
): string {
  const { labels, shell: shellText, grill: grillText, server } = stringsFor(language);
  const summaryText = server.summary;
  const titleOf = (ideaId: string) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
  const titlesOf = (question: Question) => question.ideaIds.map(titleOf).join(labels.ideaSeparator);
  const optionsText = (question: ChoiceQuestion, indexes: readonly number[]) =>
    optionsAt(question, indexes).join(grillText.optionSeparator);
  // A choice Answer is the options picked. A Give up has no Answer; an open Question none yet.
  const answerText = (question: Question) => {
    if (question.answer !== undefined) return question.answer;
    if (isChoiceQuestion(question) && question.picked !== undefined) return optionsText(question, question.picked);
    return question.gaveUp ? grillText.gaveUpAnswer : grillText.notAnsweredYet;
  };
  const questions = grill.rounds.flatMap((round) =>
    round.questions.map((question, index) => ({ round, question, number: index + 1 })),
  );
  const mistakes = questions.filter(({ question }) => wasQuestionMissed(question));

  const ideas = session.ideas.map((idea) => {
    const { status, level } = ideaStandingOf(grill, idea.id);
    const takeaway = summary.takeaways.find(({ ideaId }) => ideaId === idea.id)?.takeaway;
    const standing = `- ${statusIcons[status]} ${summaryText.ideaStanding(idea.title, labels.statusNames[status], labels.levelNames[level])}`;
    return takeaway === undefined ? standing : summaryText.withTakeaway(standing, takeaway);
  });

  const mistakeBlocks = mistakes.map(({ round, question, number }) =>
    [
      `### ${grillText.roundAndQuestion(round.number, number)} · ${titlesOf(question)}`,
      summaryText.question(question.text),
      summaryText.yourAnswer(answerText(question)),
      ...(isChoiceQuestion(question) ? [summaryText.rightAnswer(optionsText(question, question.correctIndexes))] : []),
      ...(question.feedback === undefined ? [] : [summaryText.correction(question.feedback)]),
      ...(question.quote === undefined
        ? []
        : [blockQuote(question.quote.text), summaryText.source(question.quote.location)]),
    ].join("\n\n"),
  );

  const roundBlocks = grill.rounds.map((round) => {
    const heading = `### ${grillText.roundLine(round.number, round.kind === "final", round.questions.length)}`;
    const entries = round.questions.map((question, index) => {
      const verdicts = (question.verdicts ?? []).map(({ ideaId, verdict }) =>
        question.ideaIds.length === 1
          ? labels.verdictNames[verdict]
          : summaryText.ideaVerdict(titleOf(ideaId), labels.verdictNames[verdict]),
      );
      const hints = question.hints.length;
      const marks = [...verdicts, ...(hints === 0 ? [] : [summaryText.hints(hints)])];
      return [
        summaryText.questionEntry(index + 1, labels.levelNames[question.level], titlesOf(question), question.text),
        summaryText.answer(answerText(question)),
        ...(marks.length === 0 ? [] : [marks.join(" · ")]),
      ].join("\n\n");
    });
    return [heading, ...entries].join("\n\n");
  });

  const sideQuestions = grill.sideQuestions.map(({ question, answer, location, isHint }) =>
    [
      `**🙋 ${question}**`,
      `${isHint === true ? shellText.sideQuestions.hint : ""}${answer}`,
      ...(location === undefined ? [] : [summaryText.source(location)]),
    ].join("\n\n"),
  );

  const sections = [
    `# ${session.title} · ${grill.stage === "finished" ? grillText.finished : grillText.summarySoFar}`,
    `## ${grillText.directionsHeading}`,
    session.directions.trim() === "" ? shellText.noDirections : session.directions.trim(),
    `## ${grillText.overviewHeading}`,
    summary.overview,
    `## ${grillText.keyIdeasHeading}`,
    ideas.join("\n"),
    `## ${grillText.mistakesHeading}`,
    ...(mistakeBlocks.length === 0 ? [grillText.none] : mistakeBlocks),
    `## ${shellText.glossary.heading}`,
    session.glossary.length === 0 ? summaryText.noTerms : glossaryText(session.glossary, summaryText),
    `## ${grillText.historyHeading}`,
    ...(roundBlocks.length === 0 ? [summaryText.noRounds] : roundBlocks),
    `## ${grillText.sideQuestionsHeading}`,
    ...(sideQuestions.length === 0 ? [grillText.none] : sideQuestions),
  ];
  return `${sections.join("\n\n")}\n`;
}

function glossaryText(glossary: readonly GlossaryTerm[], summaryText: SummaryText): string {
  return glossary
    .map(({ term, definition, source }) =>
      [summaryText.term(term), definition, ...(source === undefined ? [] : [summaryText.source(source)])].join("\n"),
    )
    .join("\n\n");
}

function blockQuote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}
