// The motivation lines on Home, and which one is showing.
//
// A new line comes up every 15 minutes, in a shuffled order. The order is
// worked out from the clock alone, so the server, the browser and every device
// agree without storing anything: each round goes through all the lines once
// before any repeats, then the next round is shuffled afresh.

/** How long one line stays up. */
export const QUOTE_SLOT_MS = 15 * 60_000;

/** The main points of each line are wrapped in asterisks; Home colours them. */
export const QUOTES: readonly string[] = [
  "*Strength* is built by facing *discomfort*.",
  "*Growth* happens when you choose *challenges* over comfort.",
  "*Responsibility* creates *control* over your life.",
  "Better *questions* create better *solutions*.",
  "High *standards* create higher *results*.",
  "*Calmness* grows through *controlled responses*.",
  "*Consistency* builds *trust and respect*.",
  "*Taking action* before feeling ready builds *confidence*.",
  "Replacing \"I can't\" with *\"How can I?\"* creates *solutions*.",
  "Living with *standards* builds *self-respect*.",
  "*Action* destroys *procrastination*.",
  "*Starting immediately* builds *momentum*.",
  "*Focused effort* creates meaningful *progress*.",
  "*Consistency* creates *mastery* over time.",
  "*Saying no* protects your *priorities*.",
  "*Finishing* what you start builds *confidence*.",
  "Prioritizing *important tasks* creates *real progress*.",
  "*Small daily actions* create *powerful results*.",
  "*Systems* create results that *goals* cannot.",
  "*Repeated actions* create your *future identity*.",
  "*Small improvements* create *lasting transformation*.",
  "Focusing on *today* reduces *overwhelm*.",
  "*Daily anchors* create *stability* during chaos.",
  "*Routines* reduce *decision fatigue*.",
  "*Time blocking* creates *deeper focus*.",
  "*Replacing habits* creates *lasting change*.",
  "*Small wins* build *self-trust*.",
  "*Aligned habits* create an *aligned life*.",
  "*Fixing repetitions* changes your *future*.",
  "*Learning from failure* creates *growth*.",
  "*Recording wins* strengthens *self-belief*.",
  "*Choosing your environment* shapes your *mindset*.",
  "*Learning from mentors* accelerates *progress*.",
  "*Visualization* prepares your mind for *success*.",
  "*Practicing gratitude* builds *emotional strength*.",
];

export type QuotePart = {
  text: string;
  /** Which main point this is (0 for the first, 1 for the second), or null for plain words. */
  point: number | null;
};

/** Splits a line into its plain words and its main points, in reading order. */
export function quoteParts(quote: string): QuotePart[] {
  return quote
    .split("*")
    .map((text, i) => ({ text, point: i % 2 === 1 ? (i - 1) / 2 : null }))
    .filter((part) => part.text !== "");
}

/** The 15-minute slot a moment falls in. */
export function currentQuoteSlot(now: number = Date.now()): number {
  return Math.floor(now / QUOTE_SLOT_MS);
}

/** Milliseconds until the next line is due. */
export function msToNextQuote(now: number = Date.now()): number {
  return QUOTE_SLOT_MS - (now % QUOTE_SLOT_MS);
}

// mulberry32: a small seeded generator, so a round always shuffles the same way.
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffledRound(round: number): number[] {
  const order = QUOTES.map((_, i) => i);
  const random = seededRandom(round);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** The line for a slot. */
export function quoteForSlot(slot: number): string {
  const size = QUOTES.length;
  const round = Math.floor(slot / size);
  const order = shuffledRound(round);
  // A round must not open with the line the last one closed on.
  if (order[0] === shuffledRound(round - 1)[size - 1]) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  return QUOTES[order[slot - round * size]];
}
