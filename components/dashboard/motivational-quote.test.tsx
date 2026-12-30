import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("next/font/google", () => ({ Lora: () => ({ className: "lora" }) }));

import { currentQuoteSlot, quoteForSlot } from "@/lib/quotes";
import { MotivationalQuote } from "./motivational-quote";

const NOW = new Date("2026-12-30T08:07:00Z");
const plain = (slot: number) => quoteForSlot(slot).replaceAll("*", "");
const region = () => screen.getByRole("region", { name: "Motivation" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MotivationalQuote", () => {
  it("shows the current line as one sentence, without the markers", () => {
    const slot = currentQuoteSlot();
    render(<MotivationalQuote slot={slot} />);
    expect(region().textContent).toBe(plain(slot));
  });

  it("colours its two main points differently", () => {
    render(<MotivationalQuote slot={currentQuoteSlot()} />);
    expect(region().querySelectorAll(".home-quote__a")).toHaveLength(1);
    expect(region().querySelectorAll(".home-quote__b")).toHaveLength(1);
  });

  it("changes by itself every 15 minutes", () => {
    const slot = currentQuoteSlot();
    render(<MotivationalQuote slot={slot} />);
    act(() => vi.advanceTimersByTime(8 * 60_000 - 1));
    expect(region().textContent).toBe(plain(slot));
    act(() => vi.advanceTimersByTime(1));
    expect(region().textContent).toBe(plain(slot + 1));
    act(() => vi.advanceTimersByTime(15 * 60_000));
    expect(region().textContent).toBe(plain(slot + 2));
  });

  it("catches up when a sleeping phone comes back", () => {
    const slot = currentQuoteSlot();
    render(<MotivationalQuote slot={slot} />);
    // The clock moves on without the timer firing, as on a locked phone.
    vi.setSystemTime(new Date(NOW.getTime() + 60 * 60_000));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(region().textContent).toBe(plain(slot + 4));
  });

  it("stops its timer when it leaves the page", () => {
    const { unmount } = render(<MotivationalQuote slot={currentQuoteSlot()} />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
