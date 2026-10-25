// Word counts that work for Chinese, which has no spaces between words: each Han character is one word, and each run
// of other non-space characters is one, so English counts as it splits on whitespace.

const word = /\p{Script=Han}|[^\s\p{Script=Han}]+/gu;

export function countWords(text: string): number {
  return text.match(word)?.length ?? 0;
}
