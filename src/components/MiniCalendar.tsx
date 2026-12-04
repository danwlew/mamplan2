import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { de, enGB, pl } from 'date-fns/locale';
import type { Language, T } from '../i18n';

interface Props {
  language: Language;
  t: T;
  value: string; // YYYY-MM-DD
  /** Highlighted dates (e.g. recurrences), YYYY-MM-DD. */
  marked: Set<string>;
  onSelect: (date: string) => void;
  weekStartsOn: 0 | 1;
}

const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export default function MiniCalendar({ language, t, value, marked, onSelect, weekStartsOn }: Props) {
  const locale = { pl, en: enGB, de }[language];
  const [month, setMonth] = useState(() => startOfMonth(value ? fromIso(value) : new Date()));
  const [lastValue, setLastValue] = useState(value);
  // Follow the selected date when it changes from outside (quick picks, shared link).
  if (value !== lastValue) {
    setLastValue(value);
    if (value && !isSameMonth(fromIso(value), month)) setMonth(startOfMonth(fromIso(value)));
  }

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(month, { weekStartsOn }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn }),
      }),
    [month, weekStartsOn]
  );
  const weekdays = days.slice(0, 7).map((d) => format(d, 'EEEEEE', { locale }));

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="btn btn-ghost" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('prevMonth')}>
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-semibold capitalize" aria-live="polite">
          {format(month, 'LLLL yyyy', { locale })}
        </p>
        <button type="button" className="btn btn-ghost" onClick={() => setMonth(addMonths(month, 1))} aria-label={t('nextMonth')}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs" role="grid">
        {weekdays.map((w) => (
          <div key={w} className="pb-1 font-medium text-slate-400 uppercase">
            {w}
          </div>
        ))}
        {days.map((d) => {
          const iso = format(d, 'yyyy-MM-dd');
          const selected = iso === value;
          const mark = marked.has(iso) && !selected;
          const inMonth = isSameMonth(d, month);
          return (
            <button
              type="button"
              key={iso}
              onClick={() => onSelect(iso)}
              aria-pressed={selected}
              aria-label={format(d, 'PPPP', { locale })}
              className={[
                'relative aspect-square rounded-lg text-sm transition focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-none',
                selected
                  ? 'bg-accent-600 font-semibold text-white dark:bg-accent-500'
                  : mark
                    ? 'bg-accent-100 font-semibold text-accent-800 ring-1 ring-accent-300 ring-inset dark:bg-accent-500/30 dark:text-white dark:ring-accent-400/60'
                    : 'hover:bg-slate-100 dark:hover:bg-white/10',
                !inMonth && !selected && !mark ? 'text-slate-400 dark:text-slate-600' : '',
                isToday(d) && !selected ? 'font-bold ring-1 ring-accent-400 ring-inset' : '',
              ].join(' ')}
            >
              {format(d, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
