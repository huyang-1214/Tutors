import { createContext, useContext, useMemo, useState, type ReactElement, type ReactNode } from "react";
import type { SessionView } from "../../../shared/schemas";
import { otherLanguage } from "../../../shared/translations";
import { useLanguage, useStrings } from "../language";
import type { LiveSession } from "../useSession";

type Visit = { dismissed: boolean; dismiss: () => void };

const VisitContext = createContext<Visit | null>(null);

// One visit to a Session page: "Not now" hides the banner on every screen of the page until it is opened again.
// Without it, as in most component tests, each banner remembers its own "Not now".
export function TranslationVisit({ children }: { children: ReactNode }): ReactElement {
  const [dismissed, setDismissed] = useState(false);
  const visit = useMemo<Visit>(() => ({ dismissed, dismiss: () => setDismissed(true) }), [dismissed]);
  return <VisitContext value={visit}>{children}</VisitContext>;
}

// The offer to translate the Session's pieces not in the current Language, while there are some; while a translation
// runs, its progress instead, as most screens show only their own commands' busy messages. The pieces are in the
// other Language, as there are two.
export function TranslationBanner({
  view,
  send,
}: {
  view: SessionView;
  send: LiveSession["send"];
}): ReactElement | null {
  const strings = useStrings().shell.translation;
  const [language] = useLanguage();
  const visit = useContext(VisitContext);
  const [dismissedHere, setDismissedHere] = useState(false);
  const dismissed = visit?.dismissed ?? dismissedHere;
  const { translation, busy } = view;
  if (busy?.command.type === "translateSession") {
    const { progress } = busy;
    return (
      <section className="translation-banner" aria-label={strings.label}>
        <span className="muted">⏳ {busy.message}</span>
        {progress !== undefined && (
          // The stripes move while a piece is being translated, which takes a while, so the bar never looks stuck.
          <div
            className="translation-progress"
            role="progressbar"
            aria-label={busy.message}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
          >
            <div
              className="translation-progress-done"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        )}
      </section>
    );
  }
  if (translation === null || dismissed) return null;
  const from = strings.languages[otherLanguage(language)];
  const to = strings.languages[language];
  return (
    <section className="translation-banner" aria-label={strings.label}>
      <span>{strings.offer(from, to, translation.missingPieces, translation.minutes)}</span>
      <button
        type="button"
        className="primary-button"
        disabled={busy !== null}
        onClick={() => void send({ type: "translateSession" })}
      >
        {strings.translate}
      </button>
      <button
        type="button"
        className="link-button"
        onClick={() => (visit === null ? setDismissedHere(true) : visit.dismiss())}
      >
        {strings.notNow}
      </button>
    </section>
  );
}
