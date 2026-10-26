// Seeded shuffles of a choice question's options, for Learn's Quiz and Grill's choice Questions: Claude's order gives
// nothing away, yet the same seed gives the same order every time.

// The choices in the seed's order, and where each index into Claude's order has moved to.
export function shuffleChoices(
  choices: readonly string[],
  seed: number,
): { choices: string[]; moved: (original: number) => number } {
  const random = mulberry32(seed);
  // order[k] is the original index of the choice now at k.
  const order = choices.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [order[k], order[j]] = [order[j] as number, order[k] as number];
  }
  return {
    choices: order.map((original) => choices[original] as string),
    moved: (original) => order.indexOf(original),
  };
}

// A seed from text (32-bit FNV-1a), for seeding by names such as a Session's id.
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const unit of new TextEncoder().encode(text)) hash = Math.imul(hash ^ unit, 0x01000193) >>> 0;
  return hash;
}

// A small seeded generator (mulberry32), giving numbers in [0, 1).
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
