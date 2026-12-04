import { parseAttendees, type EventDraft, type Resolved } from './event';
import { toRRule } from './recurrence';
import { icsDate, icsWallTime, isoDate } from './time';

export function googleCalendarUrl(d: EventDraft, r: Resolved): string {
  const u = new URL('https://calendar.google.com/calendar/render');
  u.searchParams.set('action', 'TEMPLATE');
  u.searchParams.set('text', d.title.trim());
  if (r.allDay) {
    const s = r.startDate;
    const e = r.endDateExclusive;
    u.searchParams.set('dates', `${icsDate(s.year, s.month, s.day)}/${icsDate(e.year, e.month, e.day)}`);
  } else {
    u.searchParams.set('dates', `${icsWallTime(r.startWall)}/${icsWallTime(r.endWall)}`);
    u.searchParams.set('ctz', d.timeZone);
  }
  if (d.description.trim()) u.searchParams.set('details', d.description.trim());
  if (d.location.trim()) u.searchParams.set('location', d.location.trim());
  const rrule = toRRule(d.recurrence, { allDay: r.allDay, timeZone: d.timeZone });
  if (rrule) u.searchParams.set('recur', `RRULE:${rrule}`);
  const emails = parseAttendees(d.attendees).valid.map((a) => a.email);
  if (emails.length) u.searchParams.set('add', emails.join(','));
  return u.toString();
}

/** Outlook.com (personal) or Microsoft 365 (work/school) compose deeplink. The deeplink cannot carry recurrence. */
export function outlookUrl(d: EventDraft, r: Resolved, kind: 'live' | 'office'): string {
  const host = kind === 'live' ? 'https://outlook.live.com' : 'https://outlook.office.com';
  const u = new URL(`${host}/calendar/0/action/compose`);
  u.searchParams.set('rru', 'addevent');
  u.searchParams.set('subject', d.title.trim());
  if (r.allDay) {
    const s = r.startDate;
    const e = r.endDateExclusive;
    u.searchParams.set('startdt', isoDate(s.year, s.month, s.day));
    u.searchParams.set('enddt', isoDate(e.year, e.month, e.day));
    u.searchParams.set('allday', 'true');
  } else {
    u.searchParams.set('startdt', r.start.toISOString());
    u.searchParams.set('enddt', r.end.toISOString());
  }
  if (d.description.trim()) u.searchParams.set('body', d.description.trim());
  if (d.location.trim()) u.searchParams.set('location', d.location.trim());
  const emails = parseAttendees(d.attendees).valid.map((a) => a.email);
  if (emails.length) u.searchParams.set('to', emails.join(','));
  return u.toString();
}

// --- Share links: the whole event lives in the URL fragment, which browsers never send to a server. ---

type Shared = Partial<EventDraft> & { v: 1 };

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function shareUrl(d: EventDraft, origin: string): string {
  const payload: Record<string, unknown> = { v: 1, ...d };
  for (const k of Object.keys(payload)) {
    const val = payload[k];
    if (val === '' || (Array.isArray(val) && val.length === 0)) delete payload[k];
  }
  if (d.recurrence.preset === 'none' && !d.recurrence.raw.trim()) delete payload.recurrence;
  return `${origin}/#e=${toBase64Url(JSON.stringify(payload))}`;
}

export function readSharedEvent(hash: string): Partial<EventDraft> | null {
  const m = /[#&]e=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  try {
    const data = JSON.parse(fromBase64Url(m[1])) as Shared;
    if (!data || data.v !== 1) return null;
    const rest: Partial<EventDraft> & { v?: 1 } = { ...data };
    delete rest.v;
    return rest;
  } catch {
    return null;
  }
}

export function newUid(): string {
  return `${crypto.randomUUID()}@mamplan.ovh`;
}
