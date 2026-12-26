import { describe, it, expect, vi, afterEach } from "vitest";
import {
  formatAED,
  formatAEDWrappable,
  formatAmount,
  formatDate,
  formatTime,
  formatDateTime,
  formatRelativeDate,
  todayISO,
  todayDOW,
  currentHourDubai,
  parseDate,
  display12h,
  isPastDeadline,
  truncateLabel,
  dubaiDayStart,
  dubaiInstant,
  toDubaiISODate,
  toDubaiDateTime,
  reminderToISO,
} from "../format";

describe("formatAED", () => {
  it("formats whole numbers with two decimals", () => {
    const result = formatAED(100);
    expect(result).toContain("100.00");
    expect(result).toContain("AED");
  });

  it("formats decimal amounts", () => {
    const result = formatAED(49.5);
    expect(result).toContain("49.50");
  });

  it("formats zero", () => {
    const result = formatAED(0);
    expect(result).toContain("0.00");
  });

  it("formats large amounts with grouping", () => {
    const result = formatAED(1234567.89);
    expect(result).toContain("1,234,567.89");
  });

  it("formats negative amounts", () => {
    const result = formatAED(-250.75);
    expect(result).toContain("250.75");
  });
});

describe("formatAmount", () => {
  it("shows the exact amount with two decimals and no currency code", () => {
    expect(formatAmount(1977.41)).toBe("1,977.41");
    expect(formatAmount(12345.6)).toBe("12,345.60");
    expect(formatAmount(0)).toBe("0.00");
  });

  it("rounds float noise to whole fils", () => {
    expect(formatAmount(0.1 + 0.2)).toBe("0.30");
  });

  it("keeps the sign of a negative total", () => {
    expect(formatAmount(-1500.25)).toBe("-1,500.25");
  });

  it("never shows -0.00 for a total that rounds to zero", () => {
    expect(formatAmount(-0.004)).toBe("0.00");
  });
});

describe("formatAEDWrappable", () => {
  it("matches formatAED except for a breakable space after the currency", () => {
    expect(formatAEDWrappable(123456.78)).toBe("AED 123,456.78");
    expect(formatAEDWrappable(123456.78)).toBe(
      formatAED(123456.78).replace(/\s+/g, " "),
    );
  });

  it("contains no no-break spaces", () => {
    for (const amount of [0, 5, -250.75, 98765432.1]) {
      expect(formatAEDWrappable(amount)).not.toMatch(/[\u00a0\u202f]/);
    }
  });

  it("keeps the sign attached to the currency code", () => {
    expect(formatAEDWrappable(-12.5)).toBe("-AED 12.50");
  });
});

describe("formatDate", () => {
  it("formats ISO date string to DD/MM/YYYY", () => {
    expect(formatDate("2026-06-23")).toBe("23/06/2026");
  });

  it("formats date with time component", () => {
    expect(formatDate("2026-01-15T10:30:00Z")).toBe("15/01/2026");
  });

  it("handles end of year", () => {
    expect(formatDate("2026-12-31")).toBe("31/12/2026");
  });
});

describe("formatTime", () => {
  it("formats to 12-hour time with AM", () => {
    expect(formatTime("2026-06-23T09:05:00")).toBe("09:05 AM");
  });

  it("formats to 12-hour time with PM", () => {
    expect(formatTime("2026-06-23T14:30:00")).toBe("02:30 PM");
  });

  it("formats midnight", () => {
    expect(formatTime("2026-06-23T00:00:00")).toBe("12:00 AM");
  });

  it("formats noon", () => {
    expect(formatTime("2026-06-23T12:00:00")).toBe("12:00 PM");
  });
});

describe("a stored moment", () => {
  it("reads as Dubai's date and time, whatever zone it runs in", () => {
    // 12:30 AM on 01/07 in Dubai, still 30/06 in UTC.
    for (const stored of ["2026-06-30T20:30:00+00:00", "2026-06-30T20:30:00.123456+00:00", "2026-06-30T20:30:00Z", "2026-07-01T00:30:00+04:00"]) {
      expect(formatDate(stored)).toBe("01/07/2026");
      expect(formatTime(stored)).toBe("12:30 AM");
      expect(formatDateTime(stored)).toBe("01/07/2026 12:30 AM");
    }
  });
});

