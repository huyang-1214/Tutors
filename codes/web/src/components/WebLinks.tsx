import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  crawlViewSchema,
  type CrawlEnd,
  type CrawlRequest,
  type CrawlView,
  type FetchedItem,
  type FoundItem,
  type PageSetOpened,
  type WebLink,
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
  suggestedReach,
  type Reach,
} from "../../../shared/webLinks";
import { cancelCrawl, crawlEventsPath, startCrawl } from "../api";
import { useProblemOf, useStrings } from "../language";

// A found item on the form, ticked to become a Document at Start.
type FoundPage = FoundItem & { ticked: boolean };

// A crawl that ended with its items, as the server tells it.
type EndedCrawl = Extract<CrawlView, { state: CrawlEnd }>;

// What the new-Session form or the "Save pages from a link" dialog holds: a Web link (`kind: "link"`), or in the form
// a Page set added (`kind: "pageSet"`).
export type HeldLink = CrawledLink | AddedPageSet;

// A Web link, with its Reach (`clicks` for Linked from this page, else undefined): in the form, a Copy's, not found
// again yet (`found` null); in the dialog, one whose crawl ended, with its page limit, how it ended and its items.
export type CrawledLink = {
  kind: "link";
  key: number;
  url: string;
  reach: Reach;
  clicks: number | undefined;
  found:
    | (Pick<EndedCrawl, "maxPages" | "state" | "duplicates" | "onlyStartPage" | "noBrowser"> & { items: FoundPage[] })
    | null;
};

// A Page set added: its folder, its pages, and its own Web links, which Start sends for it.
export type AddedPageSet = { kind: "pageSet"; key: number; folder: string; webLinks: WebLink[]; items: FoundPage[] };

// A held link's items, null for a Copy's link not found again yet.
function itemsOf(link: HeldLink): FoundPage[] | null {
  return link.kind === "pageSet" ? link.items : (link.found?.items ?? null);
}

// A Web link's Reach and clicks as the form holds them: clicks only for Linked from this page, 2 unless given.
function heldReach(reach: Reach, clicks: number | undefined): Pick<CrawledLink, "reach" | "clicks"> {
  return { reach, clicks: reach === "linked" ? (clicks ?? defaultClicks) : undefined };
}

// A Web link's Reach and clicks as a request carries them: no clicks for Under this address.
function sentReach({ reach, clicks }: Pick<CrawledLink, "reach" | "clicks">): Pick<WebLink, "reach" | "clicks"> {
  return clicks === undefined ? { reach } : { reach, clicks };
}

// A held Web link as a request carries it.
export function webLinkOf(link: CrawledLink): WebLink {
  return { address: link.url, ...sentReach(link) };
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
  links: HeldLink[];
  running: Running | null;
  address: string;
  maxPages: string;
  // The row's Reach, and the clicks Linked from this page goes (kept while Under this address is chosen).
  reach: Reach;
  clicks: number;
  problem: RowProblem | null;
  // Types the row's address; Reach follows it (`suggestedReach`) unless picked by hand for this link.
  setAddress(address: string): void;
  setMaxPages(maxPages: string): void;
  // Picks the row's Reach by hand, kept while this link is typed.
  setReach(reach: Reach): void;
  setClicks(clicks: number): void;
  // Crawls the row's address with the row's Reach, up to the row's page limit; a crawl of a link already held replaces
  // it and its items.
  find(): Promise<void>;
  // "Find linked pages instead": crawls a crawled link again with Linked from this page (2 clicks), up to the page
  // limit it was crawled with, replacing it and its items; the row's address is left as typed.
  findLinked(link: CrawledLink): Promise<void>;
  cancel(): Promise<void>;
  // Lists a Page set's pages with the found pages, replacing that Page set's if it was added already.
  addPageSet(opened: PageSetOpened): void;
  remove(key: number): void;
  toggle(key: number, index: number): void;
};

