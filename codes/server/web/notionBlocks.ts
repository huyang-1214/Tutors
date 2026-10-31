// A Notion page's blocks, as Notion's page data gives them (ADR 0009), made into the page's HTML for the usual
// main-text reading: the title as `<title>` and `<h1>`, then its blocks (text, headings, lists, to-dos, quotes,
// callouts, code, tables, dividers, equations, bookmarks, toggles with their contents, column layouts, synced blocks);
// a block type not known here keeps its plain text, if any. Sub-pages, links to a page, page mentions and links to
// Notion pages become `https://<site>/<id>` links on the page's own site, which are the page's links. Pure: the
// records come from the NotionPages reader (notionPages.ts).

// Records by block id, as Notion sends them: `{ value: { value: block, role } }` since February 2026, `{ value: block,
// role }` before.
export type NotionRecords = Record<string, unknown>;

// A page made from its blocks: its title, its HTML and the addresses of the Notion pages it links to on its site, in
// the order they appear, each once.
export type NotionPage = { title: string; html: string; links: string[] };

type RichText = Array<[string, Array<[string, ...unknown[]]>?]>;

type Block = {
  id: string;
  type: string;
  properties?: Record<string, RichText | undefined>;
  content?: string[];
  format?: Record<string, unknown>;
  alive?: boolean;
};

// A Notion page's id, dashed, from its address: the last path segment's trailing 32 hex characters (after a "-", or
// alone), or a dashed id; null when it has none.
export function notionPageIdOf(address: string): string | null {
  try {
    return pageIdIn(new URL(address).pathname);
  } catch {
    return null;
  }
}

