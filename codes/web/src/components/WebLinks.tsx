import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  crawlViewSchema,
  type CrawlView,
  type FetchedItem,
  type FoundItem,
  type WebProblem,
} from "../../../shared/schemas";
import { defaultMaxPages, largeCrawlWords, maxMaxPages, scopeFolderOf } from "../../../shared/webLinks";
import { cancelCrawl, crawlEventsPath, startCrawl } from "../api";
import { useProblemOf, useStrings } from "../language";

// A found item on the form, ticked to become a Document at Start.
type FoundPage = FoundItem & { ticked: boolean };

// A Web link the form holds: a Copy's, not found again yet (`ended` null), or one whose crawl ended with its items.
export type WebLink = {
  key: number;
  url: string;
  ended: {
    state: "done" | "stoppedAtLimit" | "cancelled";
    maxPages: number;
    items: FoundPage[];
    duplicates: number;
  } | null;
};

// The crawl being followed; `crawlId` is null until the server has started it.
type Running = { crawlId: string | null; found: number; fetching: string | null };

// Why the row's link wasn't crawled, kept as its cause so the words follow the Language.
type RowProblem =
  | { kind: "link"; problem: WebProblem }
  | { kind: "maxPages" }
  | { kind: "refused"; refusal: string }
  | { kind: "lost" }
  | { kind: "failed"; error: unknown };

export type WebLinks = {
  links: WebLink[];
  running: Running | null;
  address: string;
  maxPages: string;
  problem: RowProblem | null;
  setAddress(address: string): void;
  setMaxPages(maxPages: string): void;
  // Crawls `url` (the row's address unless given) up to the row's page limit; a crawl of a link the form already
  // holds replaces its items.
  find(url?: string): Promise<void>;
  cancel(): Promise<void>;
  remove(key: number): void;
  toggle(key: number, index: number): void;
};

// The form's Web links and the crawl it follows: started, followed on the crawl's events stream until it ends, and
// cancelled. A Copy starts with the original's links.
export function useWebLinks(copiedLinks: readonly string[]): WebLinks {
  const [links, setLinks] = useState<WebLink[]>(() => copiedLinks.map((url, key) => ({ key, url, ended: null })));
  const nextKey = useRef(copiedLinks.length);
  const [running, setRunning] = useState<Running | null>(null);
  const [address, setAddress] = useState("");
  const [maxPages, setMaxPages] = useState(String(defaultMaxPages));
  const [problem, setProblem] = useState<RowProblem | null>(null);
  // The crawl followed now and its stream; an event or answer about any other crawl is late, and ignored.
  const followed = useRef<{ crawlId: string; events: EventSource | null } | null>(null);

  useEffect(
    () => () => {
      followed.current?.events?.close();
      followed.current = null;
    },
    [],
  );

  const finish = (view: Exclude<CrawlView, { state: "running" }>): void => {
    if (followed.current?.crawlId !== view.id) return;
    followed.current.events?.close();
    followed.current = null;
    setRunning(null);
    if (view.state === "refused") {
      setProblem({ kind: "refused", refusal: view.refusal });
      return;
    }
    const items = view.items.map((item) => ({ ...item, ticked: item.id !== null && item.readable }));
    const link: WebLink = {
      key: nextKey.current++,
      url: view.url,
      ended: { state: view.state, maxPages: view.maxPages, items, duplicates: view.duplicates },
    };
    setLinks((current) =>
      current.some(({ url }) => url === view.url)
        ? current.map((other) => (other.url === view.url ? link : other))
        : [...current, link],
    );
    setAddress((current) => (current === view.url ? "" : current));
  };

  const follow = (view: CrawlView): void => {
    if (view.state !== "running") {
      finish(view);
      return;
    }
    const events = new EventSource(crawlEventsPath(view.id));
    followed.current = { crawlId: view.id, events };
    setRunning({ crawlId: view.id, found: view.found, fetching: view.fetching });
    events.onmessage = (message: MessageEvent<string>) => {
      const event = crawlViewSchema.safeParse(JSON.parse(message.data));
      if (!event.success || followed.current?.crawlId !== event.data.id) return;
      const next = event.data;
      if (next.state === "running") setRunning({ crawlId: next.id, found: next.found, fetching: next.fetching });
      else finish(next);
    };
    // A stream the server ended for good (an unknown crawl, after a restart); EventSource retries any other failure.
    events.onerror = () => {
      if (events.readyState !== EventSource.CLOSED || followed.current?.crawlId !== view.id) return;
      followed.current = null;
      setRunning(null);
      setProblem({ kind: "lost" });
    };
  };

  return {
    links,
    running,
    address,
    maxPages,
    problem,
    setAddress,
    setMaxPages,
    async find(url = address.trim()) {
      const limit = Number(maxPages);
      const linkProblem = linkProblemOf(url);
      if (linkProblem !== null) return setProblem({ kind: "link", problem: linkProblem });
      if (!Number.isInteger(limit) || limit < 1 || limit > maxMaxPages) return setProblem({ kind: "maxPages" });
      setProblem(null);
      setAddress(url);
      setRunning({ crawlId: null, found: 0, fetching: null });
      const crawlId = `starting ${nextKey.current}`;
      followed.current = { crawlId, events: null };
      try {
        const view = await startCrawl({ url, maxPages: limit });
        if (followed.current?.crawlId !== crawlId) return;
        followed.current = { crawlId: view.id, events: null };
        follow(view);
      } catch (error) {
        if (followed.current?.crawlId !== crawlId) return;
        followed.current = null;
        setRunning(null);
        setProblem({ kind: "failed", error });
      }
    },
    async cancel() {
      const crawlId = running?.crawlId;
      if (crawlId === null || crawlId === undefined) return;
      try {
        const view = await cancelCrawl(crawlId);
        if (view.state !== "running") finish(view);
      } catch (error) {
        setProblem({ kind: "failed", error });
      }
    },
    remove(key) {
      setLinks((current) => current.filter((link) => link.key !== key));
    },
    toggle(key, index) {
      setLinks((current) =>
        current.map((link) =>
          link.key !== key || link.ended === null
            ? link
            : {
                ...link,
                ended: {
                  ...link.ended,
                  items: link.ended.items.map((item, at) => (at === index ? { ...item, ticked: !item.ticked } : item)),
                },
              },
        ),
      );
    },
  };
}

