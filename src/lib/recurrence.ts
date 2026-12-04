import { addDays, icsDate, icsUtc, parseDate, wallTimeToInstant } from './time';

export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type Preset =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'workdays'
  | 'weekend'
  | 'custom';

export interface Recurrence {
  preset: Preset;
  freq: Freq;
  interval: number;
  byDay: Weekday[];
  end: 'never' | 'until' | 'count';
  until: string; // YYYY-MM-DD
  count: number;
  /** Raw RRULE typed by the user; overrides everything else when set. */
  raw: string;
}

export const defaultRecurrence: Recurrence = {
  preset: 'none',
  freq: 'WEEKLY',
  interval: 1,
  byDay: [],
  end: 'never',
  until: '',
  count: 10,
  raw: '',
};

interface NormalizedRule {
  freq: Freq;
  interval: number;
  byDay: Weekday[];
  until?: string;
  count?: number;
}

function normalize(rec: Recurrence): NormalizedRule | null {
  switch (rec.preset) {
    case 'none':
      return null;
    case 'daily':
      return { freq: 'DAILY', interval: 1, byDay: [] };
    case 'weekly':
      return { freq: 'WEEKLY', interval: 1, byDay: [] };
    case 'monthly':
      return { freq: 'MONTHLY', interval: 1, byDay: [] };
    case 'yearly':
      return { freq: 'YEARLY', interval: 1, byDay: [] };
    case 'workdays':
      return { freq: 'WEEKLY', interval: 1, byDay: ['MO', 'TU', 'WE', 'TH', 'FR'] };
    case 'weekend':
      return { freq: 'WEEKLY', interval: 1, byDay: ['SA', 'SU'] };
    case 'custom':
      return {
        freq: rec.freq,
        interval: Math.max(1, Math.floor(rec.interval) || 1),
        byDay: rec.freq === 'WEEKLY' ? rec.byDay : [],
        until: rec.end === 'until' && parseDate(rec.until) ? rec.until : undefined,
        count: rec.end === 'count' ? Math.max(1, Math.floor(rec.count) || 1) : undefined,
      };
  }
}

export function isRecurring(rec: Recurrence): boolean {
  return rec.raw.trim() !== '' || rec.preset !== 'none';
}

export function cleanRaw(raw: string): string {
  return raw.trim().replace(/^RRULE:/i, '');
}

/**
 * RRULE value (without the "RRULE:" prefix) or null.
 * UNTIL is a DATE for all-day events and the end of that day (UTC) otherwise, per RFC 5545.
 */
export function toRRule(
  rec: Recurrence,
  ctx: { allDay: boolean; timeZone: string }
): string | null {
  if (rec.raw.trim()) return cleanRaw(rec.raw);
  const r = normalize(rec);
  if (!r) return null;
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.byDay.length) parts.push(`BYDAY=${WEEKDAYS.filter((d) => r.byDay.includes(d)).join(',')}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  if (r.until) {
    const u = parseDate(r.until)!;
    parts.push(
      ctx.allDay
        ? `UNTIL=${icsDate(u.year, u.month, u.day)}`
        : `UNTIL=${icsUtc(wallTimeToInstant({ ...u, hour: 23, minute: 59 }, ctx.timeZone))}`
    );
  }
  return parts.join(';');
}

type YMD = { year: number; month: number; day: number };

const dayNumber = (d: YMD) => Date.UTC(d.year, d.month - 1, d.day) / 86400000;
/** 0 = Monday */
const weekdayIndex = (d: YMD) => (new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() + 6) % 7;

/**
 * Expands the rule into the first `limit` occurrence dates (wall dates in the event zone).
 * Returns null for raw RRULEs, which are not interpreted.
 */
export function occurrences(startDate: string, rec: Recurrence, limit = 6): YMD[] | null {
  const start = parseDate(startDate);
  if (!start) return [];
  if (rec.raw.trim()) return null;
  const r = normalize(rec);
  if (!r) return [start];

  const until = r.until ? parseDate(r.until) : null;
  const untilNum = until ? dayNumber(until) : Infinity;
  const startNum = dayNumber(start);
  const startWeek = Math.floor((startNum - weekdayIndex(start)) / 7);
  const byDay = r.byDay.length ? r.byDay.map((d) => WEEKDAYS.indexOf(d)) : [weekdayIndex(start)];
  const max = Math.min(limit, r.count ?? Infinity);

  const out: YMD[] = [];
  for (let i = 0; i < 3700 && out.length < max; i++) {
    const d = addDays(start.year, start.month, start.day, i);
    const n = startNum + i;
    if (n > untilNum) break;
    let match = i === 0;
    if (!match) {
      switch (r.freq) {
        case 'DAILY':
          match = i % r.interval === 0;
          break;
        case 'WEEKLY': {
          const week = Math.floor((n - weekdayIndex(d)) / 7);
          match = (week - startWeek) % r.interval === 0 && byDay.includes(weekdayIndex(d));
          break;
        }
        case 'MONTHLY': {
          const months = (d.year - start.year) * 12 + d.month - start.month;
          match = d.day === start.day && months % r.interval === 0;
          break;
        }
        case 'YEARLY':
          match =
            d.month === start.month && d.day === start.day && (d.year - start.year) % r.interval === 0;
          break;
      }
    }
    if (match) out.push(d);
  }
  return out;
}
