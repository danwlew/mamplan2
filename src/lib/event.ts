import { defaultRecurrence, type Recurrence } from './recurrence';
import { addDays, parseDate, parseTime, wallTimeToInstant, type WallTime } from './time';

export interface EventDraft {
  title: string;
  location: string;
  description: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  allDay: boolean;
  endMode: 'duration' | 'end';
  duration: number; // minutes
  endDate: string; // YYYY-MM-DD (end mode, or last day of an all-day event)
  endTime: string; // HH:MM
  timeZone: string;
  recurrence: Recurrence;
  reminder: number | null; // minutes before, null = none
  attendees: string;
  privacy: 'public' | 'private';
  attachments: string[];
}

export function emptyDraft(timeZone: string): EventDraft {
  return {
    title: '',
    location: '',
    description: '',
    date: '',
    time: '',
    allDay: false,
    endMode: 'duration',
    duration: 60,
    endDate: '',
    endTime: '',
    timeZone,
    recurrence: { ...defaultRecurrence },
    reminder: 15,
    attendees: '',
    privacy: 'public',
    attachments: [],
  };
}

export type Resolved =
  | {
      allDay: false;
      start: Date;
      end: Date;
      startWall: WallTime;
      endWall: WallTime;
      durationMinutes: number;
    }
  | {
      allDay: true;
      startDate: { year: number; month: number; day: number };
      /** Exclusive end date, as calendars expect. */
      endDateExclusive: { year: number; month: number; day: number };
      days: number;
    };

/** Turns the draft into concrete instants, or null if date/time are incomplete. */
export function resolve(d: EventDraft): Resolved | null {
  const date = parseDate(d.date);
  if (!date) return null;

  if (d.allDay) {
    const last = parseDate(d.endDate) ?? date;
    const days = Math.max(
      1,
      Math.round(
        (Date.UTC(last.year, last.month - 1, last.day) - Date.UTC(date.year, date.month - 1, date.day)) /
          86400000
      ) + 1
    );
    return {
      allDay: true,
      startDate: date,
      endDateExclusive: addDays(date.year, date.month, date.day, days),
      days,
    };
  }

  const time = parseTime(d.time);
  if (!time) return null;
  const startWall: WallTime = { ...date, ...time };
  const start = wallTimeToInstant(startWall, d.timeZone);

  let endWall: WallTime;
  if (d.endMode === 'end' && parseTime(d.endTime)) {
    const et = parseTime(d.endTime)!;
    const ed = parseDate(d.endDate) ?? date;
    endWall = { ...ed, ...et };
    // An end time earlier than the start on the same day means "the next day" (e.g. 22:00–01:00).
    if (!parseDate(d.endDate) && et.hour * 60 + et.minute <= time.hour * 60 + time.minute) {
      endWall = { ...addDays(date.year, date.month, date.day, 1), ...et };
    }
  } else {
    const total = startWall.hour * 60 + startWall.minute + Math.max(1, d.duration || 60);
    const nd = addDays(date.year, date.month, date.day, Math.floor(total / 1440));
    endWall = { ...nd, hour: Math.floor((total % 1440) / 60), minute: total % 60 };
  }
  const end = wallTimeToInstant(endWall, d.timeZone);
  return {
    allDay: false,
    start,
    end,
    startWall,
    endWall,
    durationMinutes: Math.round((end.getTime() - start.getTime()) / 60000),
  };
}

export interface Attendee {
  name: string;
  email: string;
}

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/;

export function isEmail(s: string): boolean {
  return EMAIL.test(s.trim());
}

/** Parses "Jan Kowalski <jan@x.pl>, anna@x.pl; Ola ola@x.pl" (comma, semicolon or newline separated). */
export function parseAttendees(text: string): { valid: Attendee[]; invalid: string[] } {
  const valid: Attendee[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/[,;\n]+/)) {
    const entry = raw.trim();
    if (!entry) continue;
    const angle = /^(.*)<([^>]+)>$/.exec(entry);
    let name: string;
    let email: string;
    if (angle) {
      name = angle[1].trim().replace(/^"|"$/g, '');
      email = angle[2].trim();
    } else {
      const parts = entry.split(/\s+/);
      email = parts.pop()!;
      name = parts.join(' ');
    }
    if (!isEmail(email)) {
      invalid.push(entry);
      continue;
    }
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({ name, email });
  }
  return { valid, invalid };
}

/** Extracts every e-mail address found in a CSV / text file. */
export function emailsFromText(text: string): string[] {
  const found = text.match(/[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']{2,}/g) ?? [];
  return [...new Set(found.map((e) => e.trim()))];
}

export type FieldError = 'titleRequired' | 'dateRequired' | 'timeRequired' | 'endBeforeStart' | 'invalidEmails';
export type Warning = 'inPast' | 'outsideWorkHours' | 'longEvent';

export interface Validation {
  errors: Partial<Record<'title' | 'date' | 'time' | 'end' | 'attendees', FieldError>>;
  warnings: Warning[];
  invalidEmails: string[];
}

export function validate(
  d: EventDraft,
  opts: { now?: Date; workHours?: { start: string; end: string } | null } = {}
): Validation {
  const v: Validation = { errors: {}, warnings: [], invalidEmails: [] };
  if (!d.title.trim()) v.errors.title = 'titleRequired';
  if (!parseDate(d.date)) v.errors.date = 'dateRequired';
  if (!d.allDay && !parseTime(d.time)) v.errors.time = 'timeRequired';

  const r = resolve(d);
  if (r && !r.allDay) {
    if (r.end <= r.start) v.errors.end = 'endBeforeStart';
    if (r.start < (opts.now ?? new Date())) v.warnings.push('inPast');
    if (r.durationMinutes > 24 * 60) v.warnings.push('longEvent');
    const wh = opts.workHours;
    if (wh) {
      const s = parseTime(wh.start);
      const e = parseTime(wh.end);
      if (s && e) {
        const m = r.startWall.hour * 60 + r.startWall.minute;
        if (m < s.hour * 60 + s.minute || m >= e.hour * 60 + e.minute) v.warnings.push('outsideWorkHours');
      }
    }
  } else if (r && r.allDay) {
    const today = opts.now ?? new Date();
    const end = Date.UTC(r.endDateExclusive.year, r.endDateExclusive.month - 1, r.endDateExclusive.day);
    if (end <= Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) v.warnings.push('inPast');
  }

  const { invalid } = parseAttendees(d.attendees);
  if (invalid.length) {
    v.errors.attendees = 'invalidEmails';
    v.invalidEmails = invalid;
  }
  return v;
}

export function isValid(v: Validation): boolean {
  return Object.keys(v.errors).length === 0;
}
