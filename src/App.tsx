import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  Globe2,
  Link2,
  Mail,
  MapPin,
  Monitor,
  Moon,
  Paperclip,
  Repeat,
  RotateCcw,
  Settings,
  Share2,
  Sun,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DRAFT_KEY } from './bootstrap';
import MiniCalendar from './components/MiniCalendar';
import RecurrenceEditor from './components/RecurrenceEditor';
import SettingsDialog from './components/SettingsDialog';
import { useAccent, usePersistentState, useTheme, type ThemePref } from './hooks';
import { detectLanguage, LANGUAGES, locales, makeT, type Language, type TKey } from './i18n';
import { emailsFromText, emptyDraft, isValid, parseAttendees, resolve, validate, type EventDraft, type Resolved } from './lib/event';
import { buildIcs, icsFileName } from './lib/ics';
import { googleCalendarUrl, newUid, outlookUrl, shareUrl } from './lib/links';
import { isRecurring, occurrences } from './lib/recurrence';
import { addDays, allTimeZones, formatOffset, isoDate, localTimeZone, offsetMinutes } from './lib/time';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const REMINDERS: (number | null)[] = [null, 0, 5, 10, 15, 30, 60, 120, 1440];

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}

export default function App({ openedShared }: { openedShared: boolean }) {
  const [language, setLanguage] = usePersistentState<Language>('mamplan.lang', detectLanguage);
  const [theme, setTheme] = useTheme();
  const [accent, setAccent] = useAccent();
  const [weekStart, setWeekStart] = usePersistentState<0 | 1>('mamplan.weekStart', 1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = usePersistentState<EventDraft>(DRAFT_KEY, () => emptyDraft(localTimeZone()));
  const [workHours, setWorkHours] = usePersistentState('mamplan.workHours', { enabled: false, start: '09:00', end: '17:00' });
  const [sharedBanner, setSharedBanner] = useState(openedShared);
  const [showErrors, setShowErrors] = useState(false);
  const [attachmentInput, setAttachmentInput] = useState('');
  const [attachmentError, setAttachmentError] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const toastSeq = useRef(0);
  const uid = useId();

  const t = useMemo(() => makeT(language), [language]);
  const locale = locales[language];

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const validation = validate(draft, { workHours: workHours.enabled ? workHours : null });
  const resolved = resolve(draft);
  const err = (field: keyof typeof validation.errors) =>
    showErrors && validation.errors[field] ? t(validation.errors[field]!, { list: validation.invalidEmails.join(', ') }) : null;

  const zones = useMemo(() => {
    const now = new Date();
    return allTimeZones().map((z) => ({ value: z, label: `${z.replace(/_/g, ' ')} (${formatOffset(offsetMinutes(z, now))})` }));
  }, []);

  const occ = useMemo(() => occurrences(draft.date, draft.recurrence, 6), [draft.date, draft.recurrence]);
  const marked = useMemo(
    () => new Set((occ ?? []).map((d) => isoDate(d.year, d.month, d.day))),
    [occ]
  );

  const weekdayLabels = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2024, 0, 1 + i)))); // 2024-01-01 is a Monday
  }, [locale]);

  function toast(text: string, tone: Toast['tone'] = 'ok') {
    const id = ++toastSeq.current;
    setToasts((ts) => [...ts, { id, text, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 3500);
  }

  /** Returns the resolved event, or shows errors and focuses the first bad field. */
  function guard(): Resolved | null {
    if (isValid(validation) && resolved) return resolved;
    setShowErrors(true);
    toast(t('fixErrors'), 'error');
    const order = ['title', 'date', 'time', 'end', 'attendees'] as const;
    const first = order.find((f) => validation.errors[f]);
    if (first) document.getElementById(`f-${first}`)?.focus();
    return null;
  }

  // --- Actions ---------------------------------------------------------------

  function icsFor(r: Resolved) {
    return buildIcs(draft, r, { uid: newUid(), reminderText: draft.title.trim() });
  }

  function downloadIcs() {
    const r = guard();
    if (!r) return;
    const name = icsFileName(draft);
    const blob = new Blob([icsFor(r)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast(t('downloaded', { file: name }));
  }

  function open(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function copyLink() {
    if (!guard()) return;
    await navigator.clipboard.writeText(shareUrl(draft, location.origin));
    toast(t('linkCopied'));
  }

  function whenText(r: Resolved): string {
    if (r.allDay) {
      const f = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
      const s = new Date(Date.UTC(r.startDate.year, r.startDate.month - 1, r.startDate.day));
      if (r.days === 1) return f.format(s);
      const last = addDays(r.endDateExclusive.year, r.endDateExclusive.month, r.endDateExclusive.day, -1);
      return f.formatRange(s, new Date(Date.UTC(last.year, last.month - 1, last.day)));
    }
    const f = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone: draft.timeZone });
    return `${f.formatRange(r.start, r.end)} (${draft.timeZone.replace(/_/g, ' ')})`;
  }

  function emailInvite() {
    const r = guard();
    if (!r) return;
    const emails = parseAttendees(draft.attendees).valid.map((a) => a.email);
    const body = [
      t('mailIntro'),
      '',
      draft.title.trim(),
      `${t('mailWhen')}: ${whenText(r)}`,
      draft.location.trim() ? `${t('mailWhere')}: ${draft.location.trim()}` : '',
      draft.description.trim() ? `\n${draft.description.trim()}` : '',
      '',
      `${t('mailAdd')}:`,
      shareUrl(draft, location.origin),
    ]
      .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
      .join('\n');
    window.location.assign(`mailto:${emails.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent(draft.title.trim())}&body=${encodeURIComponent(body)}`);
  }

  async function systemShare() {
    const r = guard();
    if (!r) return;
    const url = shareUrl(draft, location.origin);
    const file = new File([icsFor(r)], icsFileName(draft), { type: 'text/calendar' });
    const base = { title: draft.title.trim(), text: `${draft.title.trim()} â€“ ${whenText(r)}` };
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ ...base, files: [file] });
      else await navigator.share({ ...base, url });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') await copyLink();
    }
  }

  function importCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then((text) => {
      const found = emailsFromText(text);
      const existing = new Set(parseAttendees(draft.attendees).valid.map((a) => a.email.toLowerCase()));
      const fresh = found.filter((x) => !existing.has(x.toLowerCase()));
      set('attendees', [draft.attendees.trim(), ...fresh].filter(Boolean).join(', '));
      toast(t('imported', { n: fresh.length }));
    });
  }

  function addAttachment() {
    const v = attachmentInput.trim();
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) {
      setAttachmentError(true);
      return;
    }
    set('attachments', [...draft.attachments, v]);
    setAttachmentInput('');
    setAttachmentError(false);
  }

  function reset() {
    if (!confirm(t('resetConfirm'))) return;
    setDraft(emptyDraft(localTimeZone()));
    setShowErrors(false);
  }

  // --- Quick date picks --------------------------------------------------------

  const today = new Date();
  const todayIso = isoDate(today.getFullYear(), today.getMonth() + 1, today.getDate());
  const plus = (n: number) => {
    const d = addDays(today.getFullYear(), today.getMonth() + 1, today.getDate(), n);
    return isoDate(d.year, d.month, d.day);
  };
  const nextMonday = plus(((8 - today.getDay()) % 7) || 7);
  const quickDates: [TKey, string][] = [
    ['today', todayIso],
    ['tomorrow', plus(1)],
    ['nextMonday', nextMonday],
  ];

  const localTz = localTimeZone();
  const showLocalTime =
    resolved && !resolved.allDay && offsetMinutes(draft.timeZone, resolved.start) !== offsetMinutes(localTz, resolved.start);
  const crossesMidnight =
    resolved && !resolved.allDay && draft.endMode === 'end' && resolved.endWall.day !== resolved.startWall.day;
  const attendeeCount = parseAttendees(draft.attendees).valid.length;
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  const recurring = isRecurring(draft.recurrence);

  const themeIcon: Record<ThemePref, ReactNode> = {
    system: <Monitor className="size-4" />,
    light: <Sun className="size-4" />,
    dark: <Moon className="size-4" />,
  };
  const nextTheme: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };
  const themeLabel: Record<ThemePref, TKey> = { system: 'themeSystem', light: 'themeLight', dark: 'themeDark' };

  return (
    <div className="min-h-dvh bg-[radial-gradient(60rem_30rem_at_20%_-10%,color-mix(in_oklab,var(--accent-500)_22%,transparent),transparent),radial-gradient(40rem_24rem_at_100%_0%,color-mix(in_oklab,var(--accent-300)_14%,transparent),transparent)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-6 sm:px-6">
        <a href="/" className="flex items-center gap-2.5" aria-label={t('appName')}>
          <span className="grid size-9 place-items-center rounded-xl bg-accent-600 text-white shadow-sm">
            <CalendarCheck className="size-5" />
          </span>
          <span className="text-xl font-bold tracking-tight">{t('appName')}</span>
        </a>
        <div className="flex items-center gap-1.5">
          <div className="hidden rounded-xl border border-slate-300 p-0.5 sm:inline-flex dark:border-white/15" role="group" aria-label={t('language')}>
            {LANGUAGES.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={language === l}
                onClick={() => setLanguage(l)}
                className="rounded-[10px] px-2.5 py-1 text-xs font-semibold uppercase text-slate-600 aria-pressed:bg-accent-600 aria-pressed:text-white dark:text-slate-300 dark:aria-pressed:bg-accent-500"
              >
                {l}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setTheme(nextTheme[theme])}
            title={`${t('theme')}: ${t(themeLabel[theme])}`}
            aria-label={`${t('theme')}: ${t(themeLabel[theme])}`}
          >
            {themeIcon[theme]}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSettingsOpen(true)}
            title={t('settings')}
            aria-label={t('settings')}
            aria-haspopup="dialog"
          >
            <Settings className="size-4" />
          </button>
        </div>
      </header>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        t={t}
        language={language}
        setLanguage={setLanguage}
        theme={theme}
        setTheme={setTheme}
        accent={accent}
        setAccent={setAccent}
        weekStart={weekStart}
        setWeekStart={setWeekStart}
      />

      <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('tagline')}</h1>
        </div>

        {sharedBanner && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-accent-200 bg-accent-50 p-4 text-sm text-accent-900 dark:border-accent-400/30 dark:bg-accent-500/10 dark:text-accent-100">
            <Link2 className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1">{t('sharedBanner')}</p>
            <button type="button" className="btn btn-ghost -m-1.5" onClick={() => setSharedBanner(false)} aria-label={t('dismiss')}>
              <X className="size-4" />
            </button>
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); downloadIcs(); }} noValidate>
            {/* WHAT */}
            <section className="card" aria-labelledby="s-what">
              <h2 id="s-what" className="section-title">{t('sectionWhat')}</h2>
              <div className="space-y-4">
                <div>
                  <label className="label" htmlFor="f-title">{t('title')}</label>
                  <input
                    id="f-title"
                    className="input text-base"
                    value={draft.title}
                    placeholder={t('titlePh')}
                    maxLength={200}
                    autoComplete="off"
                    aria-invalid={!!err('title')}
                    aria-describedby={err('title') ? 'e-title' : undefined}
                    onChange={(e) => set('title', e.target.value)}
                  />
                  {err('title') && <p id="e-title" className="error">{err('title')}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="f-location">{t('location')}</label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                    <input
                      id="f-location"
                      className="input pl-9"
                      value={draft.location}
                      placeholder={t('locationPh')}
                      onChange={(e) => set('location', e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="f-description">{t('description')}</label>
                  <textarea
                    id="f-description"
                    className="input field-sizing-content min-h-24"
                    value={draft.description}
                    placeholder={t('descriptionPh')}
                    onChange={(e) => set('description', e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* WHEN */}
            <section className="card @container" aria-labelledby="s-when">
              <h2 id="s-when" className="section-title">{t('sectionWhen')}</h2>
              <div className="grid gap-6 @xl:grid-cols-[minmax(0,1fr)_250px]">
                <div className="space-y-4">
                  <div>
                    <label className="label" htmlFor="f-date">{t('date')}</label>
                    <input
                      id="f-date"
                      type="date"
                      className="input"
                      value={draft.date}
                      aria-invalid={!!err('date')}
                      onChange={(e) => set('date', e.target.value)}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('quickPicks')}>
                      {quickDates.map(([k, v]) => (
                        <button key={k} type="button" className="chip" aria-pressed={draft.date === v} onClick={() => set('date', v)}>
                          {t(k)}
                        </button>
                      ))}
                    </div>
                    {err('date') && <p className="error">{err('date')}</p>}
                  </div>

                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="size-4 accent-accent-600" checked={draft.allDay} onChange={(e) => set('allDay', e.target.checked)} />
                    {t('allDay')}
                  </label>

                  {draft.allDay ? (
                    <div>
                      <label className="label" htmlFor="f-lastday">{t('lastDay')}</label>
                      <input
                        id="f-lastday"
                        type="date"
                        className="input"
                        min={draft.date || undefined}
                        value={draft.endDate}
                        onChange={(e) => set('endDate', e.target.value)}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="label" htmlFor="f-time">{t('startTime')}</label>
                          <div className="relative">
                            <Clock className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                            <input
                              id="f-time"
                              type="time"
                              className="input pl-9"
                              value={draft.time}
                              aria-invalid={!!err('time')}
                              onChange={(e) => set('time', e.target.value)}
                            />
                          </div>
                          {err('time') && <p className="error">{err('time')}</p>}
                        </div>
                        <div>
                          <span className="label">{draft.endMode === 'end' ? t('endTime') : t('duration')}</span>
                          {draft.endMode === 'end' ? (
                            <input
                              id="f-end"
                              type="time"
                              className="input"
                              aria-label={t('endTime')}
                              value={draft.endTime}
                              aria-invalid={!!err('end')}
                              onChange={(e) => set('endTime', e.target.value)}
                            />
                          ) : (
                            <select
                              id="f-end"
                              className="input"
                              aria-label={t('duration')}
                              value={draft.duration}
                              onChange={(e) => set('duration', Number(e.target.value))}
                            >
                              {DURATIONS.map((m) => (
                                <option key={m} value={m}>
                                  {m < 60 ? `${m} min` : `${m / 60} h`}
                                </option>
                              ))}
                            </select>
                          )}
                          {err('end') && <p className="error">{err('end')}</p>}
                          {crossesMidnight && <p className="hint">{t('nextDayHint')}</p>}
                          <button
                            type="button"
                            className="mt-1.5 text-xs font-medium text-accent-600 hover:underline dark:text-accent-300"
                            onClick={() => set('endMode', draft.endMode === 'end' ? 'duration' : 'end')}
                          >
                            {draft.endMode === 'end' ? t('byDuration') : t('byEnd')}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="label" htmlFor="f-tz">{t('timeZone')}</label>
                        <div className="relative">
                          <Globe2 className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                          <select id="f-tz" className="input pl-9" value={draft.timeZone} onChange={(e) => set('timeZone', e.target.value)}>
                            {zones.map((z) => (
                              <option key={z.value} value={z.value}>{z.label}</option>
                            ))}
                          </select>
                        </div>
                        {showLocalTime && resolved && !resolved.allDay && (
                          <p className="hint">
                            {t('yourTime', {
                              tz: localTz.replace(/_/g, ' '),
                              time: new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: localTz }).format(resolved.start),
                            })}
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  <RecurrenceEditor
                    t={t}
                    value={draft.recurrence}
                    onChange={(r) => set('recurrence', r)}
                    weekdayLabels={weekdayLabels}
                    showRaw={draft.recurrence.preset === 'custom' || !!draft.recurrence.raw}
                  />
                </div>

                <div className="w-full max-w-sm self-start rounded-xl bg-slate-50 p-3 dark:bg-white/[0.03]">
                  <MiniCalendar language={language} t={t} weekStartsOn={weekStart}value={draft.date} marked={marked} onSelect={(d) => set('date', d)} />
                </div>
              </div>
            </section>

            {/* WHO */}
            <section className="card" aria-labelledby="s-who">
              <h2 id="s-who" className="section-title">{t('sectionWho')}</h2>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300" htmlFor="f-attendees">{t('attendees')}</label>
                <button type="button" className="btn btn-ghost text-xs" onClick={() => fileRef.current?.click()}>
                  <Upload className="size-3.5" /> {t('importCsv')}
                </button>
                <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={importCsv} />
              </div>
              <div className="relative">
                <Users className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                <textarea
                  id="f-attendees"
                  className="input field-sizing-content min-h-12 pl-9"
                  value={draft.attendees}
                  placeholder={t('attendeesPh')}
                  aria-invalid={!!err('attendees')}
                  onChange={(e) => set('attendees', e.target.value)}
                />
              </div>
              {err('attendees') ? (
                <p className="error">{err('attendees')}</p>
              ) : (
                <p className="hint">
                  {t('attendeesHint')} {attendeeCount > 0 && t('attendeeCount', { n: attendeeCount })}
                </p>
              )}
            </section>

            {/* MORE */}
            <details className="card group" aria-labelledby="s-more">
              <summary id="s-more" className="section-title mb-0 cursor-pointer list-none group-open:mb-4">
                <span className="inline-flex items-center gap-2">
                  {t('sectionMore')}
                  <span className="transition group-open:rotate-90">â€º</span>
                </span>
              </summary>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="f-reminder">{t('reminder')}</label>
                  <select
                    id="f-reminder"
                    className="input"
                    value={draft.reminder ?? 'none'}
                    onChange={(e) => set('reminder', e.target.value === 'none' ? null : Number(e.target.value))}
                  >
                    {REMINDERS.map((m) => (
                      <option key={String(m)} value={m ?? 'none'}>
                        {m === null
                          ? t('reminderNone')
                          : m === 0
                            ? t('reminderAt')
                            : m === 1440
                              ? t('dayBefore')
                              : m >= 60
                                ? t('hoursBefore', { n: m / 60 })
                                : t('minutesBefore', { n: m })}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="label">{t('privacy')}</span>
                  <div className="inline-flex rounded-xl border border-slate-300 p-0.5 dark:border-white/15" role="group" aria-label={t('privacy')}>
                    {(['public', 'private'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={draft.privacy === p}
                        onClick={() => set('privacy', p)}
                        className="rounded-[10px] px-3 py-1.5 text-sm font-medium text-slate-600 aria-pressed:bg-accent-600 aria-pressed:text-white dark:text-slate-300 dark:aria-pressed:bg-accent-500"
                      >
                        {t(p)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      className="size-4 accent-accent-600"
                      checked={workHours.enabled}
                      onChange={(e) => setWorkHours({ ...workHours, enabled: e.target.checked })}
                    />
                    {t('workHours')}
                  </label>
                  {workHours.enabled && (
                    <div className="mt-2 flex items-center gap-2 text-sm">
                      {t('from')}
                      <input type="time" className="input w-auto py-1.5" aria-label={t('from')} value={workHours.start} onChange={(e) => setWorkHours({ ...workHours, start: e.target.value })} />
                      {t('to')}
                      <input type="time" className="input w-auto py-1.5" aria-label={t('to')} value={workHours.end} onChange={(e) => setWorkHours({ ...workHours, end: e.target.value })} />
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`${uid}-att`}>{t('attachments')}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Paperclip className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                      <input
                        id={`${uid}-att`}
                        type="url"
                        inputMode="url"
                        className="input pl-9"
                        placeholder={t('attachmentPh')}
                        value={attachmentInput}
                        aria-invalid={attachmentError}
                        onChange={(e) => { setAttachmentInput(e.target.value); setAttachmentError(false); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAttachment(); } }}
                      />
                    </div>
                    <button type="button" className="btn btn-secondary" onClick={addAttachment}>{t('add')}</button>
                  </div>
                  {attachmentError && <p className="error">{t('invalidUrl')}</p>}
                  {draft.attachments.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm">
                      {draft.attachments.map((a, i) => (
                        <li key={a + i} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-white/5">
                          <span className="flex-1 truncate">{a}</span>
                          <button
                            type="button"
                            className="text-slate-400 hover:text-rose-600"
                            aria-label={`${t('remove')}: ${a}`}
                            onClick={() => set('attachments', draft.attachments.filter((_, j) => j !== i))}
                          >
                            <X className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </details>
          </form>

          {/* PREVIEW + ACTIONS */}
          <aside className="space-y-4 lg:sticky lg:top-6">
            <section className="card overflow-hidden p-0 sm:p-0" aria-labelledby="s-preview">
              <div className="bg-gradient-to-br from-accent-600 to-accent-400 px-5 py-4 text-white">
                <h2 id="s-preview" className="text-xs font-semibold tracking-widest uppercase opacity-80">{t('preview')}</h2>
                <p className="mt-1 text-lg font-semibold break-words">{draft.title.trim() || t('untitled')}</p>
              </div>
              <div className="space-y-3 px-5 py-4 text-sm">
                {resolved ? (
                  <>
                    <p className="flex gap-2.5">
                      <CalendarDays className="mt-0.5 size-4 shrink-0 text-accent-500" />
                      <span>{whenText(resolved)}</span>
                    </p>
                    {draft.location.trim() && (
                      <p className="flex gap-2.5">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-accent-500" />
                        <span className="break-all">{draft.location.trim()}</span>
                      </p>
                    )}
                    {recurring && (
                      <div className="flex gap-2.5">
                        <Repeat className="mt-0.5 size-4 shrink-0 text-accent-500" />
                        {occ ? (
                          <div>
                            <p className="font-medium">{t('nextDates')}</p>
                            <ul className="mt-1 text-slate-600 dark:text-slate-400">
                              {occ.map((d) => (
                                <li key={`${d.year}-${d.month}-${d.day}`}>
                                  {new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
                                    new Date(Date.UTC(d.year, d.month - 1, d.day))
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <p>{t('customRuleNoPreview')}</p>
                        )}
                      </div>
                    )}
                    {attendeeCount > 0 && (
                      <p className="flex gap-2.5">
                        <Users className="mt-0.5 size-4 shrink-0 text-accent-500" />
                        <span>{t('attendeeCount', { n: attendeeCount })}</span>
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">{t('fillToPreview')}</p>
                )}
                {validation.warnings.length > 0 && (
                  <ul className="space-y-1 rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" aria-live="polite">
                    {validation.warnings.map((w) => (
                      <li key={w} className="flex gap-2">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {t(w)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="card space-y-4" aria-labelledby="s-add">
              <h2 id="s-add" className="section-title mb-0">{t('addTo')}</h2>
              <button type="button" className="btn btn-primary w-full py-3 text-base" onClick={downloadIcs}>
                <Download className="size-5" /> {t('apple')}
              </button>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" className="btn btn-secondary px-2" onClick={() => { const r = guard(); if (r) open(googleCalendarUrl(draft, r)); }}>
                  <CalendarPlus className="size-4" /> {t('google')}
                </button>
                <button type="button" className="btn btn-secondary px-2" onClick={() => { const r = guard(); if (r) open(outlookUrl(draft, r, 'live')); }}>
                  {t('outlook')}
                </button>
                <button type="button" className="btn btn-secondary px-2" onClick={() => { const r = guard(); if (r) open(outlookUrl(draft, r, 'office')); }}>
                  {t('office')}
                </button>
              </div>
              {recurring && <p className="hint mt-0">{t('outlookNoRepeat')}</p>}

              <h2 className="section-title mt-2 mb-0">{t('shareTitle')}</h2>
              <div className={`grid gap-2 ${canShare ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button type="button" className="btn btn-secondary px-2" onClick={copyLink}>
                  <Copy className="size-4" /> {t('copyLink')}
                </button>
                <button type="button" className="btn btn-secondary px-2" onClick={emailInvite}>
                  <Mail className="size-4" /> {t('email')}
                </button>
                {canShare && (
                  <button type="button" className="btn btn-secondary px-2" onClick={systemShare}>
                    <Share2 className="size-4" /> {t('shareSystem')}
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-ghost w-full text-xs" onClick={reset}>
                <RotateCcw className="size-3.5" /> {t('reset')}
              </button>
            </section>
          </aside>
        </div>
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 text-center text-xs text-slate-500 sm:px-6 dark:text-slate-400">
        {t('footerPrivacy')}
      </footer>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite" role="status">
        {toasts.map((x) => (
          <div
            key={x.id}
            className={`pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${
              x.tone === 'ok' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-rose-600 text-white'
            }`}
          >
            {x.tone === 'ok' ? <Check className="size-4" /> : <AlertTriangle className="size-4" />}
            {x.text}
          </div>
        ))}
      </div>
    </div>
  );
}
