// The address rules every request the app makes of the web goes by, the WebFetcher's and the PageRenderer's browser's
// alike: only http and https, never this computer (localhost, loopback, the machine's own addresses) nor a link-local
// address (a cloud server's metadata service), checked after resolving the name. Private network addresses are
// allowed, for an intranet wiki.
import { lookup } from "node:dns/promises";
import { isIP, isIPv4, type LookupFunction } from "node:net";
import { networkInterfaces } from "node:os";
import type { WebProblem } from "../../shared/schemas";
import { isWebAddress } from "../../shared/webLinks";

// What the app tells the sites it reads: the WebFetcher's User-Agent, and the end of the browser's.
export const userAgent = "Learn & Grill (personal study tool)";

// What the rules need to know: what a name resolves to, and this machine's own addresses.
export type NameResolution = {
  resolve(hostname: string): Promise<string[]>;
  ownAddresses(): string[];
};

// The system's name resolution and this machine's network interfaces' addresses.
export const nodeNames: NameResolution = {
  resolve: async (hostname) => (await lookup(hostname, { all: true })).map((entry) => entry.address),
  ownAddresses: () =>
    Object.values(networkInterfaces())
      .flat()
      .flatMap((info) => (info === undefined ? [] : [info.address])),
};

// The addresses this address's host resolves to, all of them allowed; or why it may not be fetched. Aborting `signal`
// makes it reject with the signal's reason.
export async function checkedAddresses(
  url: URL,
  names: NameResolution,
  signal?: AbortSignal,
): Promise<string[] | { problem: WebProblem }> {
  if (!isWebAddress(url)) return { problem: { kind: "notHttp" } };
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return { problem: { kind: "thisComputer" } };
  let addresses: string[];
  try {
    addresses = isIP(host) === 0 ? await untilAborted(names.resolve(host), signal) : [host];
  } catch (error) {
    if (signal?.aborted === true) throw error;
    return { problem: { kind: "unreachable" } };
  }
  if (addresses.length === 0) return { problem: { kind: "unreachable" } };
  const own = new Set(names.ownAddresses().map(canonicalAddress));
  const canonical = addresses.map(canonicalAddress);
  if (canonical.some((address) => isLoopback(address) || own.has(address)))
    return { problem: { kind: "thisComputer" } };
  if (canonical.some(isLinkLocal)) return { problem: { kind: "linkLocal" } };
  return addresses;
}

// The promise, or a rejection with the signal's reason once it aborts: name resolution takes no signal.
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

// An IP address written one way: IPv4 dotted (an IPv4-mapped IPv6 address too), IPv6 as eight lowercase groups with
// no leading zeros, and no zone (`%7`). Anything else is returned lowercased.
export function canonicalAddress(address: string): string {
  const bare = address
    .replace(/^\[|\]$/g, "")
    .replace(/%.*$/, "")
    .toLowerCase();
  if (isIPv4(bare) || isIP(bare) !== 6) return bare;
  let text = bare;
  // A dotted IPv4 tail becomes two groups.
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (tail !== null) {
    const [a, b, c, d] = tail.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", rest] = text.split("::") as [string, string | undefined];
  const headGroups = head === "" ? [] : head.split(":");
  const restGroups = rest === undefined || rest === "" ? [] : rest.split(":");
  const zeros = rest === undefined ? [] : Array<string>(8 - headGroups.length - restGroups.length).fill("0");
  const groups = [...headGroups, ...zeros, ...restGroups].map((group) => parseInt(group, 16));
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const [high = 0, low = 0] = groups.slice(6);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return groups.map((group) => group.toString(16)).join(":");
}

// Loopback (127.0.0.0/8, ::1) or "this host" (0.0.0.0/8, ::), in canonical form.
function isLoopback(address: string): boolean {
  if (isIPv4(address)) return address.startsWith("127.") || address.startsWith("0.");
  return address === "0:0:0:0:0:0:0:1" || address === "0:0:0:0:0:0:0:0";
}

// Link-local (169.254.0.0/16, fe80::/10), in canonical form: where cloud servers answer with their metadata.
function isLinkLocal(address: string): boolean {
  if (isIPv4(address)) return address.startsWith("169.254.");
  return (parseInt(address.split(":")[0] ?? "", 16) & 0xffc0) === 0xfe80;
}

// Whether the browser may make this request, by the address rules (addressRules.ts): null when it may, else why not.
// A web socket (ws:, wss:) is checked as the http or https address of its host.
export async function checkRequest(address: string, names: NameResolution): Promise<WebProblem | null> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { kind: "invalidLink" };
  }
  if (url.protocol === "ws:" || url.protocol === "wss:") url = new URL(`http${url.href.slice(2)}`);
  const checked = await checkedAddresses(url, names);
  return "problem" in checked ? checked.problem : null;
}

// A name lookup for Node's sockets that answers with `addresses` whatever the name. The socket still uses the host
// name for TLS (SNI and the certificate check), as the request's Host header does.
export function pinnedLookup(addresses: string[]): LookupFunction {
  const entries = addresses.map((address) => ({ address, family: isIPv4(address) ? 4 : 6 }));
  return (_hostname, options, callback) => {
    const wanted =
      options.family === 4 || options.family === 6
        ? entries.filter(({ family }) => family === options.family)
        : entries;
    const [first] = wanted;
    if (first === undefined) {
      callback(Object.assign(new Error("No checked address of the family asked for."), { code: "ENOTFOUND" }), "");
    } else if (options.all === true) callback(null, wanted);
    else callback(null, first.address, first.family);
  };
}