function pageIdIn(path: string): string | null {
  const segment = path.slice(path.lastIndexOf("/") + 1);
  const match = /(?:^|-)([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(segment);
  if (match === null) return null;
  const hex = match[1]!.replaceAll("-", "").toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The block in a record, however deeply Notion wrapped it; null when it holds none.
export function blockOf(record: unknown): Block | null {
  let value = record;
  for (let depth = 0; depth < 4 && isObject(value); depth++) {
    if (typeof value.id === "string" && typeof value.type === "string") return value as Block;
    value = value.value;
  }
  return null;
}

// The ids of the blocks the page holds that aren't in the records yet: its content's, its toggles' and other blocks'
// children, and the pages it mentions or links to (for their titles), not what its sub-pages hold.
export function missingBlockIds(records: NotionRecords, pageId: string): string[] {
  const seen = new Set<string>();
  const missing: string[] = [];
  const walk = (id: string, isRoot: boolean): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const block = blockOf(records[id]);
    if (block === null) {
      missing.push(id);
      return;
    }
    for (const linked of [...mentionedPages(block), ...pointedTo(block)]) walk(linked, false);
    if (!isRoot && isPage(block)) return;
    for (const child of block.content ?? []) walk(child, false);
  };
  walk(pageId, true);
  return missing;
}

// The page made from its records; null when its own record is missing or isn't a page (Notion's format changed).
export function notionPageOf(records: NotionRecords, pageId: string, site: string): NotionPage | null {
  const root = blockOf(records[pageId]);
  if (root === null || !isPage(root)) return null;
  const links: string[] = [];
  const pageLink = (id: string): string => {
    const address = `${site}/${id.replaceAll("-", "")}`;
    if (!links.includes(address)) links.push(address);
    return address;
  };
  // A link's address: a Notion page's on this site when it names one, else as written.
  const hrefOf = (href: string): string => {
    const id = notionLinkTarget(href, site);
    return id === null ? href : pageLink(id);
  };
  const titleOf = (id: string): string => {
    const block = blockOf(records[id]);
    return block === null ? "Untitled" : plainText(block.properties?.title) || "Untitled";
  };

  const richHtml = (text: RichText | undefined): string =>
    (text ?? [])
      .map(([segment, marks = []]) => {
        let html = escapeHtml(segment);
        for (const [mark, value] of marks) {
          if (mark === "b") html = `<strong>${html}</strong>`;
          else if (mark === "i") html = `<em>${html}</em>`;
          else if (mark === "s") html = `<s>${html}</s>`;
          else if (mark === "c") html = `<code>${html}</code>`;
          else if (mark === "e" && typeof value === "string") html = escapeHtml(`$${value}$`);
          else if (mark === "a" && typeof value === "string")
            html = `<a href="${escapeHtml(hrefOf(value))}">${html}</a>`;
          else if (mark === "p" && typeof value === "string") {
            html = `<a href="${escapeHtml(pageLink(value))}">${escapeHtml(titleOf(value))}</a>`;
          } else if (mark === "u") html = "";
          else if (mark === "d" && isObject(value) && typeof value.start_date === "string") {
            html = escapeHtml(value.start_date);
          }
        }
        return html;
      })
      .join("");

  // Blocks already made, so a block in its own content (or a synced block pointing at itself) ends.
  const made = new Set<string>([pageId]);
  const blocksHtml = (ids: string[] | undefined): string => {
    let html = "";
    // The list being made of the list items in a row of one type: its type ("" when none) and its items so far.
    let listType = "";
    let listItems = "";
    const endList = (): void => {
      const tag = listTags[listType];
      if (tag !== undefined) html += `<${tag}>${listItems}</${tag}>`;
      listType = "";
      listItems = "";
    };
    for (const id of ids ?? []) {
      if (made.has(id)) continue;
      const block = blockOf(records[id]);
      if (block === null || block.alive === false) continue;
      made.add(id);
      if (listTags[block.type] === undefined) {
        endList();
        html += blockHtml(block);
        continue;
      }
      if (listType !== block.type) endList();
      listType = block.type;
      const box = block.type === "to_do" ? (plainText(block.properties?.checked) === "Yes" ? "☑ " : "☐ ") : "";
      listItems += `<li>${box}${richHtml(block.properties?.title)}${blocksHtml(block.content)}</li>`;
    }
    endList();
    return html;
  };

  const blockHtml = (block: Block): string => {
    const text = richHtml(block.properties?.title);
    const children = (): string => blocksHtml(block.content);
    switch (block.type) {
      case "text":
        return (text === "" ? "" : `<p>${text}</p>`) + children();
      case "header":
      case "sub_header":
      case "sub_sub_header": {
        const level = headingLevels[block.type];
        return `<h${level}>${text}</h${level}>${children()}`;
      }
      case "quote":
      case "callout":
        return `<blockquote>${text === "" ? "" : `<p>${text}</p>`}${children()}</blockquote>`;
      case "toggle":
        return `<details open><summary>${text}</summary>${children()}</details>`;
      case "code": {
        const language = plainText(block.properties?.language)
          .toLowerCase()
          .replace(/[^a-z0-9+#-]/g, "");
        const attribute = language === "" ? "" : ` class="language-${language}"`;
        return `<pre><code${attribute}>${escapeHtml(plainText(block.properties?.title))}</code></pre>`;
      }
      case "divider":
        return "<hr>";
      case "equation":
        return `<p>${escapeHtml(`$$${plainText(block.properties?.title)}$$`)}</p>`;
      case "bookmark": {
        const link = plainText(block.properties?.link);
        if (link === "") return "";
        const label = plainText(block.properties?.title) || link;
        return `<p><a href="${escapeHtml(hrefOf(link))}">${escapeHtml(label)}</a></p>`;
      }
      case "table":
        return tableHtml(block);
      case "column_list":
      case "column":
        return `<div>${children()}</div>`;
      case "page":
        return `<p><a href="${escapeHtml(pageLink(block.id))}">${escapeHtml(titleOf(block.id))}</a></p>`;
      case "alias": {
        const [target] = pointedTo(block);
        if (target === undefined) return "";
        return `<p><a href="${escapeHtml(pageLink(target))}">${escapeHtml(titleOf(target))}</a></p>`;
      }
      case "transclusion_container":
        return children();
      case "transclusion_reference": {
        const [original] = pointedTo(block);
        const container = original === undefined ? null : blockOf(records[original]);
        return container === null ? "" : blocksHtml(container.content);
      }
      default: {
        const plain = plainText(block.properties?.title);
        return plain === "" ? "" : `<p>${escapeHtml(plain)}</p>`;
      }
    }
  };

  const tableHtml = (table: Block): string => {
    const columns = Array.isArray(table.format?.table_block_column_order)
      ? (table.format.table_block_column_order as unknown[]).filter((column) => typeof column === "string")
      : [];
    const header = table.format?.table_block_column_header === true;
    const rows = (table.content ?? []).flatMap((id, index) => {
      const row = blockOf(records[id]);
      if (row === null || row.alive === false) return [];
      made.add(id);
      const cell = index === 0 && header ? "th" : "td";
      return [
        `<tr>${columns.map((column) => `<${cell}>${richHtml(row.properties?.[column])}</${cell}>`).join("")}</tr>`,
      ];
    });
    return `<table>${rows.join("")}</table>`;
  };

  const title = plainText(root.properties?.title) || "Untitled";
  const body = blocksHtml(root.content);
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>` +
    `<body><main><h1>${escapeHtml(title)}</h1>${body}</main></body></html>`;
  return { title, html, links };
}

const listTags: Record<string, "ul" | "ol"> = { bulleted_list: "ul", numbered_list: "ol", to_do: "ul" };
const headingLevels: Record<string, number> = { header: 2, sub_header: 3, sub_sub_header: 4 };

function isPage(block: Block): boolean {
  return block.type === "page" || block.type === "collection_view_page";
}

// The pages a block's text mentions.
function mentionedPages(block: Block): string[] {
  return Object.values(block.properties ?? {}).flatMap((text) =>
    (Array.isArray(text) ? text : []).flatMap(([, marks]) =>
      (Array.isArray(marks) ? marks : []).flatMap(([mark, value]) =>
        mark === "p" && typeof value === "string" ? [value] : [],
      ),
    ),
  );
}

// The block a link to a page, or a synced block, points at.
function pointedTo(block: Block): string[] {
  return ["alias_pointer", "transclusion_reference_pointer"].flatMap((key) => {
    const pointer = block.format?.[key];
    return isObject(pointer) && typeof pointer.id === "string" ? [pointer.id] : [];
  });
}

// The Notion page a link names, by its dashed id, when it is one on this site or on Notion's own hosts (or relative,
// as Notion writes links between its pages); null for any other link.
function notionLinkTarget(href: string, site: string): string | null {
  let url: URL;
  try {
    url = new URL(href, site);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const notionHost = host === "notion.so" || host.endsWith(".notion.so") || host === "app.notion.com";
  if (url.origin !== site && !notionHost) return null;
  return pageIdIn(url.pathname);
}

function plainText(text: RichText | undefined): string {
  return (Array.isArray(text) ? text : []).map(([segment]) => (typeof segment === "string" ? segment : "")).join("");
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
