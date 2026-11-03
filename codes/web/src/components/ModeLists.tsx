// A Mode page's lists: every Session in the open Sessions folder, grouped by where it stands in this Mode. In progress
// rows continue it, Not started rows start this Mode on it, and Finished rows open it, each in this Mode; every row has
// "⧉ copy" (Home's form copying it) and "🗑 delete". Then damaged folders; with no Sessions, "＋ New session" leads to
// Home, where Sessions are made.
import { useState, type ReactElement } from "react";
import type { HomeData, Mode, SessionListItem } from "../../../shared/schemas";
import { useStrings } from "../language";
import { localDate } from "../localDate";
import { copyPagePath, homePath, navigate, sessionPagePath } from "../router";
import { isFinishedIn, progressText } from "../sessionProgress";
import { DeleteSessionDialog } from "./DeleteSessionDialog";

// `onChanged` reloads the page once a Session is deleted.
export function ModeLists({
  mode,
  home,
  onChanged = () => {},
}: {
  mode: Mode;
  home: HomeData;
  onChanged?: () => void;
}): ReactElement {
  const strings = useStrings().home.lists;
  const [deleting, setDeleting] = useState<SessionListItem | null>(null);
  // A Session's `modes` are those it has started, or, until one starts, the one it was made in: a Session still being
  // read is in progress there.
  const started = home.sessions.filter(({ modes }) => modes.includes(mode));
  // Each group's rows open the Session in this Mode, the button saying so before its title; opening one not started
  // starts the Mode on it.
  const groups = [
    {
      key: "inProgress",
      heading: strings.inProgress,
      button: strings.continue,
      sessions: started.filter((item) => !isFinishedIn(mode, item)),
    },
    {
      key: "notStarted",
      heading: strings.notStarted,
      button: strings.startIn[mode],
      sessions: home.sessions.filter(({ modes }) => !modes.includes(mode)),
    },
    {
      key: "finished",
      heading: strings.finished,
      button: "",
      sessions: started.filter((item) => isFinishedIn(mode, item)),
    },
  ];
  return (
    <>
      {groups.map(
        ({ key, heading, button, sessions }) =>
          sessions.length > 0 && (
            <section key={key} className="mode-sessions">
              <h2>{heading}</h2>
              <ul>
                {sessions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => navigate(sessionPagePath(item.id, mode))}
                    >
                      {button}
                      <strong>{item.title}</strong>
                    </button>
                    <span className="muted">
                      {" "}
                      · {progressText(item, strings)} · {localDate(item.updatedAt)} ·{" "}
                    </span>
                    <button type="button" className="link-button" onClick={() => navigate(copyPagePath(item.id))}>
                      {strings.copy}
                    </button>
                    <span className="muted"> · </span>
                    <button type="button" className="link-button" onClick={() => setDeleting(item)}>
                      {strings.delete}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {home.damagedFolders.length > 0 && (
        <ul className="damaged-folders">
          {home.damagedFolders.map(({ folder, problem }) => (
            <li key={folder} className="problem">
              ⚠ <strong>{folder}</strong>
              {strings.damaged}
              {problem}
            </li>
          ))}
        </ul>
      )}
      {home.sessions.length === 0 && (
        <div className="no-sessions">
          {home.damagedFolders.length === 0 && <p className="muted">{strings.noSessions}</p>}
          <button type="button" className="primary-button" onClick={() => navigate(homePath)}>
            {strings.newSession}
          </button>
        </div>
      )}
      {deleting !== null && (
        <DeleteSessionDialog
          session={deleting}
          sessionsRoot={home.sessionsRoot}
          onCancel={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
