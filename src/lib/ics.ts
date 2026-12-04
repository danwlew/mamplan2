import { parseAttendees, type EventDraft, type Resolved } from './event';
import { toRRule } from './recurrence';
import { icsDate, icsUtc, icsWallTime, offsetMinutes } from './time';

/** RFC 5545 TEXT escaping. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets without splitting UTF-8 characters. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

function fmtOffset(min: number): string {
  const sign = min < 0 ? '-' : '+';
  const a = Math.abs(min);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}${String(a % 60).padStart(2, '0')}`;
}

function utcWall(ms: number): string {
  const d = new Date(ms);
  return icsWallTime({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  });
}

/** Offset changes of a zone between two instants, found by scanning and bisecting. */
export function transitions(tz: string, fromMs: number, toMs: number) {
  const day = 86400000;
  const out: { at: number; from: number; to: number }[] = [];
  let t = fromMs;
  let off = offsetMinutes(tz, new Date(t));
  while (t < toMs) {
    const next = Math.min(t + day, toMs);
    const nOff = offsetMinutes(tz, new Date(next));
    if (nOff !== off) {
      let lo = t;
      let hi = next;
      while (hi - lo > 60000) {
        const mid = Math.floor((lo + hi) / 2 / 60000) * 60000;
        if (offsetMinutes(tz, new Date(mid)) === off) lo = mid;
        else hi = mid;
      }
      out.push({ at: hi, from: off, to: nOff });
      off = nOff;
    }
    t = next;
  }
  return out;
}

/** VTIMEZONE with explicit observances covering the given range. */
export function vtimezone(tz: string, fromMs: number, toMs: number): string[] {
  const initial = offsetMinutes(tz, new Date(fromMs));
  const trans = transitions(tz, fromMs, toMs);
  const std = Math.min(initial, ...trans.map((t) => t.to));
  const lines = ['BEGIN:VTIMEZONE', `TZID:${tz}`];
  const obs = (kind: string, startMs: number, from: number, to: number) => {
    lines.push(
      `BEGIN:${kind}`,
      `DTSTART:${utcWall(startMs + from * 60000)}`,
      `TZOFFSETFROM:${fmtOffset(from)}`,
      `TZOFFSETTO:${fmtOffset(to)}`,
      `END:${kind}`
    );
  };
  obs(initial > std ? 'DAYLIGHT' : 'STANDARD', fromMs, initial, initial);
  for (const t of trans) obs(t.to > std ? 'DAYLIGHT' : 'STANDARD', t.at, t.from, t.to);
  lines.push('END:VTIMEZONE');
  return lines;
}

export interface IcsOptions {
  uid: string;
  now?: Date;
  reminderText?: string;
}

export function buildIcs(d: EventDraft, r: Resolved, opts: IcsOptions): string {
  const now = opts.now ?? new Date();
  const rrule = toRRule(d.recurrence, { allDay: r.allDay, timeZone: d.timeZone });

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//mamplan.ovh//Mam plan 2//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const useTzid = !r.allDay && d.timeZone !== 'UTC' && d.timeZone !== 'Etc/UTC';
  if (!r.allDay && useTzid) {
    const from = Date.UTC(r.startWall.year, 0, 1) - 86400000;
    const years = rrule ? 10 : 1;
    const to = Math.max(Date.UTC(r.startWall.year + years, 0, 1), r.end.getTime() + 86400000);
    lines.push(...vtimezone(d.timeZone, from, to));
  }

  lines.push('BEGIN:VEVENT', `UID:${opts.uid}`, `DTSTAMP:${icsUtc(now)}`);

  if (r.allDay) {
    const s = r.startDate;
    const e = r.endDateExclusive;
    lines.push(`DTSTART;VALUE=DATE:${icsDate(s.year, s.month, s.day)}`);
    lines.push(`DTEND;VALUE=DATE:${icsDate(e.year, e.month, e.day)}`);
    lines.push('TRANSP:TRANSPARENT');
  } else if (useTzid) {
    lines.push(`DTSTART;TZID=${d.timeZone}:${icsWallTime(r.startWall)}`);
    lines.push(`DTEND;TZID=${d.timeZone}:${icsWallTime(r.endWall)}`);
  } else {
    lines.push(`DTSTART:${icsUtc(r.start)}`, `DTEND:${icsUtc(r.end)}`);
  }

  if (rrule) lines.push(`RRULE:${rrule}`);
  lines.push(`SUMMARY:${escapeText(d.title.trim())}`);
  const loc = d.location.trim();
  if (loc) lines.push(`LOCATION:${escapeText(loc)}`);
  if (/^https?:\/\/\S+$/i.test(loc)) lines.push(`URL:${loc}`);
  if (d.description.trim()) lines.push(`DESCRIPTION:${escapeText(d.description.trim())}`);
  lines.push(`CLASS:${d.privacy === 'private' ? 'PRIVATE' : 'PUBLIC'}`, 'STATUS:CONFIRMED', 'SEQUENCE:0');

  for (const a of parseAttendees(d.attendees).valid) {
    const cn = a.name ? `;CN="${a.name.replace(/"/g, '')}"` : '';
    lines.push(`ATTENDEE${cn};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a.email}`);
  }
  for (const url of d.attachments) lines.push(`ATTACH:${url}`);

  if (d.reminder !== null && d.reminder >= 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(opts.reminderText ?? d.title.trim())}`,
      `TRIGGER:-PT${Math.round(d.reminder)}M`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function icsFileName(d: EventDraft): string {
  const slug = d.title
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 50);
  const date = d.date.replace(/-/g, '');
  const time = d.allDay ? '' : '-' + d.time.replace(':', '');
  return `${slug || 'wydarzenie'}-${date}${time}.ics`;
}
