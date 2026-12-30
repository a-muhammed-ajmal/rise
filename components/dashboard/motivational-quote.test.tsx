import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MotivationalQuote, quoteForDay } from "./motivational-quote";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("quoteForDay", () => {
  it("returns the same quote for the same day", () => {
    expect(quoteForDay("2026-11-24")).toBe(quoteForDay("2026-11-24"));
  });

  it("steps to a different quote the next day", () => {
    expect(quoteForDay("2026-11-25")).not.toBe(quoteForDay("2026-11-24"));
  });

  it("works for dates before 1970 too", () => {
    expect(quoteForDay("1969-12-31").length).toBeGreaterThan(0);
  });

  it("carries no emoji", () => {
    const emoji = /\p{Extended_Pictographic}/u;
    for (let i = 0; i < 120; i++) {
      const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      expect(quoteForDay(day)).not.toMatch(emoji);
    }
  });
});

describe("MotivationalQuote", () => {
  const region = () => screen.getByRole("region", { name: "Daily motivation" });

  it("gives screen readers the day's quote as one sentence", () => {
    render(<MotivationalQuote date="2026-11-24" />);
    expect(region().querySelector(".sr-only")?.textContent).toBe(
      quoteForDay("2026-11-24"),
    );
  });

  it("brings the same words in one after another, hidden from screen readers", () => {
    render(<MotivationalQuote date="2026-11-24" />);
    const words = [
      ...region().querySelectorAll<HTMLElement>(".home-quote__word"),
    ];
    expect(words.map((w) => w.textContent).join(" ")).toBe(
      quoteForDay("2026-11-24"),
    );
    const delays = words.map((w) => parseInt(w.style.animationDelay, 10));
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(words.length);
    expect(words[0].closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("has no quotation-mark icon", () => {
    render(<MotivationalQuote date="2026-11-24" />);
    expect(region().querySelector("svg")).toBeNull();
  });

  it("defaults to today's Dubai date", () => {
    vi.useFakeTimers();
    // 21:00 UTC on the 23rd is already the 24th in Dubai.
    vi.setSystemTime(new Date("2026-11-23T21:00:00Z"));
    render(<MotivationalQuote />);
    expect(region().querySelector(".sr-only")?.textContent).toBe(
      quoteForDay("2026-11-24"),
    );
  });
});