describe("formatDateTime", () => {
  it("combines date and time formatting", () => {
    expect(formatDateTime("2026-06-23T14:30:00")).toBe("23/06/2026 02:30 PM");
  });

  it("handles morning time", () => {
    expect(formatDateTime("2026-01-01T08:15:00")).toBe("01/01/2026 08:15 AM");
  });
});

describe("formatRelativeDate", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns "Today" for today\'s date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00"));
    expect(formatRelativeDate("2026-06-23")).toBe("Today");
  });

  it('returns "Yesterday" for yesterday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00"));
    expect(formatRelativeDate("2026-06-22")).toBe("Yesterday");
  });

  it('returns "Tomorrow" for tomorrow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00"));
    expect(formatRelativeDate("2026-06-24")).toBe("Tomorrow");
  });

  it("returns DD/MM/YYYY for other dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00"));
    expect(formatRelativeDate("2026-07-01")).toBe("01/07/2026");
  });

  // Regression: date-fns' isToday() read the runtime's zone, so between 00:00
  // and 04:00 Dubai a UTC server still saw the previous day and labelled
  // today's tasks "Tomorrow".
  it("uses the Dubai day just after Dubai midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T21:30:00Z")); // 01:30 on 24 June in Dubai
    expect(formatRelativeDate("2026-06-24")).toBe("Today");
    expect(formatRelativeDate("2026-06-23")).toBe("Yesterday");
    expect(formatRelativeDate("2026-06-25")).toBe("Tomorrow");
  });

  it("reads only the date part of a timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00Z"));
    expect(formatRelativeDate("2026-06-23T05:00:00Z")).toBe("Today");
    expect(formatRelativeDate("2026-01-05T05:00:00Z")).toBe("05/01/2026");
  });
});

describe("todayISO", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns YYYY-MM-DD for today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T15:30:00"));
    expect(todayISO()).toBe("2026-06-23");
  });

  it("matches ISO date format", () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("parseDate", () => {
  it("parses ISO date string to Date object", () => {
    const date = parseDate("2026-06-23");
    expect(date).toBeInstanceOf(Date);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(5); // 0-indexed
    expect(date.getDate()).toBe(23);
  });

  it("parses ISO datetime string", () => {
    const date = parseDate("2026-06-23T14:30:00Z");
    expect(date).toBeInstanceOf(Date);
  });
});

describe("todayDOW", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the day of week for today in Asia/Dubai", () => {
    // 2026-06-23 is a Tuesday
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T15:30:00Z"));
    expect(todayDOW()).toBe(2);
  });

  it("rolls over correctly near the Dubai midnight boundary", () => {
    // 2026-06-23T21:00:00Z is 2026-06-24T01:00 in Dubai (UTC+4) — Wednesday
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T21:00:00Z"));
    expect(todayDOW()).toBe(3);
  });
});

describe("currentHourDubai", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the current hour in Asia/Dubai (UTC+4)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T10:00:00Z"));
    expect(currentHourDubai()).toBe(14);
  });

  it("wraps past midnight correctly", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T21:00:00Z"));
    expect(currentHourDubai()).toBe(1);
  });
});

describe("isPastDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is false before a timed deadline", () => {
    vi.useFakeTimers();
    // Dubai 17:30 on 2026-06-23 == 13:30 UTC; now is 12:00 UTC (before)
    vi.setSystemTime(new Date("2026-06-23T12:00:00Z"));
    expect(isPastDeadline("2026-06-23", "17:30")).toBe(false);
  });

  it("is true after a timed deadline", () => {
    vi.useFakeTimers();
    // now is 14:00 UTC == 18:00 Dubai
    vi.setSystemTime(new Date("2026-06-23T14:00:00Z"));
    // 17:30 Dubai deadline has passed
    expect(isPastDeadline("2026-06-23", "17:30")).toBe(true);
    // 19:00 Dubai deadline is still ahead
    expect(isPastDeadline("2026-06-23", "19:00")).toBe(false);
  });

  it("date-only: not past for today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T10:00:00Z")); // Dubai 14:00, same day
    expect(isPastDeadline("2026-06-23")).toBe(false);
  });

  it("date-only: not past for a future day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-22T10:00:00Z"));
    expect(isPastDeadline("2026-06-23")).toBe(false);
  });

  it("date-only: past once the due day has ended", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-24T10:00:00Z"));
    expect(isPastDeadline("2026-06-23")).toBe(true);
  });

  it("treats null due_time as date-only", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-24T10:00:00Z"));
    expect(isPastDeadline("2026-06-23", null)).toBe(true);
  });

  // Regression: Postgres `time` columns come back as "HH:MM:SS", which used to
  // build an invalid Date ("…T17:30:00:00+04:00") and make every timed task
  // look permanently upcoming.
  it("handles HH:MM:SS due_time from Postgres — past", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T14:00:00Z")); // Dubai 18:00
    expect(isPastDeadline("2026-06-23", "17:30:00")).toBe(true);
  });

  it("handles HH:MM:SS due_time from Postgres — upcoming", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T12:00:00Z")); // Dubai 16:00
    expect(isPastDeadline("2026-06-23", "17:30:00")).toBe(false);
  });

  it("treats a long-overdue timed task as past", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-30T08:00:00Z"));
    expect(isPastDeadline("2026-07-24", "11:37:00")).toBe(true);
  });

  it("falls back to date-only when due_time is unparseable", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-24T10:00:00Z"));
    expect(isPastDeadline("2026-06-23", "not-a-time")).toBe(true);
    expect(isPastDeadline("2026-06-25", "not-a-time")).toBe(false);
  });
});