// The Web links held and the crawl followed: started, followed on the crawl's events stream until it ends, and
// cancelled (the dialog's). The new-Session form crawls nothing: a Copy starts with the original's links, each with its
// Reach, and Page sets are added. `row` fills the dialog's row (address, Reach, clicks) as it opens.
export function useWebLinks(copiedLinks: readonly WebLink[], row?: WebLink): WebLinks {
  const [links, setLinks] = useState<HeldLink[]>(() =>
    copiedLinks.map(({ address, reach, clicks }, key) => ({
      kind: "link",
      key,
      url: address,
      ...heldReach(reach, clicks),
      found: null,
    })),
  );
  const nextKey = useRef(copiedLinks.length);
  const [running, setRunning] = useState<Running | null>(null);
  const [address, setAddressTo] = useState(row?.address ?? "");
  const [maxPages, setMaxPages] = useState(String(defaultMaxPages));
  const [reach, setReachTo] = useState<Reach>(row?.reach ?? "under");
  const [clicks, setClicks] = useState(row?.clicks ?? defaultClicks);
  const [problem, setProblem] = useState<RowProblem | null>(null);
  // Whether the row's Reach was picked by hand (or came with the row's link, a Copy's): kept for that link until the
  // row is emptied for the next one. Otherwise Reach follows the address as it is typed.
  const reachPicked = useRef(row !== undefined);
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
    const { maxPages, state, duplicates, onlyStartPage, noBrowser } = view;
    const link: CrawledLink = {
      kind: "link",
      key: nextKey.current++,
      url: view.url,
      ...heldReach(view.reach, view.clicks),
      found: { maxPages, state, duplicates, onlyStartPage, noBrowser, items: tickedItems(view.items) },
    };
    setLinks((current) => withLink(current, link));
    setAddressTo((current) => {
      if (current !== view.url) return current;
      reachPicked.current = false;
      return "";
    });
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

  // Starts crawling and follows the crawl until it ends.
  const crawl = async (request: CrawlRequest): Promise<void> => {
    setProblem(null);
    setRunning({ crawlId: null, found: 0, fetching: null, rendering: false });
    const crawlId = `starting ${nextKey.current}`;
    followed.current = { crawlId, events: null };
    try {
      const view = await startCrawl(request);
      if (followed.current?.crawlId !== crawlId) return;
      followed.current = { crawlId: view.id, events: null };
      follow(view);
    } catch (error) {
      if (followed.current?.crawlId !== crawlId) return;
      followed.current = null;
      setRunning(null);
      setProblem({ kind: "failed", error });
    }
  };

  return {
    links,
    running,
    address,
    maxPages,
    reach,
    clicks,
    problem,
    setAddress(typed) {
      setAddressTo(typed);
      if (typed.trim() === "") reachPicked.current = false;
      const suggested = reachPicked.current ? null : suggestedReach(typed.trim());
      if (suggested !== null) setReachTo(suggested);
    },
    setMaxPages,
    setReach(picked) {
      reachPicked.current = true;
      setReachTo(picked);
    },
    setClicks,
    async find() {
      const given = { url: address.trim(), ...heldReach(reach, clicks) };
      const { url } = given;
      const limit = Number(maxPages);
      // Checked as the crawl API would refuse it.
      const link = parseWebLink(url);
      if ("problem" in link) return setProblem({ kind: "link", problem: link.problem });
      if (!Number.isInteger(limit) || limit < 1 || limit > maxMaxPages) return setProblem({ kind: "maxPages" });
      setAddressTo(url);
      await crawl({ url, maxPages: limit, ...sentReach(given) });
    },
    async findLinked(link) {
      if (link.found === null) return;
      await crawl({ url: link.url, maxPages: link.found.maxPages, reach: "linked", clicks: defaultClicks });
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
      const link: AddedPageSet = {
        kind: "pageSet",
        key: nextKey.current++,
        folder,
        webLinks,
        items: tickedItems(items),
      };
      setLinks((current) => withLink(current, link));
    },
    remove(key) {
      setLinks((current) => current.filter((link) => link.key !== key));
    },
    toggle(key, index) {
      const toggled = (items: FoundPage[]): FoundPage[] =>
        items.map((item, at) => (at === index ? { ...item, ticked: !item.ticked } : item));
      setLinks((current) =>
        current.map((link): HeldLink => {
          if (link.key !== key) return link;
          if (link.kind === "pageSet") return { ...link, items: toggled(link.items) };
          return link.found === null ? link : { ...link, found: { ...link.found, items: toggled(link.found.items) } };
        }),
      );
    },
  };
}

