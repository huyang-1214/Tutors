import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  crawlViewSchema,
  type CrawlEnd,
  type CrawlView,
  type FetchedItem,
  type FoundItem,
  type PageSetOpened,
  type WebLink as GivenWebLink,
  type WebProblem,
} from "../../../shared/schemas";
import {
  defaultClicks,
  defaultMaxPages,
  largeCrawlWords,
  maxClicks,
  maxMaxPages,
  parseWebLink,
  reaches,
  scopeFolderOf,
  type Reach,
} from "../../../shared/webLinks";
import { cancelCrawl, crawlEventsPath, startCrawl } from "../api";
import { useProblemOf, useStrings } from "../language";

// A found item on the form, ticked to become a Document at Start.
type FoundPage = FoundItem & { ticked: boolean };

// A crawl that ended with its items, as the server tells it.
type EndedCrawl = Extract<CrawlView, { state: CrawlEnd }>;

// A Web link the form holds, with its Reach (`clicks` for Linked from this page, else undefined): a Copy's, not found
// again yet (`ended` null), or one whose crawl ended with its items. Or a Page set added (`pageSet`): its folder is the
// `url`, its pages the items, as if found by a crawl that was done, and its own Web links are what Start sends for it.
export type WebLink = {
  key: number;
  url: string;
  reach: Reach;
  clicks: number | undefined;
  ended:
    | (Pick<EndedCrawl, "state" | "maxPages" | "duplicates" | "onlyStartPage" | "noBrowser"> & { items: FoundPage[] })
    | null;
  pageSet?: { webLinks: GivenWebLink[] };
};

// A link's Reach and clicks as the form holds them: clicks only for Linked from this page, 2 unless given.
function reachFields(reach: Reach, clicks: number | undefined): Pick<WebLink, "reach" | "clicks"> {
  return { reach, clicks: reach === "linked" ? (clicks ?? defaultClicks) : undefined };
}

// A link's Reach and clicks as a request carries them: no clicks for Under this address.
function reachOfLink({ reach, clicks }: Pick<WebLink, "reach" | "clicks">): Pick<GivenWebLink, "reach" | "clicks"> {
  return clicks === undefined ? { reach } : { reach, clicks };
}

// The crawl being followed; `crawlId` is null until the server has started it. `rendering`: it reads pages with the
// browser.
type Running = { crawlId: string | null; found: number; fetching: string | null; rendering: boolean };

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
  // The row's Reach, and the clicks Linked from this page goes (kept while Under this address is chosen).
  reach: Reach;
  clicks: number;
  problem: RowProblem | null;
  setAddress(address: string): void;
  setMaxPages(maxPages: string): void;
  setReach(reach: Reach): void;
  setClicks(clicks: number): void;
  // Crawls the row's address with the row's Reach, or a link the form holds (a Copy's) with its own, up to the row's
  // page limit; a crawl of a link the form already holds replaces it and its items.
  find(link?: Pick<WebLink, "url" | "reach" | "clicks">): Promise<void>;
  cancel(): Promise<void>;
  // Lists a Page set's pages with the found pages, replacing that Page set's if it was added already.
  addPageSet(opened: PageSetOpened): void;
  remove(key: number): void;
  toggle(key: number, index: number): void;
};

