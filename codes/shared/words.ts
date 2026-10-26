// Word counts that work for Chinese, which has no spaces between words: each Han character is one word, and each run
// of other non-space characters is one, so English counts as it splits on whitespace.

// A Han character: Chinese writing.
const han = String.raw`\p{Script=Han}`;
const hanCharacter = new RegExp(han, "u");
const word = new RegExp(`${han}|[^\\s${han}]+`, "gu");

// Whether the text has a Han character: how Chinese is told from English.
export function hasHan(text: string): boolean {
  return hanCharacter.test(text);
}

export function countWords(text: string): number {
  return text.match(word)?.length ?? 0;
}
