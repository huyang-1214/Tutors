import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactElement } from "react";
import { isBriefingEditable } from "../../../shared/modes";
import type { KeyIdea, Mode, SessionCommand, SessionView } from "../../../shared/schemas";
import { EditableMathText } from "../components/EditableMathText";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";
import { SimplerText } from "../components/SimplerText";
import { StartOverButton } from "../components/StartOverDialog";
import { TranslationBanner } from "../components/TranslationBanner";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";

// A Key idea as its card shows it. `key` stays the same once the server numbers an added idea, so the card keeps its
// place and focus; `id` is absent until then.
type Card = { key: string; id?: string; title: string; description: string };

// The Briefing Claude wrote, shared by both Modes, with its Key ideas editable until either Mode goes past its
// Briefing: each change is saved when the learner leaves the field. In Learn, `firstIdeaId` is the idea to learn
// first ("📘 Learn this" from Grill).
export function BriefingScreen({
  mode,
  view,
  send,
  firstIdeaId,
}: {
  mode: Mode;
  view: SessionView;
  // Resolves to null when the command didn't reach the server.
  send: LiveSession["send"];
  firstIdeaId?: string;
}): ReactElement {
  const { briefing: briefingText, shell } = useStrings();
  const { session } = view;
  const busy = view.busy !== null;
  const editable = isBriefingEditable(view.grill, view.learn);

  // The cards follow the saved ideas whenever those change on the server.
  const savedIdeas = JSON.stringify(session.ideas);
  const [syncedIdeas, setSyncedIdeas] = useState(savedIdeas);
  const [cards, setCards] = useState<Card[]>(() => cardsFor(session.ideas, []));
  if (syncedIdeas !== savedIdeas) {
    setSyncedIdeas(savedIdeas);
    setCards(cardsFor(session.ideas, cards));
  }

  // Saves run one after another, and Start waits for them, so the server sees them in order.
  const pendingSave = useRef<Promise<unknown>>(Promise.resolve());
  const lastSent = useRef(JSON.stringify(editsOf(cardsFor(session.ideas, []))));
  const save = (next: Card[]) => {
    const ideas = editsOf(next);
    const sent = JSON.stringify(ideas);
    // At least one idea stays: the server would refuse an empty list.
    if (ideas.length === 0 || sent === lastSent.current) return;
    lastSent.current = sent;
    pendingSave.current = pendingSave.current.then(async () => {
      // A save that didn't reach the server (shown as the page's problem) is sent again on the next change.
      if ((await send({ type: "updateBriefing", ideas })) === null) lastSent.current = "";
    });
  };
  // The cards as last changed, for a press that first leaves a field: leaving it changes the cards before the press acts.
  const latest = useRef(cards);
  useEffect(() => {
    latest.current = cards;
  });
  const update = (next: Card[]) => {
    latest.current = next;
    setCards(next);
    save(next);
  };
  const change = (key: string, field: "title" | "description", value: string) =>
    update(latest.current.map((card) => (card.key === key ? { ...card, [field]: value } : card)));
  const remove = (key: string) => update(latest.current.filter((card) => card.key !== key));

  const addedCount = useRef(0);
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const add = () => {
    const key = `added-${++addedCount.current}`;
    latest.current = [...latest.current, { key, title: "", description: "" }];
    setCards(latest.current);
    setAddedKey(key);
  };

  // Start locks the ideas, so it goes only once the edits are saved: a save that didn't reach the server is sent
  // again first, and if it still doesn't, nothing starts (the page shows the problem).
  const start = async () => {
    await pendingSave.current;
    if (lastSent.current === "") {
      save(latest.current);
      await pendingSave.current;
      if (lastSent.current === "") return;
    }
    await send(mode === "grill" ? { type: "acceptBriefing" } : { type: "learnAcceptBriefing", ideaId: firstIdeaId });
  };

  const namedCount = cards.filter(hasTitle).length;
  return (
    <>
      <SessionTopBar
        mode={mode}
        session={session}
        busy={view.busy}
        subtitle={briefingText.subtitle}
        send={send}
        startOver={<StartOverButton mode={mode} view={view} send={send} />}
      />
      <TranslationBanner view={view} send={send} />
      <div className="briefing">
        <ErrorBanner mode={mode} view={view} send={send} />
        <h2>{briefingText.heading}</h2>
        {session.briefing !== undefined && (
          <>
            <p>
              <MathText text={session.briefing.summary} glossary={session.glossary} />
            </p>
            <SimplerText
              simpler={session.briefing.simplerSummary}
              command={
                mode === "grill"
                  ? { type: "simplify", target: { kind: "briefing" } }
                  : { type: "learnSimplify", target: { kind: "briefing" } }
              }
              session={session}
              busy={view.busy}
              send={send}
            />
          </>
        )}
        <p className="muted">📄 {session.files.map((document) => document.name).join(briefingText.fileSeparator)}</p>

        <h3>{briefingText.keyIdeas(cards.length)}</h3>
        <p className="muted">
          {editable
            ? briefingText.editableHelp(briefingText.purposes[mode])
            : briefingText.lockedHelp(briefingText.purposes[mode])}
        </p>
        <ol className="idea-cards">
          {cards.map((card, index) => {
            const isLast = hasTitle(card) && namedCount === 1;
            return (
              <li key={card.key} className="idea-card">
                <div className="idea-title">
                  <span className="idea-number">{index + 1}</span>
                  {editable ? (
                    <>
                      <EditableMathText
                        value={card.title}
                        placeholder={briefingText.ideaTitle}
                        disabled={busy}
                        autoFocus={card.key === addedKey}
                        glossary={session.glossary}
                        onDone={(value) => change(card.key, "title", value)}
                      />
                      <PressButton
                        className="link-button idea-remove"
                        disabled={busy || isLast}
                        title={isLast ? briefingText.keepOne : undefined}
                        onPress={() => remove(card.key)}
                      >
                        {briefingText.remove}
                      </PressButton>
                    </>
                  ) : (
                    <MathText text={card.title} glossary={session.glossary} />
                  )}
                </div>
                <p>
                  {editable ? (
                    <EditableMathText
                      value={card.description}
                      placeholder={briefingText.ideaDescription}
                      multiline
                      disabled={busy}
                      glossary={session.glossary}
                      onDone={(value) => change(card.key, "description", value)}
                    />
                  ) : (
                    <MathText text={card.description} glossary={session.glossary} />
                  )}
                </p>
                <IdeaSources idea={session.ideas.find(({ id }) => id === card.id)} />
              </li>
            );
          })}
        </ol>
        {editable && (
          <PressButton className="link-button" disabled={busy} onPress={add}>
            {briefingText.addIdea}
          </PressButton>
        )}

        <h3>{shell.glossary.heading}</h3>
        <GlossaryList glossary={session.glossary} />

        <footer className="briefing-footer">
          {view.busy !== null && <span className="muted">⏳ {view.busy.message}</span>}
          <PressButton className="primary-button" disabled={busy} onPress={() => void start()}>
            {briefingText.start[mode]}
          </PressButton>
        </footer>
      </div>
    </>
  );
}