// The form's Web links and the crawl it follows: started, followed on the crawl's events stream until it ends, and
// cancelled. A Copy starts with the original's links, each with its Reach.
export function useWebLinks(copiedLinks: readonly GivenWebLink[]): WebLinks {
  const [links, setLinks] = useState<WebLink[]>(() =>
    copiedLinks.map(({ address, reach, clicks }, key) => ({
      key,
      url: address,
      ...reachFields(reach, clicks),
      ended: null,
    })),
  );
  const nextKey = useRef(copiedLinks.length);
  const [running, setRunning] = useState<Running | null>(null);
  const [address, setAddress] = useState("");
  const [maxPages, setMaxPages] = useState(String(defaultMaxPages));
  const [reach, setReach] = useState<Reach>("under");
  const [clicks, setClicks] = useState(defaultClicks);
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

  // Every item that can be is ticked: fetched (or in a Page set) and readable.
  const tickedItems = (items: FoundItem[]): FoundPage[] =>
    items.map((item) => ({ ...item, ticked: item.id !== null && item.readable }));

  const finish = (view: Exclude<CrawlView, { state: "running" }>): void => {
    if (followed.current?.crawlId !== view.id) return;
    followed.current.events?.close();
    followed.current = null;
    setRunning(null);
    if (view.state === "refused") {
      setProblem({ kind: "refused", refusal: view.refusal });
      return;
    }
    const items = tickedItems(view.items);
    const link: WebLink = {
      key: nextKey.current++,
      url: view.url,
      ...reachFields(view.reach, view.clicks),
      ended: {
        state: view.state,
        maxPages: view.maxPages,
        items,
        duplicates: view.duplicates,
        onlyStartPage: view.onlyStartPage,
        noBrowser: view.noBrowser,
      },
    };
    setLinks((current) => withLink(current, link));
    setAddress((current) => (current === view.url ? "" : current));
  };

  const follow = (view: CrawlView): void => {
    if (view.state !== "running") {
      finish(view);
      return;
    }
    const events = new EventSource(crawlEventsPath(view.id));
    followed.current = { crawlId: view.id, events };
    const { found, fetching, rendering } = view;
    setRunning({ crawlId: view.id, found, fetching, rendering });
    events.onmessage = (message: MessageEvent<string>) => {
      const event = crawlViewSchema.safeParse(JSON.parse(message.data));
      if (!event.success || followed.current?.crawlId !== event.data.id) return;
      const next = event.data;
      if (next.state === "running") {
        const { found, fetching, rendering } = next;
        setRunning({ crawlId: next.id, found, fetching, rendering });
      } else finish(next);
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
    reach,
    clicks,
    problem,
    setAddress,
    setMaxPages,
    setReach,
    setClicks,
    async find(given = { url: address.trim(), ...reachFields(reach, clicks) }) {
      const { url } = given;
      const limit = Number(maxPages);
      // Checked as the crawl API would refuse it.
      const link = parseWebLink(url);
      if ("problem" in link) return setProblem({ kind: "link", problem: link.problem });
      if (!Number.isInteger(limit) || limit < 1 || limit > maxMaxPages) return setProblem({ kind: "maxPages" });
      setProblem(null);
      setAddress(url);
      setRunning({ crawlId: null, found: 0, fetching: null, rendering: false });
      const crawlId = `starting ${nextKey.current}`;
      followed.current = { crawlId, events: null };
      try {
        const view = await startCrawl({ url, maxPages: limit, ...reachOfLink(given) });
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
    addPageSet({ folder, webLinks, items }) {
      const link: WebLink = {
        key: nextKey.current++,
        url: folder,
        reach: "under",
        clicks: undefined,
        ended: {
          state: "done",
          maxPages: items.length,
          items: tickedItems(items),
          duplicates: 0,
          onlyStartPage: false,
          noBrowser: false,
        },
        pageSet: { webLinks },
      };
      setLinks((current) => withLink(current, link));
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

// The links with `link` in place of the one it finds again (the same link crawled, or the same Page set added), else
// after them.
function withLink(links: WebLink[], link: WebLink): WebLink[] {
  const same = (other: WebLink): boolean =>
    other.url === link.url && (other.pageSet === undefined) === (link.pageSet === undefined);
  return links.some(same) ? links.map((other) => (same(other) ? link : other)) : [...links, link];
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

// What Start sends of the Web links: every ticked, fetched item listed, and every link held, with its Reach (a Page
// set's own links for a Page set), each address once.
export function webLinksToSend(listed: ListedLink[]): { fetchedItems: FetchedItem[]; webLinks: GivenWebLink[] } {
  const webLinks: GivenWebLink[] = [];
  for (const { link } of listed) {
    for (const given of link.pageSet?.webLinks ?? [{ address: link.url, ...reachOfLink(link) }]) {
      if (!webLinks.some(({ address }) => address === given.address)) webLinks.push(given);
    }
  }
  return {
    fetchedItems: listed.flatMap(({ items }) => items.filter(sent).map(({ id, name }) => ({ id, name }))),
    webLinks,
  };
}

// Whether Start sends the item: ticked, and fetched or in a Page set.
function sent<Item extends FoundPage>(item: Item): item is Item & { id: string } {
  return item.ticked && item.id !== null;
}

// The name of the page the Session's name is suggested from: the first page Start would send, or for a Page set its
// first Web link's start page when Start would send it.
export function namingPage(listed: ListedLink[]): string | undefined {
  for (const { link, items } of listed) {
    const sending = items.filter(sent);
    const start = link.pageSet?.webLinks[0]?.address;
    const named = sending.find(({ address }) => address === start) ?? sending[0];
    if (named !== undefined) return named.name;
  }
  return undefined;
}

// A Page set's folder's last part, which it goes by.
export function pageSetName(folder: string): string {
  return (
    folder
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .at(-1) ?? folder
  );
}

const clickChoices = Array.from({ length: maxClicks }, (_, index) => index + 1);

// The row under the drop box: the address, its Reach (and Linked from this page's clicks), the page limit and Find
// pages; then the crawl's progress with Cancel, or why the link wasn't crawled; then a Copy's links that weren't found
// again, each with its Reach.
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
        <select
          className="text-input web-link-reach"
          aria-label={text.reachLabel}
          value={web.reach}
          disabled={busy}
          onChange={(event) => web.setReach(event.target.value as Reach)}
        >
          {reaches.map((reach) => (
            <option key={reach} value={reach}>
              {text.reaches[reach]}
            </option>
          ))}
        </select>
        {web.reach === "linked" && (
          <>
            <select
              className="text-input web-link-clicks"
              aria-label={text.clicksLabel}
              value={web.clicks}
              disabled={busy}
              onChange={(event) => web.setClicks(Number(event.target.value))}
            >
              {clickChoices.map((clicks) => (
                <option key={clicks} value={clicks}>
                  {clicks}
                </option>
              ))}
            </select>
            <span className="muted">{text.clicks}</span>
          </>
        )}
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
            {web.running.rendering && text.readingWithBrowser}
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
            🌐 <span>{link.url}</span>{" "}
            <span className="muted">{text.reachOf(link.reach, link.clicks ?? defaultClicks)}</span>{" "}
            <span className="muted">{text.copiedLink}</span>{" "}
            <button type="button" className="link-button" disabled={busy} onClick={() => void web.find(link)}>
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
  // A Page set's name, null for a crawled link.
  const pageSet = link.pageSet === undefined ? null : pageSetName(link.url);
  return (
    <>
      <li className="web-link-group">
        {pageSet !== null ? (
          <>
            <strong>📂 {pageSet}</strong>
            <span className="muted">{link.url}</span>
          </>
        ) : (
          <>
            <strong>🌐 {link.url}</strong>
            <span className="muted">
              {link.reach === "under"
                ? text.pagesUnder(scopeFolderOf(new URL(link.url)).href)
                : text.pagesLinkedFrom(link.url, link.clicks ?? defaultClicks)}
            </span>
          </>
        )}
        {link.ended.onlyStartPage && <span className="muted">{text.onlyStartPage}</span>}
        {link.ended.noBrowser && <span className="muted">{text.noBrowser}</span>}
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
              <span className="tag">
                {pageSet !== null
                  ? strings.pageSet.fromPageSet(pageSet)
                  : item.alreadyFetched
                    ? text.alreadyFetched
                    : text.newlyFetched}
              </span>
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
