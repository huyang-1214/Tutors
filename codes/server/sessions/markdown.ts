// The Markdown files the store renders into a Session folder from its records.
import { ideaStandingOf, wasQuestionMissed } from "../../shared/grillLimits";
import { statusIcons } from "../../shared/levels";
import type { GlossaryTerm, GrillProgress, GrillSummary, Language, Question, Session } from "../../shared/schemas";
import { stringsFor, type Strings } from "../../shared/strings";

type SummaryStrings = Strings["server"]["summary"];

// `GLOSSARY.md`: the Session glossary as Claude's /wait-what reads it, so "simpler" uses the learner's vocabulary.
// Always English: Claude reads it, not the learner.
export function renderGlossaryFile(glossary: readonly GlossaryTerm[]): string {
  const strings = stringsFor("en").server.summary;
  return `# Session glossary\n\n${glossary.length === 0 ? "No terms yet." : glossaryText(glossary, strings)}\n`;
}

// `grill/summary.md`: the Summary as the Summary screen shows it, to keep or share outside the app, with its fixed
// text in `language`.
export function renderSummaryFile(
  session: Session,
  grill: GrillProgress,
  summary: GrillSummary,
  language: Language,
): string {
  const { labels, server } = stringsFor(language);
  const strings = server.summary;
  const titleOf = (ideaId: string) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
  const titlesOf = (question: Question) => question.ideaIds.map(titleOf).join(server.ideaSeparator);
  const questions = grill.rounds.flatMap((round) =>
    round.questions.map((question, index) => ({ round, question, number: index + 1 })),
  );
  const mistakes = questions.filter(({ question }) => wasQuestionMissed(question));

  const ideas = session.ideas.map((idea) => {
    const { status, level } = ideaStandingOf(grill, idea.id);
    const takeaway = summary.takeaways.find(({ ideaId }) => ideaId === idea.id)?.takeaway;
    const standing = `- ${statusIcons[status]} ${strings.ideaStanding(idea.title, labels.statusNames[status], labels.levelNames[level])}`;
    return takeaway === undefined ? standing : strings.withTakeaway(standing, takeaway);
  });

  const mistakeBlocks = mistakes.map(({ round, question, number }) =>
    [
      `### ${strings.mistakeHeading(round.number, number, titlesOf(question))}`,
      strings.question(question.text),
      strings.yourAnswer(answerText(question, strings)),
      ...(question.feedback === undefined ? [] : [strings.correction(question.feedback)]),
      ...(question.quote === undefined
        ? []
        : [blockQuote(question.quote.text), strings.source(question.quote.location)]),
    ].join("\n\n"),
  );

  const roundBlocks = grill.rounds.map((round) => {
    const heading = `### ${strings.roundHeading(round.number, round.kind === "final", round.questions.length)}`;
    const entries = round.questions.map((question, index) => {
      const verdicts = (question.verdicts ?? []).map(({ ideaId, verdict }) =>
        question.ideaIds.length === 1
          ? labels.verdictNames[verdict]
          : strings.ideaVerdict(titleOf(ideaId), labels.verdictNames[verdict]),
      );
      const hints = question.hints.length;
      const marks = [...verdicts, ...(hints === 0 ? [] : [strings.hints(hints)])];
      return [
        strings.questionEntry(index + 1, labels.levelNames[question.level], titlesOf(question), question.text),
        strings.answer(answerText(question, strings)),
        ...(marks.length === 0 ? [] : [marks.join(" · ")]),
      ].join("\n\n");
    });
    return [heading, ...entries].join("\n\n");
  });

  const sideQuestions = grill.sideQuestions.map(({ question, answer, location, isHint }) =>
    [
      `**🙋 ${question}**`,
      isHint === true ? strings.hintAnswer(answer) : answer,
      ...(location === undefined ? [] : [strings.source(location)]),
    ].join("\n\n"),
  );

  const sections = [
    `# ${strings.title(session.title, grill.stage === "finished")}`,
    `## ${strings.directions}`,
    session.directions.trim() === "" ? strings.noDirections : session.directions.trim(),
    `## ${strings.overview}`,
    summary.overview,
    `## ${strings.keyIdeas}`,
    ideas.join("\n"),
    `## ${strings.mistakes}`,
    ...(mistakeBlocks.length === 0 ? [strings.none] : mistakeBlocks),
    `## ${strings.glossary}`,
    session.glossary.length === 0 ? strings.noTerms : glossaryText(session.glossary, strings),
    `## ${strings.history}`,
    ...(roundBlocks.length === 0 ? [strings.noRounds] : roundBlocks),
    `## ${strings.sideQuestions}`,
    ...(sideQuestions.length === 0 ? [strings.none] : sideQuestions),
  ];
  return `${sections.join("\n\n")}\n`;
}

function glossaryText(glossary: readonly GlossaryTerm[], strings: SummaryStrings): string {
  return glossary
    .map(({ term, definition, source }) =>
      [strings.term(term), definition, ...(source === undefined ? [] : [strings.source(source)])].join("\n"),
    )
    .join("\n\n");
}

// A Give up has no Answer; an open Question none yet.
function answerText(question: Question, strings: SummaryStrings): string {
  if (question.answer !== undefined) return question.answer;
  return question.gaveUp ? strings.gaveUp : strings.notAnswered;
}

function blockQuote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}