// Leaving a field turns it back into text, which moves the page: a press that left the field on mouse down could miss
// its button on mouse up. So this button keeps the focus where it is, and leaves the field (saving it) on click.
function PressButton({
  onPress,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "onMouseDown" | "type"> & {
  onPress: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      {...props}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        onPress();
      }}
    />
  );
}

// A card's footer: where the idea comes from, or what happens to an added one.
function IdeaSources({ idea }: { idea: KeyIdea | undefined }): ReactElement {
  const { briefing: briefingText, labels } = useStrings();
  if (idea?.notInDocuments === true) {
    return <p className="idea-sources problem">{briefingText.notInDocuments}</p>;
  }
  if (idea === undefined || idea.sources.length === 0) {
    return <p className="idea-sources muted">{briefingText.sourcesLater}</p>;
  }
  return (
    <p className="idea-sources muted">
      {idea.sources.map((source) => `📄 ${labels.locationLabel(source)}`).join(" · ")}
    </p>
  );
}

const hasTitle = (card: Card): boolean => card.title.trim() !== "";

// What updateBriefing sends: every card with a title, in order; an added card has no id yet.
function editsOf(cards: readonly Card[]): Extract<SessionCommand, { type: "updateBriefing" }>["ideas"] {
  return cards
    .filter(hasTitle)
    .map(({ id, title, description }) => (id === undefined ? { title, description } : { id, title, description }));
}

// Cards for the saved ideas. A card already showing an idea keeps its key; an idea the server has just numbered takes
// the key of the next added card with a title. Added cards still without a title stay at the end.
function cardsFor(ideas: readonly KeyIdea[], previous: readonly Card[]): Card[] {
  const added = previous.filter((card) => card.id === undefined);
  const titled = added.filter(hasTitle);
  const cards = ideas.map(({ id, title, description }) => {
    const key = previous.find((card) => card.id === id)?.key ?? titled.shift()?.key ?? id;
    return { key, id, title, description };
  });
  return [...cards, ...added.filter((card) => !hasTitle(card))];
}