// Why a link can't be crawled, as the crawl API would refuse it, or null for an http or https address.
function linkProblemOf(link: string): WebProblem | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { kind: "invalidLink" };
  }
  return url.protocol === "http:" || url.protocol === "https:" ? null : { kind: "notHttp" };
}

// A link's items as the Documents list shows them: an item whose content a file or an earlier listed item has is left
// out (Start would be refused with the same content twice), and counted.
export type ListedLink = { link: WebLink; items: (FoundPage & { index: number })[]; leftOut: number };

export function listedLinks(links: WebLink[], fileHashes: readonly string[]): ListedLink[] {
  const seen = new Set(fileHashes);
  return links.map((link) => {
    const items: ListedLink["items"] = [];
    let leftOut = 0;
    (link.ended?.items ?? []).forEach((item, index) => {
      if (item.id !== null && seen.has(item.id)) {
        leftOut++;
        return;
      }
      if (item.id !== null) seen.add(item.id);
      items.push({ ...item, index });
    });
    return { link, items, leftOut };
  });
}

// What Start sends of the Web links: every ticked, fetched item listed, and every link held.
export function webLinksToSend(listed: ListedLink[]): { fetchedItems: FetchedItem[]; webLinks: string[] } {
  return {
    fetchedItems: listed.flatMap(({ items }) =>
      items.flatMap(({ id, name, ticked }) => (ticked && id !== null ? [{ id, name }] : [])),
    ),
    webLinks: listed.map(({ link }) => link.url),
  };
}

// The first page a crawl fetched: its starting page, unless that one failed.
export function firstFetchedPage(links: WebLink[]): FoundItem | undefined {
  return links.flatMap((link) => link.ended?.items ?? []).find((item) => item.id !== null);
}

