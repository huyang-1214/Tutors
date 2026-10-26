import { createContext, useContext, useMemo, useState, type ReactElement, type ReactNode } from "react";
import type { Language, SessionView } from "../../../shared/schemas";
import { useLanguage, useStrings } from "../language";
import type { LiveSession } from "../useSession";

const otherLanguages = { en: "zh", zh: "en" } as const satisfies Record<Language, Language>;

type Visit = { dismissed: boolean; dismiss: () => void };

const VisitContext = createContext<Visit | null>(null);

// One visit to a Session page: "Not now" hides the banner on every screen of the page until it is opened again.
// Without it, as in most component tests, each banner remembers its own "Not now".
export function TranslationVisit({ children }: { children: ReactNode }): ReactElement {
  const [dismissed, setDismissed] = useState(false);
  const visit = useMemo<Visit>(() => ({ dismissed, dismiss: () => setDismissed(true) }), [dismissed]);
  return <VisitContext value={visit}>{children}</VisitContext>;
}

// The offer to translate the Session's pieces not in the current Language, while there are some and no translation
// is running. The pieces are in the other Language, as there are two.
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
  if (translation === null || dismissed || busy?.command.type === "translateSession") return null;
  const from = strings.languages[otherLanguages[language]];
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
