import { describe, expect, it } from "vitest";
import {
  QUOTES,
  QUOTE_SLOT_MS,
  currentQuoteSlot,
  msToNextQuote,
  quoteForSlot,
  quoteParts,
} from "../quotes";

const NOW = Date.parse("2026-12-30T08:07:00Z");

describe("QUOTES", () => {
  it("holds each line once, with two marked main points", () => {
    expect(QUOTES).toHaveLength(35);
    expect(new Set(QUOTES).size).toBe(QUOTES.length);
    for (const quote of QUOTES) {
      expect(quoteParts(quote).filter((p) => p.point !== null)).toHaveLength(2);
    }
  });

  it("carries no emoji", () => {
    expect(QUOTES.join(" ")).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("quoteParts", () => {
  it("separates plain words from the main points and keeps every character", () => {
    expect(quoteParts("Better *questions* create better *solutions*.")).toEqual([
      { text: "Better ", point: null },
      { text: "questions", point: 0 },
      { text: " create better ", point: null },
      { text: "solutions", point: 1 },
      { text: ".", point: null },
    ]);
  });

  it("drops the empty start of a line that opens on a main point", () => {
    expect(quoteParts("*Action* wins.")[0]).toEqual({ text: "Action", point: 0 });
  });
});

describe("slots", () => {
  it("lasts 15 minutes", () => {
    expect(QUOTE_SLOT_MS).toBe(900_000);
    expect(currentQuoteSlot(NOW)).toBe(currentQuoteSlot(NOW + 7 * 60_000));
    expect(currentQuoteSlot(NOW + 8 * 60_000)).toBe(currentQuoteSlot(NOW) + 1);
  });

  it("knows how long is left", () => {
    expect(msToNextQuote(NOW)).toBe(8 * 60_000);
  });
});

describe("quoteForSlot", () => {
  const size = QUOTES.length;
  const round = Math.floor(currentQuoteSlot(NOW) / size);
  const roundOf = (r: number) =>
    Array.from({ length: size }, (_, i) => quoteForSlot(r * size + i));

  it("gives the same line for the same slot", () => {
    expect(quoteForSlot(12_345)).toBe(quoteForSlot(12_345));
  });

  it("shows every line once per round", () => {
    expect(new Set(roundOf(round)).size).toBe(size);
  });

  it("shuffles each round differently, and not in the written order", () => {
    expect(roundOf(round)).not.toEqual([...QUOTES]);
    expect(roundOf(round + 1)).not.toEqual(roundOf(round));
  });

  it("never shows the same line twice in a row, across 400 rounds", () => {
    let previous = quoteForSlot(round * size - 1);
    for (let slot = round * size; slot < (round + 400) * size; slot++) {
      const quote = quoteForSlot(slot);
      expect(quote).not.toBe(previous);
      previous = quote;
    }
  });
});
