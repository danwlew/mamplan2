import { describe, expect, it } from 'vitest';
import { emptyDraft, parseAttendees, resolve, validate, type EventDraft } from './event';
import { buildIcs, escapeText, fold, icsFileName } from './ics';
import { googleCalendarUrl, outlookUrl, readSharedEvent, shareUrl } from './links';
import { defaultRecurrence, occurrences, toRRule } from './recurrence';
import { offsetMinutes, wallTimeToInstant } from './time';

const draft = (patch: Partial<EventDraft> = {}): EventDraft => ({
  ...emptyDraft('Europe/Warsaw'),
  title: 'Spotkanie',
  date: '2027-03-10',
  time: '10:00',
  ...patch,
});

describe('time zones', () => {
  it('computes offsets across DST', () => {
    expect(offsetMinutes('Europe/Warsaw', new Date('2027-01-15T12:00:00Z'))).toBe(60);
    expect(offsetMinutes('Europe/Warsaw', new Date('2027-07-15T12:00:00Z'))).toBe(120);
    expect(offsetMinutes('Asia/Kolkata', new Date('2027-07-15T12:00:00Z'))).toBe(330);
    expect(offsetMinutes('America/New_York', new Date('2027-01-15T12:00:00Z'))).toBe(-300);
  });

  it('converts wall time in a zone to an instant', () => {
    const w = { year: 2027, month: 7, day: 1, hour: 9, minute: 30 };
    expect(wallTimeToInstant(w, 'Europe/Warsaw').toISOString()).toBe('2027-07-01T07:30:00.000Z');
    expect(wallTimeToInstant(w, 'Asia/Tokyo').toISOString()).toBe('2027-07-01T00:30:00.000Z');
  });
});

describe('resolve', () => {
  it('uses duration and the chosen zone', () => {
    const r = resolve(draft({ timeZone: 'America/New_York', duration: 90 }));
    expect(r && !r.allDay && r.start.toISOString()).toBe('2027-03-10T15:00:00.000Z');
    expect(r && !r.allDay && r.end.toISOString()).toBe('2027-03-10T16:30:00.000Z');
  });

  it('treats an end time before the start as the next day', () => {
    const r = resolve(draft({ time: '22:00', endMode: 'end', endTime: '01:00' }));
    expect(r && !r.allDay && r.durationMinutes).toBe(180);
  });

  it('handles multi-day all-day events with an exclusive end', () => {
    const r = resolve(draft({ allDay: true, endDate: '2027-03-12' }));
    expect(r?.allDay && r.days).toBe(3);
    expect(r?.allDay && r.endDateExclusive).toEqual({ year: 2027, month: 3, day: 13 });
  });
});

describe('validate', () => {
  it('reports missing fields and bad emails', () => {
    const v = validate(draft({ title: ' ', time: '', attendees: 'ok@x.pl, nope' }));
    expect(v.errors.title).toBe('titleRequired');
    expect(v.errors.time).toBe('timeRequired');
    expect(v.invalidEmails).toEqual(['nope']);
  });

  it('warns (not errors) about the past and work hours', () => {
    const v = validate(draft({ time: '07:00' }), {
      now: new Date('2028-01-01'),
      workHours: { start: '09:00', end: '17:00' },
    });
    expect(Object.keys(v.errors)).toHaveLength(0);
    expect(v.warnings).toEqual(['inPast', 'outsideWorkHours']);
  });
});

describe('attendees', () => {
  it('parses names in several formats and dedupes', () => {
    const { valid } = parseAttendees('Jan Kowalski <jan@x.pl>; anna@x.pl\nOla ola@x.pl, JAN@x.pl');
    expect(valid).toEqual([
      { name: 'Jan Kowalski', email: 'jan@x.pl' },
      { name: '', email: 'anna@x.pl' },
      { name: 'Ola', email: 'ola@x.pl' },
    ]);
  });
});

