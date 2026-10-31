import { useEffect, useState, type ReactElement } from "react";
import type { HomeData, Mode } from "../../../shared/schemas";
import { fetchHomeData } from "../api";
import { SavePagesDialog } from "../components/SavePagesDialog";
import { useStrings } from "../language";
import { localDate } from "../localDate";
import { homePath, navigate, sessionPagePath } from "../router";
import { isFinishedIn, modeProgressText } from "../sessionProgress";

const modes: readonly Mode[] = ["learn", "grill"];
// The Continue list's most rows; each Mode's home lists them all.
const maxContinueRows = 5;

// The page the app opens on: a card per Mode leading to its new-Session form, then a row for each Mode in progress in
// the open Sessions folder's Sessions, newest first, or how it works before there are any. Below the cards,
// "💾 Save pages from a link…" saves a link's pages as a Page set, without a Session.
export function WelcomePage(): ReactElement {
  const { home: strings, shell } = useStrings();
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [savingPages, setSavingPages] = useState(false);

  useEffect(() => {
    let current = true;
    fetchHomeData().then(
      (data) => current && setHome(data),
      () => current && setLoadFailed(true),
    );
    return () => {
      current = false;
    };
  }, []);

  const modeNames: Record<Mode, string> = { learn: shell.learnButton, grill: shell.grillButton };
  return (
    <div className="home welcome">
      <section className="hero">
        <h1>{strings.welcome.title}</h1>
        <p className="muted">{strings.welcome.tagline}</p>
      </section>
      <div className="mode-cards">
        {modes.map((mode) => (
          <section key={mode} className="mode-card">
            <h2>{modeNames[mode]}</h2>
            <p className="muted">{strings.welcome.modeCards[mode]}</p>
            <button type="button" className="primary-button" onClick={() => navigate(homePath(mode))}>
              {strings.welcome.newSession[mode]}
            </button>
          </section>
        ))}
      </div>
      <p className="save-pages-entry">
        <button type="button" className="link-button" onClick={() => setSavingPages(true)}>
          {strings.pageSet.saveFromLink}
        </button>
      </p>
      {savingPages && <SavePagesDialog onClose={() => setSavingPages(false)} />}
      {loadFailed && <p className="problem">{strings.homeLoadFailed}</p>}
      {home !== null && (home.sessions.length === 0 ? <HowItWorks /> : <ContinueList home={home} />)}
    </div>
  );
}

function HowItWorks(): ReactElement {
  const strings = useStrings().home.welcome;
  return (
    <section className="how-it-works">
      <h2>{strings.howItWorks}</h2>
      <ol>
        {strings.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

// A row per Mode a Session hasn't finished, Learn's before Grill's, then links to each Mode's home for the rest.
function ContinueList({ home }: { home: HomeData }): ReactElement {
  const strings = useStrings().home;
  const rows = home.sessions
    .flatMap((item) =>
      modes.filter((mode) => item.modes.includes(mode) && !isFinishedIn(mode, item)).map((mode) => ({ item, mode })),
    )
    .slice(0, maxContinueRows);
  return (
    <>
      {rows.length > 0 && (
        <section className="continue-sessions">
          <h2>{strings.welcome.continueHeading}</h2>
          {rows.map(({ item, mode }) => (
            <button
              key={`${mode}-${item.id}`}
              type="button"
              className="continue-button"
              onClick={() => navigate(sessionPagePath(item.id, mode))}
            >
              ▶ <strong>{item.title}</strong>
              <span className="muted">
                {" "}
                · {modeProgressText(mode, item, strings.lists)} · {localDate(item.updatedAt)}
              </span>
            </button>
          ))}
        </section>
      )}
      <p className="all-sessions">
        {modes.map((mode) => (
          <button key={mode} type="button" className="link-button" onClick={() => navigate(homePath(mode))}>
            {strings.welcome.allSessions[mode]}
          </button>
        ))}
      </p>
    </>
  );
}
