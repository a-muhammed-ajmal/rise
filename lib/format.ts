import { format, parseISO } from "date-fns";

// AED currency — per spec, all amounts in UAE Dirham
export function formatAED(amount: number): string {
  return new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

// formatAED for narrow tiles. Intl joins "AED" and the number with a
// no-break space, so a long amount in a half-width card can only wrap
// mid-number ("AED 123,45" / "6.78"). A plain space lets it wrap cleanly as
// "AED" / "123,456.78" instead; on one line the two look identical.
export function formatAEDWrappable(amount: number): string {
  return formatAED(amount).replace(/\s+/g, " ");
}

// An exact amount (two decimals, thousands grouping) without the currency
// code — for a summary tile that shows "AED" as its own small label. Rounds to
// whole fils and folds -0 into 0, so a balanced total never reads "-0.00".
export function formatAmount(amount: number): string {
  const fils = Math.round(amount * 100) / 100;
  return new Intl.NumberFormat("en-AE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fils === 0 ? 0 : fils);
}

// A stored moment (timestamptz) names its zone, and is shown on Dubai's clock
// whatever zone the server or device is in. A plain date is shown as it is.
function asShown(value: string): Date {
  if (!/T.*(Z|[+-]\d{2}(:?\d{2})?)$/.test(value)) return parseISO(value);
  const { date, time } = toDubaiDateTime(parseISO(value));
  return parseISO(`${date}T${time}`);
}

// DD/MM/YYYY — per spec date format
export function formatDate(dateStr: string): string {
  return format(asShown(dateStr), "dd/MM/yyyy");
}

// 12-hour time — per spec time format
export function formatTime(dateStr: string): string {
  return format(asShown(dateStr), "hh:mm a");
}

export function formatDateTime(dateStr: string): string {
  return format(asShown(dateStr), "dd/MM/yyyy hh:mm a");
}

// Human-friendly relative date labels
// "Today" / "Yesterday" / "Tomorrow" against the Dubai calendar day, else
// DD/MM/YYYY. Compared as Dubai dates rather than with date-fns' isToday(),
// which reads the runtime's own zone: a UTC server rendering between 00:00 and
// 04:00 Dubai called today's tasks "Tomorrow" and disagreed with the browser.
export function formatRelativeDate(dateStr: string): string {
  const day = dateStr.slice(0, 10);
  const today = todayISO();
  if (day === today) return "Today";
  if (day === addDaysISO(today, -1)) return "Yesterday";
  if (day === addDaysISO(today, 1)) return "Tomorrow";
  return format(parseISO(day), "dd/MM/yyyy");
}

// Any instant as YYYY-MM-DD in Asia/Dubai timezone (UTC+4, no DST).
// Intl resolves the zone properly, so this is correct regardless of the host
// TZ — unlike adding 4h and formatting in local time, which only works on a
// UTC machine.
export function toDubaiISODate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  const d = parts.find((p) => p.type === "day")!.value;
  return `${y}-${m}-${d}`;
}

// The instant a Dubai wall-clock date and time names. Task due times, habit
// times and reminders are all entered in Dubai time; "+04:00" says so, where
// `new Date("…T15:00:00")` would use whatever zone the device or server is in.
// Accepts "HH:MM" or the "HH:MM:SS" Postgres returns. Null when unparseable.
export function dubaiInstant(isoDate: string, time: string): Date | null {
  const instant = new Date(`${isoDate}T${time.slice(0, 5)}:00+04:00`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

// When a Dubai day begins, for comparing with a timestamptz column. Without the
// offset Postgres reads midnight UTC, which is 4:00 AM in Dubai.
export function dubaiDayStart(isoDate: string): string {
  return `${isoDate}T00:00:00+04:00`;
}

// An instant as its Dubai wall-clock { date: "YYYY-MM-DD", time: "HH:MM" } —
// the inverse of dubaiInstant. Slicing an ISO string instead reads UTC, which
// is four hours behind and the wrong day before 04:00.
export function toDubaiDateTime(instant: Date): { date: string; time: string } {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  return { date: toDubaiISODate(instant), time };
}

// The time a reminder gets when only its day was chosen.
export const DEFAULT_REMINDER_TIME = "09:00";

// A task reminder as stored (an ISO instant) from its Dubai date and optional
// time. Null when there is no date.
export function reminderToISO(isoDate: string, time: string): string | null {
  if (!isoDate) return null;
  return (
    dubaiInstant(isoDate, time || DEFAULT_REMINDER_TIME)?.toISOString() ?? null
  );
}

// Shift a Dubai calendar date (YYYY-MM-DD) by whole days, staying in Dubai time.
export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return shifted.toISOString().slice(0, 10);
}

// Today as YYYY-MM-DD in Asia/Dubai timezone (UTC+4, no DST)
export function todayISO(): string {
  return toDubaiISODate(new Date());
}

// Day of week (0=Sun…6=Sat) in Asia/Dubai timezone
export function todayDOW(): number {
  const [y, mo, d] = todayISO().split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

// Current hour (0–23) in Asia/Dubai timezone
export function currentHourDubai(): number {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Dubai",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  return parseInt(parts.find((p) => p.type === "hour")!.value, 10);
}

// Convert YYYY-MM-DD → Date object
export function parseDate(dateStr: string): Date {
  return parseISO(dateStr);
}

// True when a task's due moment has passed (Asia/Dubai, UTC+4, no DST).
// With a due_time, compares against the exact deadline instant.
// Date-only: past only once the due day has fully ended (i.e. due_date is before today).
export function isPastDeadline(
  dueDate: string,
  dueTime?: string | null,
): boolean {
  if (dueTime) {
    const deadline = dubaiInstant(dueDate, dueTime);
    if (deadline) return Date.now() > deadline.getTime();
    // Unparseable time — fall through to the date-only comparison.
  }
  return dueDate < todayISO();
}

// Clip a label to `max` characters, appending an ellipsis when it overflows.
// Used for project names on task cards, where space is fixed.
export function truncateLabel(text: string, max = 15): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

// Convert HH:MM (24h stored format) → "h:mm AM/PM" display
export function display12h(time: string): string {
  const [hStr, mStr] = time.split(":");
  const h24 = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
}