describe('recurrence', () => {
  it('maps presets', () => {
    const ctx = { allDay: false, timeZone: 'Europe/Warsaw' };
    expect(toRRule({ ...defaultRecurrence, preset: 'workdays' }, ctx)).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    expect(toRRule({ ...defaultRecurrence, preset: 'none' }, ctx)).toBeNull();
  });

  it('builds custom rules with UNTIL in UTC', () => {
    const rule = toRRule(
      { ...defaultRecurrence, preset: 'custom', freq: 'WEEKLY', interval: 2, byDay: ['WE', 'MO'], end: 'until', until: '2027-06-30' },
      { allDay: false, timeZone: 'Europe/Warsaw' }
    );
    expect(rule).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270630T215900Z');
  });

  it('expands occurrences', () => {
    const days = occurrences('2027-03-10', { ...defaultRecurrence, preset: 'custom', freq: 'WEEKLY', interval: 2, byDay: ['MO', 'WE'] }, 4);
    expect(days?.map((d) => d.day)).toEqual([10, 22, 24, 5]);
    const monthly = occurrences('2027-01-31', { ...defaultRecurrence, preset: 'monthly' }, 3);
    expect(monthly?.map((d) => `${d.month}/${d.day}`)).toEqual(['1/31', '3/31', '5/31']);
  });
});

describe('ics', () => {
  it('escapes and folds per RFC 5545', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const folded = fold('DESCRIPTION:' + 'ż'.repeat(60));
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('builds an event with a time zone, alarm and attendees', () => {
    const d = draft({
      recurrence: { ...defaultRecurrence, preset: 'weekly' },
      attendees: 'Jan <jan@x.pl>',
      location: 'https://meet.example.com/abc',
    });
    const ics = buildIcs(d, resolve(d)!, { uid: 'u1', now: new Date('2027-01-01T00:00:00Z') });
    expect(ics).toContain('DTSTART;TZID=Europe/Warsaw:20270310T100000');
    expect(ics).toContain('DTEND;TZID=Europe/Warsaw:20270310T110000');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZOFFSETTO:+0200');
    expect(ics).toContain('RRULE:FREQ=WEEKLY');
    expect(ics).toContain('ATTENDEE;CN="Jan";ROLE=REQ-PARTICIPANT');
    expect(ics).toContain('TRIGGER:-PT15M');
    expect(ics).toContain('URL:https://meet.example.com/abc');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('uses DATE values for all-day events', () => {
    const d = draft({ allDay: true });
    const ics = buildIcs(d, resolve(d)!, { uid: 'u2' });
    expect(ics).toContain('DTSTART;VALUE=DATE:20270310');
    expect(ics).toContain('DTEND;VALUE=DATE:20270311');
    expect(ics).not.toContain('VTIMEZONE');
  });

  it('makes readable file names', () => {
    expect(icsFileName(draft({ title: 'Żółta łódź: próba!' }))).toBe('zolta-lodz-proba-20270310-1000.ics');
  });
});

describe('links', () => {
  it('builds Google and Outlook links', () => {
    const d = draft({ attendees: 'a@x.pl, b@x.pl' });
    const g = new URL(googleCalendarUrl(d, resolve(d)!));
    expect(g.searchParams.get('dates')).toBe('20270310T100000/20270310T110000');
    expect(g.searchParams.get('ctz')).toBe('Europe/Warsaw');
    expect(g.searchParams.get('add')).toBe('a@x.pl,b@x.pl');
    const o = new URL(outlookUrl(d, resolve(d)!, 'office'));
    expect(o.searchParams.get('startdt')).toBe('2027-03-10T09:00:00.000Z');
  });

  it('round-trips share links with Unicode', () => {
    const d = draft({ title: 'Urodziny Zosi 🎉', description: 'Zabierz prezent' });
    const url = shareUrl(d, 'https://mamplan.ovh');
    const back = readSharedEvent(new URL(url).hash);
    expect(back?.title).toBe('Urodziny Zosi 🎉');
    expect(back?.description).toBe('Zabierz prezent');
    expect(readSharedEvent('#e=!!!')).toBeNull();
  });
});