// The links with `link` in place of the one it finds again (the same link crawled, or the same Page set added), else
// after them.
function withLink(links: HeldLink[], link: HeldLink): HeldLink[] {
  const placeOf = (held: HeldLink): string => (held.kind === "pageSet" ? `folder ${held.folder}` : `link ${held.url}`);
  const same = (other: HeldLink): boolean => placeOf(other) === placeOf(link);
  return links.some(same) ? links.map((other) => (same(other) ? link : other)) : [...links, link];
}

// A link's items as the Documents list shows them: an item whose content a file or an earlier listed item has is left
// out (Start would be refused with the same content twice), and counted.
export type ListedLink = { link: HeldLink; items: (FoundPage & { index: number })[]; leftOut: number };

export function listedLinks(links: HeldLink[], fileHashes: readonly string[]): ListedLink[] {
  const seen = new Set(fileHashes);
  return links.map((link) => {
    const items: ListedLink["items"] = [];
    let leftOut = 0;
    (itemsOf(link) ?? []).forEach((item, index) => {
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

// Whether anything has been found to list: a link crawled, or a Page set added.
export function anyFound(listed: ListedLink[]): boolean {
  return listed.some(({ link }) => itemsOf(link) !== null);
}

// What Start sends of the Web links: every ticked, fetched item listed, with the address it was found at, and every
// link held, with its Reach (a Page set's own links for a Page set), each address once.
export function webLinksToSend(listed: ListedLink[]): { fetchedItems: FetchedItem[]; webLinks: WebLink[] } {
  const webLinks: WebLink[] = [];
  for (const { link } of listed) {
    for (const given of link.kind === "pageSet" ? link.webLinks : [webLinkOf(link)]) {
      if (!webLinks.some(({ address }) => address === given.address)) webLinks.push(given);
    }
  }
  return {
    fetchedItems: listed.flatMap(({ items }) =>
      items.filter(sent).map(({ id, name, address }) => ({ id, name, address })),
    ),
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
    const start = link.kind === "pageSet" ? link.webLinks[0]?.address : undefined;
    const named = sending.find(({ address }) => address === start) ?? sending[0];
    if (named !== undefined) return named.name;
  }
  return undefined;
}

// A folder's last part, which a Page set goes by: "Water cycle" for `D:\Study\Water cycle\`.
export function folderName(folder: string): string {
  return (
    folder
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .at(-1) ?? folder
  );
}

const clickChoices = Array.from({ length: maxClicks }, (_, index) => index + 1);

// The "Save pages from a link" dialog's row: the address, its Reach (and Linked from this page's clicks), the page
// limit and Find pages; then the crawl's progress with Cancel, or why the link wasn't crawled.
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
    </div>
  );
}

// A Copy's Web links not found again yet, each with its Reach, "Find pages again…" (`onFindAgain`, which opens the
// link dialog filled with it) and "remove".
export function CopiedLinkRows({
  web,
  disabled,
  onFindAgain,
}: {
  web: WebLinks;
  disabled: boolean;
  onFindAgain: (link: CrawledLink) => void;
}): ReactElement {
  const strings = useStrings().home;
  const text = strings.webLink;
  return (
    <>
      {web.links
        .filter((link): link is CrawledLink => link.kind === "link" && link.found === null)
        .map((link) => (
          <p key={link.key} className="web-link-copied">
            🌐 <span>{link.url}</span>{" "}
            <span className="muted">{text.reachOf(link.reach, link.clicks ?? defaultClicks)}</span>{" "}
            <span className="muted">{text.copiedLink}</span>{" "}
            <button type="button" className="link-button" disabled={disabled} onClick={() => onFindAgain(link)}>
              {text.findAgain}
            </button>{" "}
            <button type="button" className="link-button" disabled={disabled} onClick={() => web.remove(link.key)}>
              {strings.form.remove}
            </button>
          </p>
        ))}
    </>
  );
}

// A crawled link's or an added Page set's rows in the Documents list: the link and how its crawl ended (or the Page
// set's folder) and "remove", then each item with its tick box, words, whether it was already fetched (or which Page
// set it is from), its address and any problem. A Page set's items start folded away behind its pages ticked, their
// words and how many can't be used, with "Show pages" to tick or untick them.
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
  // The name of the Page set the items come from, null for a crawled link's.
  const fromPageSet = link.kind === "pageSet" ? folderName(link.folder) : null;
  const [shown, setShown] = useState(fromPageSet === null);
  if (link.kind === "link" && link.found === null) return null;
  const ticked = items.filter((item) => item.ticked);
  const unusable = items.filter((item) => item.id === null || !item.readable).length;
  return (
    <>
      <li className="web-link-group">
        {link.kind === "pageSet" ? (
          <>
            <strong>📂 {fromPageSet}</strong>
            <span className="muted">{link.folder}</span>
            <span className="muted">
              {[
                strings.pageSet.pagesTicked(ticked.length, items.length),
                text.words(ticked.reduce((sum, item) => sum + (item.words ?? 0), 0)),
                ...(unusable === 0 ? [] : [strings.pageSet.unusable(unusable)]),
              ].join(" · ")}
            </span>
            <button type="button" className="link-button" aria-expanded={shown} onClick={() => setShown(!shown)}>
              {shown ? strings.pageSet.hidePages : strings.pageSet.showPages}
            </button>
          </>
        ) : (
          <CrawlEnding link={link} web={web} disabled={disabled} />
        )}
        <button type="button" className="link-button" disabled={disabled} onClick={() => web.remove(link.key)}>
          {strings.form.remove}
        </button>
        {leftOut > 0 && <span className="muted web-link-left-out">{text.alreadyListed(leftOut)}</span>}
      </li>
      {(shown ? items : []).map((item) => {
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
                {fromPageSet !== null
                  ? strings.pageSet.fromPageSet(fromPageSet)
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

// A crawled link's group row, after the link: what it reaches, and how its crawl ended (only the start page, with
// "Find linked pages instead"; no browser, stopped at the limit, cancelled).
function CrawlEnding({
  link,
  web,
  disabled,
}: {
  link: CrawledLink;
  web: WebLinks;
  disabled: boolean;
}): ReactElement | null {
  const text = useStrings().home.webLink;
  if (link.found === null) return null;
  const { state, items, duplicates, onlyStartPage, noBrowser } = link.found;
  // Every item the crawl checked counts towards the limit: those listed, those failed, and those left out because an
  // earlier one has their content.
  const failed = items.filter((item) => item.id === null).length;
  const checked = { checked: items.length + duplicates, listed: items.length - failed, duplicates, failed };
  return (
    <>
      <strong>🌐 {link.url}</strong>
      <span className="muted">
        {link.reach === "under"
          ? text.pagesUnder(scopeFolderOf(new URL(link.url)).href)
          : text.pagesLinkedFrom(link.url, link.clicks ?? defaultClicks)}
      </span>
      {onlyStartPage && (
        <>
          <span className="muted">{text.onlyStartPage}</span>
          <button
            type="button"
            className="link-button"
            disabled={disabled || web.running !== null}
            onClick={() => void web.findLinked(link)}
          >
            {text.findLinkedInstead}
          </button>
        </>
      )}
      {noBrowser && <span className="muted">{text.noBrowser}</span>}
      {state === "stoppedAtLimit" && <span className="muted">{text.stoppedAtLimit(checked)}</span>}
      {state === "cancelled" && <span className="muted">{text.cancelled}</span>}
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
  if (!anyFound(listed) && fileWords.every((words) => words === null)) return null;
  const counts = [
    ...fileWords,
    ...listed.flatMap(({ items }) => items.filter((item) => item.ticked).map((item) => item.words)),
  ];
  const words = counts.reduce<number>((total, count) => total + (count ?? 0), 0);
  const uncounted = counts.filter((count) => count === null).length;
  return { words, uncounted, tooMany: words > largeCrawlWords };
}