describe("truncateLabel", () => {
  it("returns short text unchanged", () => {
    expect(truncateLabel("Website")).toBe("Website");
  });

  it("returns text of exactly the limit unchanged", () => {
    expect(truncateLabel("123456789012345")).toBe("123456789012345");
  });

  it("truncates past the limit to 15 chars plus an ellipsis", () => {
    expect(truncateLabel("1234567890123456")).toBe("123456789012345...");
  });

  it("respects a custom limit", () => {
    expect(truncateLabel("abcdefgh", 3)).toBe("abc...");
  });

  it("handles an empty string", () => {
    expect(truncateLabel("")).toBe("");
  });
});

describe("display12h", () => {
  it("formats a morning time", () => {
    expect(display12h("09:05")).toBe("9:05 AM");
  });

  it("formats an afternoon time", () => {
    expect(display12h("14:30")).toBe("2:30 PM");
  });

  it("formats midnight as 12 AM", () => {
    expect(display12h("00:00")).toBe("12:00 AM");
  });

  it("formats noon as 12 PM", () => {
    expect(display12h("12:00")).toBe("12:00 PM");
  });

  it("ignores a trailing seconds component", () => {
    expect(display12h("14:30:00")).toBe("2:30 PM");
  });
});

describe("Dubai date and time", () => {
  it("reads a wall-clock time as Dubai time, whatever the device's zone", () => {
    expect(dubaiInstant("2026-12-26", "17:00")?.toISOString()).toBe("2026-12-26T13:00:00.000Z");
    expect(dubaiInstant("2026-12-26", "17:00:00")?.toISOString()).toBe("2026-12-26T13:00:00.000Z");
    expect(dubaiInstant("2026-12-26", "nope")).toBeNull();
  });

  it("starts a Dubai day at 8 PM UTC the evening before", () => {
    expect(new Date(dubaiDayStart("2026-06-23")).toISOString()).toBe("2026-06-22T20:00:00.000Z");
    expect(toDubaiISODate(new Date(dubaiDayStart("2026-06-23")))).toBe("2026-06-23");
  });

  it("gives back the wall clock, on the Dubai day", () => {
    expect(toDubaiDateTime(new Date("2026-12-26T21:30:00Z"))).toEqual({
      date: "2026-12-27",
      time: "01:30",
    });
    expect(toDubaiDateTime(new Date("2026-12-26T20:00:00Z")).time).toBe("00:00");
  });

  it("keeps a reminder where it is however often the task is saved", () => {
    let stored = reminderToISO("2026-12-26", "02:15");
    for (let i = 0; i < 3; i += 1) {
      const { date, time } = toDubaiDateTime(new Date(stored ?? ""));
      stored = reminderToISO(date, time);
    }
    expect(stored).toBe("2026-12-25T22:15:00.000Z");
  });

  it("uses 9:00 AM when only the day is chosen, and nothing without a day", () => {
    expect(reminderToISO("2026-12-26", "")).toBe("2026-12-26T05:00:00.000Z");
    expect(reminderToISO("", "10:00")).toBeNull();
    expect(reminderToISO("nope", "10:00")).toBeNull();
  });
});