// The row under the drop box: the address, the page limit and Find pages; then the crawl's progress with Cancel, or
// why the link wasn't crawled; then a Copy's links that weren't found again.
export function WebLinkRow({ web, disabled }: { web: WebLinks; disabled: boolean }): ReactElement {
  const strings = useStrings();
  const problemOf = useProblemOf();
  const text = strings.home.webLink;
  const busy = disabled || web.running !== null;
  const { problem } = web;
  return (
    <div className="web-link">
      <div className="web-link-row">
        <span>{text.heading}</span>
        <input
          className="text-input web-link-address"
          type="url"
          aria-label={text.addressLabel}
          placeholder={text.addressPlaceholder}
          value={web.address}
          disabled={busy}
          onChange={(event) => web.setAddress(event.target.value)}
          onKeyDown={(event) => {
            // Enter finds the pages rather than submitting the form.
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (web.address.trim() !== "") void web.find();
          }}
        />
        <span className="muted">{text.upTo}</span>
        <input
          className="text-input web-link-limit"
          type="number"
          min={1}
          max={maxMaxPages}
          aria-label={text.maxPagesLabel}
          value={web.maxPages}
          disabled={busy}
          onChange={(event) => web.setMaxPages(event.target.value)}
        />
        <span className="muted">{text.pages}</span>
        <button type="button" disabled={busy || web.address.trim() === ""} onClick={() => void web.find()}>
          {text.find}
        </button>
      </div>
      {web.running !== null && (
        <p className="web-link-progress">
          <span className="muted">
            ⏳ {text.found(web.running.found)}
            {web.running.fetching !== null && ` ${web.running.fetching}`}
          </span>
          <button
            type="button"
            className="link-button"
            disabled={web.running.crawlId === null}
            onClick={() => void web.cancel()}
          >
            {text.cancel}
          </button>
        </p>
      )}
      {problem !== null && (
        <p className="problem">
          {problem.kind === "link"
            ? strings.server.web.problem(problem.problem)
            : problem.kind === "maxPages"
              ? text.maxPagesProblem(maxMaxPages)
              : problem.kind === "refused"
                ? problem.refusal
                : problem.kind === "lost"
                  ? text.lostCrawl
                  : problemOf(problem.error)}
        </p>
      )}
      {web.links
        .filter((link) => link.ended === null)
        .map((link) => (
          <p key={link.key} className="web-link-copied">
            🌐 <span>{link.url}</span> <span className="muted">{text.copiedLink}</span>{" "}
            <button type="button" className="link-button" disabled={busy} onClick={() => void web.find(link.url)}>
              {text.findAgain}
            </button>{" "}
            <button type="button" className="link-button" disabled={disabled} onClick={() => web.remove(link.key)}>
              {strings.home.form.remove}
            </button>
          </p>
        ))}
    </div>
  );
}

// A crawled link's rows in the Documents list: the link, how its crawl ended and "remove", then each item with its
// tick box, words, whether it was already fetched, its address and any problem.
export function FoundItemRows({
  listed,
  web,
  disabled,
}: {
  listed: ListedLink;
  web: WebLinks;
  disabled: boolean;
}): ReactElement | null {
  const strings = useStrings().home;
  const text = strings.webLink;
  const { link, items, leftOut } = listed;
  if (link.ended === null) return null;
  const { state, items: found, duplicates } = link.ended;
  // Every item the crawl checked counts towards the limit: those listed, those failed, and those left out because an
  // earlier one has their content.
  const failed = found.filter((item) => item.id === null).length;
  const checked = { checked: found.length + duplicates, listed: found.length - failed, duplicates, failed };
  return (
    <>
      <li className="web-link-group">
        <strong>🌐 {link.url}</strong>
        <span className="muted">{text.pagesUnder(scopeFolderOf(new URL(link.url)).href)}</span>
        {state === "stoppedAtLimit" && <span className="muted">{text.stoppedAtLimit(checked)}</span>}
        {state === "cancelled" && <span className="muted">{text.cancelled}</span>}
        <button type="button" className="link-button" disabled={disabled} onClick={() => web.remove(link.key)}>
          {strings.form.remove}
        </button>
        {leftOut > 0 && <span className="muted web-link-left-out">{text.alreadyListed(leftOut)}</span>}
      </li>
      {items.map((item) => {
        const problem = item.problem ?? (item.readable ? null : text.nothingReadable);
        return (
          <li key={`${link.key}-${item.index}`} className="found-item">
            <label>
              <input
                type="checkbox"
                checked={item.ticked}
                disabled={disabled || item.id === null}
                onChange={() => web.toggle(link.key, item.index)}
              />
              🌐 {item.name}
            </label>
            {item.words !== null && <span className="muted">{text.words(item.words)}</span>}
            {item.id !== null && (
              <span className="tag">{item.alreadyFetched ? text.alreadyFetched : text.newlyFetched}</span>
            )}
            <span className="muted web-address">{item.address}</span>
            {problem !== null && <span className="problem">{problem}</span>}
          </li>
        );
      })}
    </>
  );
}

// The words of everything Start would send: the form's files (`fileWords`: a kept Document's words when the server
// knows them, else null, as for every dropped file) and the ticked items; and how many have none counted (a dropped
// file, a PDF). Null when no link has been crawled and no file's words are known.
export function totalWords(
  listed: ListedLink[],
  fileWords: (number | null)[],
): { words: number; uncounted: number; tooMany: boolean } | null {
  if (listed.every(({ link }) => link.ended === null) && fileWords.every((words) => words === null)) return null;
  const counts = [
    ...fileWords,
    ...listed.flatMap(({ items }) => items.filter((item) => item.ticked).map((item) => item.words)),
  ];
  const words = counts.reduce<number>((total, count) => total + (count ?? 0), 0);
  const uncounted = counts.filter((count) => count === null).length;
  return { words, uncounted, tooMany: words > largeCrawlWords };
}
