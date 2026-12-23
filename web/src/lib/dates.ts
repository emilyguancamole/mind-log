/** Locale-aware date formatting, with formatters created once (Intl constructors are slow on iOS). */

const make = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, o);

const F = {
  day: make({ day: 'numeric' }),
  weekdayShort: make({ weekday: 'short' }),
  weekdayLong: make({ weekday: 'long' }),
  monthYear: make({ month: 'long', year: 'numeric' }),
  fullDate: make({ month: 'long', day: 'numeric', year: 'numeric' }),
  longDate: make({ weekday: 'long', month: 'long', day: 'numeric' }),
  time: make({ hour: 'numeric', minute: '2-digit' }),
  monthDay: make({ month: 'short', day: 'numeric' }),
  shortDate: make({ month: 'short', day: 'numeric', year: 'numeric' }),
  monthShortYear: make({ month: 'short', year: 'numeric' }),
  monthShort: make({ month: 'short' }),
  monthNarrow: make({ month: 'narrow' }),
};

export const dayNumber = (t: number) => F.day.format(t);
export const weekdayShort = (t: number) => F.weekdayShort.format(t);
export const weekdayLong = (t: number) => F.weekdayLong.format(t);
export const monthYear = (t: number) => F.monthYear.format(t);
export const fullDate = (t: number) => F.fullDate.format(t);
export const longDate = (t: number) => F.longDate.format(t);
export const timeOfDay = (t: number) => F.time.format(t);

export const shortDate = (t: number) => F.shortDate.format(t);
export const monthShortYear = (t: number) => F.monthShortYear.format(t);
export const monthNarrow = (t: number) => F.monthNarrow.format(t);

/** "Oct 2025 – Dec 2026", or one month when both fall in it. */
export function monthSpan(from: number, to: number): string {
  const a = monthShortYear(from);
  const b = monthShortYear(to);
  return a === b ? a : `${a} – ${b}`;
}

/** A calendar period starting at `start` and lasting `months`: "Mar 2026", "Jan–Mar 2026", "2026", "2024–2025". */
export function periodLabel(start: number, months: number): string {
  const d = new Date(start);
  const year = d.getFullYear();
  if (months === 1) return monthShortYear(start);
  if (months < 12) return `${F.monthShort.format(start)}–${F.monthShort.format(new Date(year, d.getMonth() + months - 1, 1))} ${year}`;
  return months === 12 ? String(year) : `${year}–${year + months / 12 - 1}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as `YYYY-MM-DD` (sortable). */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Today", "Yesterday", "Dec 3", or "Dec 3, 2025" for other years. */
export function dayLabel(t: number, now = Date.now()): string {
  if (sameDay(t, now)) return 'Today';
  const n = new Date(now);
  if (sameDay(t, new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime())) return 'Yesterday';
  return new Date(t).getFullYear() === n.getFullYear() ? F.monthDay.format(t) : F.shortDate.format(t);
}

/** dayLabel for use mid-sentence: "today", "yesterday", "Dec 3". */
export function dayPhrase(t: number, now = Date.now()): string {
  const label = dayLabel(t, now);
  return label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label;
}

export function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

export function monthKey(t: number): number {
  const d = new Date(t);
  return d.getFullYear() * 12 + d.getMonth();
}

/** Same calendar day in an earlier year ("On this day"). */
export function isAnniversary(t: number, now: number): boolean {
  const d = new Date(t);
  const n = new Date(now);
  return d.getFullYear() < n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

export function yearsAgo(t: number, now: number): string {
  const y = new Date(now).getFullYear() - new Date(t).getFullYear();
  return y === 1 ? '1 year ago' : `${y} years ago`;
}


/** For <input type="datetime-local">, in local time. */
export function toLocalInput(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(s: string): number | null {
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? t : null;
}

export function relativeTime(t: number, now = Date.now()): string {
  const s = Math.round((now - t) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return fullDate(t);
}
