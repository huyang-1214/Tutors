// Records and their texts walked as plain JSON: what the Translations module (overlay, coverage, additions) and the
// translate step's checks share. Pure.

// A record or its text, walked as plain JSON.
export type Json = unknown;

// Fields that name a part rather than say anything: kept from the original, never translated, and how array items
// are matched.
export const identityKeys: readonly string[] = ["id", "ideaId"];

export const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The item of `translated` that stands for `item`: the one with the same id, else the one at the same place.
export function counterpart(translated: readonly Json[], item: Json, index: number): Json {
  if (isRecord(item)) {
    const key = identityKeys.find((candidate) => typeof item[candidate] === "string");
    if (key !== undefined) return translated.find((other) => isRecord(other) && other[key] === item[key]);
  }
  return translated[index];
}

// The original with each of its texts replaced by the translation's, where it has one. The shape (which fields and
// items there are) is the original's.
export function overlaid(original: Json, translation: Json): Json {
  if (typeof original === "string") return typeof translation === "string" ? translation : original;
  if (Array.isArray(original)) {
    if (!Array.isArray(translation)) return original;
    return original.map((item: Json, index) => overlaid(item, counterpart(translation, item, index)));
  }
  if (isRecord(original) && isRecord(translation)) {
    return Object.fromEntries(
      Object.entries(original).map(([key, value]) => [
        key,
        identityKeys.includes(key) || !(key in translation) ? value : overlaid(value, translation[key]),
      ]),
    );
  }
  return original;
}

// Whether the translation has every text `text` has.
export function covers(text: Json, translation: Json): boolean {
  if (typeof text === "string") return typeof translation === "string";
  if (Array.isArray(text)) {
    return (
      Array.isArray(translation) &&
      text.every((item: Json, index) => covers(item, counterpart(translation, item, index)))
    );
  }
  if (isRecord(text)) {
    return (
      isRecord(translation) &&
      Object.entries(text).every(
        ([key, value]) => value === undefined || identityKeys.includes(key) || covers(value, translation[key]),
      )
    );
  }
  return true;
}

// What of `translation`, a Translation of the text `before`, still translates `after`: the texts whose original is
// unchanged. Array items are matched as the overlay matches them; from the first that no longer translates, the rest go,
// so every item kept stays in its place.
export function stillTranslates(before: Json, after: Json, translation: Json): Json {
  if (typeof before === "string") return before === after && typeof translation === "string" ? translation : undefined;
  if (Array.isArray(translation)) {
    if (!Array.isArray(before) || !Array.isArray(after)) return undefined;
    const kept: Json[] = [];
    for (const [index, item] of translation.entries()) {
      const still = stillTranslates(counterpart(before, item, index), counterpart(after, item, index), item);
      if (still === undefined) break;
      kept.push(still);
    }
    return kept;
  }
  if (isRecord(translation)) {
    if (!isRecord(before) || !isRecord(after)) return undefined;
    return Object.fromEntries(
      Object.entries(translation).flatMap(([key, value]) => {
        if (identityKeys.includes(key)) return [[key, value]];
        const still = stillTranslates(before[key], after[key], value);
        return still === undefined ? [] : [[key, still]];
      }),
    );
  }
  return undefined;
}

// Every text in a record or its text, ids left out.
export function stringsOf(text: Json): string[] {
  if (typeof text === "string") return [text];
  if (Array.isArray(text)) return text.flatMap(stringsOf);
  if (isRecord(text)) {
    return Object.entries(text).flatMap(([key, value]) => (identityKeys.includes(key) ? [] : stringsOf(value)));
  }
  return [];
}
