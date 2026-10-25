import type { ReactElement } from "react";
import { countedVerdict } from "../../../shared/grillLimits";
import type { Question, Session, SessionView, Verdict } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { VerdictBadge } from "./levels";
import { MathText } from "./MathText";
import { SimplerText } from "./SimplerText";
import { SourceLink } from "./SourceViewer";

// Worst first: the card takes the colour of the worst Verdict.
const verdictOrder: Verdict[] = ["gave-up", "wrong", "partial", "correct"];

// A closed Question's Verdicts, feedback and the quote that settles it, with its location opening the source viewer,
// then "Say that again, simpler" on the feedback.
export function Feedback({
  question,
  session,
  busy,
  send,
}: {
  question: Question;
  session: Session;
  busy: SessionView["busy"];
  send: LiveSession["send"];
}): ReactElement {
  const strings = useStrings().grill;
  const hinted = question.hints.length > 0;
  const verdicts = question.verdicts ?? [];
  // A correct Answer after a Hint counts as partial, so it is coloured as one.
  const counted = verdicts.map(({ verdict }) => countedVerdict(verdict, question));
  const worst = verdictOrder.find((verdict) => counted.includes(verdict)) ?? "correct";
  const titleOf = (ideaId: string) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
  return (
    <div className={`feedback feedback-${worst}`}>
      <p>
        {verdicts.map(({ ideaId, verdict }) => (
          <span key={ideaId} className="feedback-verdict">
            <VerdictBadge verdict={verdict} />
            {verdicts.length > 1 && (
              <>
                {" "}
                <MathText text={titleOf(ideaId)} glossary={session.glossary} />
              </>
            )}
            {verdict === "correct" && hinted && strings.correctWithHint}
          </span>
        ))}
      </p>
      {question.feedback !== undefined && (
        <p>
          <MathText text={question.feedback} glossary={session.glossary} />
        </p>
      )}
      {question.quote !== undefined && (
        <div className="feedback-quote">
          “<MathText text={question.quote.text} glossary={session.glossary} />”{" "}
          <SourceLink session={session} location={question.quote.location} quote={question.quote.text} />
        </div>
      )}
      {question.feedback !== undefined && (
        <SimplerText
          simpler={question.simplerFeedback}
          command={{ type: "simplify", target: { kind: "feedback", questionId: question.id } }}
          session={session}
          busy={busy}
          send={send}
        />
      )}
    </div>
  );
}
