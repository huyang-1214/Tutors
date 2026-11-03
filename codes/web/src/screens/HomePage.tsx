import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { CopyPrefill, HomeData, Mode } from "../../../shared/schemas";
import { fetchCopyPrefill, fetchHomeData } from "../api";
import { NewSessionForm } from "../components/NewSessionForm";
import { SessionsFolderBar } from "../components/SessionsFolderBar";
import { useProblemOf, useStrings } from "../language";
import { localDate } from "../localDate";
import { modePagePath, navigate, sessionPagePath } from "../router";
import { isFinishedIn, modeProgressText } from "../sessionProgress";

const modes: readonly Mode[] = ["learn", "grill"];
// The Continue list's most rows; each Mode's page lists them all.
const maxContinueRows = 5;

// The page the app opens on, where Sessions are made, "start first": the Sessions folder bar, the new-Session form
// (its Start buttons choosing the Mode), then a row for each Mode in progress in the open Sessions folder's Sessions,
// newest first, or how it works before there are any. With `copyFrom` it is "Copy as new session": the form copies
// that Session, and the folder bar is hidden, since the copy goes beside its original.
export function HomePage({ copyFrom }: { copyFrom?: string }): ReactElement {
  const { home: strings } = useStrings();
  const problemOf = useProblemOf();
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [prefill, setPrefill] = useState<CopyPrefill | null>(null);
  // Kept as the error, so its message follows the Language.
  const [prefillFailure, setPrefillFailure] = useState<{ error: unknown } | null>(null);
  // Bumped after a Sessions folder change, to load Home for the folder now open.
  const [loads, setLoads] = useState(0);
  const reload = useCallback(() => setLoads((count) => count + 1), []);

  useEffect(() => {
    let current = true;
    fetchHomeData().then(
      (data) => {
        if (!current) return;
        setHome(data);
        setLoadFailed(false);
      },
      () => current && setLoadFailed(true),
    );
    return () => {
      current = false;
    };
  }, [loads]);

  useEffect(() => {
    if (copyFrom === undefined) return;
    let current = true;
    fetchCopyPrefill(copyFrom).then(
      (data) => current && setPrefill(data),
      (error: unknown) => current && setPrefillFailure({ error }),
    );
    return () => {
      current = false;
    };
  }, [copyFrom]);

  const copying = copyFrom !== undefined;
  return (
    <div className="home">
      {home !== null && !copying && <SessionsFolderBar folders={home.sessionsFolders} onChanged={reload} />}
      <section className="hero">
        <h1>{copying ? strings.copyHeroTitle : strings.heroTitle}</h1>
        <p className="muted">{strings.heroSubtitle}</p>
      </section>
      {loadFailed && <p className="problem">{strings.homeLoadFailed}</p>}
      {prefillFailure !== null && copyFrom !== undefined && (
        <p className="problem">{strings.prefillFailed(copyFrom, problemOf(prefillFailure.error))}</p>
      )}
      {home !== null && (
        <>
          {!copying ? (
            <NewSessionForm home={home} />
          ) : (
            prefill !== null && <NewSessionForm home={home} prefill={prefill} />
          )}
          {home.sessions.length === 0 ? <HowItWorks /> : <ContinueList home={home} />}
        </>
      )}
    </div>
  );
}

function HowItWorks(): ReactElement {
  const strings = useStrings().home.homeLists;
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

// A row per Mode a Session hasn't finished, Learn's before Grill's, then links to each Mode's page for the rest.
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
          <h2>{strings.homeLists.continueHeading}</h2>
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
          <button key={mode} type="button" className="link-button" onClick={() => navigate(modePagePath(mode))}>
            {strings.homeLists.allSessions[mode]}
          </button>
        ))}
      </p>
    </>
  );
}
