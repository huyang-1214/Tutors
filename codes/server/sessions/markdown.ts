// The Markdown files the store renders into a Session folder from its records.
import { ideaStandingOf, wasQuestionMissed } from "../../shared/grillLimits";
import { levelNames, statusIcons, verdictLabels } from "../../shared/levels";
import type {
  GlossaryTerm,
  GrillProgress,
  GrillSummary,
  Question,
  Session,
  SourceLocation,
} from "../../shared/schemas";

// `GLOSSARY.md`: the Session glossary as Claude's /wait-what reads it, so "simpler" uses the learner's vocabulary.
export function renderGlossaryFile(glossary: readonly GlossaryTerm[]): string {
  return `# Session glossary\n\n${glossary.length === 0 ? "No terms yet." : glossaryText(glossary)}\n`;
}

// `grill/summary.md`: the Summary as the Summary screen shows it, to keep or share outside the app.
export function renderSummaryFile(session: Session, grill: GrillProgress, summary: GrillSummary): string {
  const titleOf = (ideaId: string) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
  const questions = grill.rounds.flatMap((round) =>
    round.questions.map((question, index) => ({ round, question, number: index + 1 })),
  );
  const mistakes = questions.filter(({ question }) => wasQuestionMissed(question));

  const ideas = session.ideas.map((idea) => {
    const { status, level } = ideaStandingOf(grill, idea.id);
    const takeaway = summary.takeaways.find(({ ideaId }) => ideaId === idea.id)?.takeaway;
    const standing = `- ${statusIcons[status]} **${idea.title}** (${status} · ${levelNames[level]})`;
    return takeaway === undefined ? standing : `${standing}: ${takeaway}`;
  });

  const mistakeBlocks = mistakes.map(({ round, question, number }) =>
    [
      `### Round ${round.number}, Q${number} · ${question.ideaIds.map(titleOf).join(", ")}`,
      `**Question:** ${question.text}`,
      `**Your answer:** ${answerText(question)}`,
      ...(question.feedback === undefined ? [] : [`**Correction:** ${question.feedback}`]),
      ...(question.quote === undefined
        ? []
        : [blockQuote(question.quote.text), `_Source_: ${locationText(question.quote.location)}`]),
    ].join("\n\n"),
  );

  const roundBlocks = grill.rounds.map((round) => {
    const count = `${round.questions.length} question${round.questions.length === 1 ? "" : "s"}`;
    const heading = `### Round ${round.number}${round.kind === "final" ? " · Final round" : ""} · ${count}`;
    const entries = round.questions.map((question, index) => {
      const ideaTitles = question.ideaIds.map(titleOf);
      const verdicts = (question.verdicts ?? []).map(({ ideaId, verdict }) =>
        question.ideaIds.length === 1 ? verdictLabels[verdict] : `${titleOf(ideaId)}: ${verdictLabels[verdict]}`,
      );
      const hints = question.hints.length;
      const marks = [...verdicts, ...(hints === 0 ? [] : [`${hints} hint${hints === 1 ? "" : "s"}`])];
      return [
        `**Q${index + 1}** (${levelNames[question.level]} · ${ideaTitles.join(", ")}): ${question.text}`,
        `Answer: ${answerText(question)}`,
        ...(marks.length === 0 ? [] : [marks.join(" · ")]),
      ].join("\n\n");
    });
    return [heading, ...entries].join("\n\n");
  });

  const sideQuestions = grill.sideQuestions.map(({ question, answer, location, isHint }) =>
    [
      `**🙋 ${question}**`,
      `${isHint === true ? "(A hint, since it's about an open question) " : ""}${answer}`,
      ...(location === undefined ? [] : [`_Source_: ${locationText(location)}`]),
    ].join("\n\n"),
  );

  const sections = [
    `# ${session.title} · ${grill.stage === "finished" ? "🎉 Finished" : "📝 Summary so far"}`,
    "## Directions",
    session.directions.trim() === "" ? "(none)" : session.directions.trim(),
    "## Overview",
    summary.overview,
    "## Key ideas",
    ideas.join("\n"),
    "## Mistakes and corrections",
    ...(mistakeBlocks.length === 0 ? ["None."] : mistakeBlocks),
    "## Glossary",
    session.glossary.length === 0 ? "No terms yet." : glossaryText(session.glossary),
    "## Question and answer history",
    ...(roundBlocks.length === 0 ? ["No rounds yet."] : roundBlocks),
    "## Side questions",
    ...(sideQuestions.length === 0 ? ["None."] : sideQuestions),
  ];
  return `${sections.join("\n\n")}\n`;
}

function glossaryText(glossary: readonly GlossaryTerm[]): string {
  return glossary
    .map(({ term, definition, source }) =>
      [`**${term}**:`, definition, ...(source === undefined ? [] : [`_Source_: ${locationText(source)}`])].join("\n"),
    )
    .join("\n\n");
}

// A Give up has no Answer; an open Question none yet.
function answerText(question: Question): string {
  if (question.answer !== undefined) return question.answer;
  return question.gaveUp ? "— I don't know —" : "— not answered yet —";
}

function blockQuote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function locationText({ file, page, slide, sheet, heading }: SourceLocation): string {
  const parts = [file];
  if (page !== undefined) parts.push(`page ${page}`);
  if (slide !== undefined) parts.push(`slide ${slide}`);
  if (sheet !== undefined) parts.push(`sheet ${sheet}`);
  if (heading !== undefined) parts.push(heading);
  return parts.join(", ");
}
