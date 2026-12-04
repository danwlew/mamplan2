import { useId } from 'react';
import type { T } from '../i18n';
import { WEEKDAYS, type Freq, type Preset, type Recurrence } from '../lib/recurrence';

interface Props {
  t: T;
  value: Recurrence;
  onChange: (r: Recurrence) => void;
  weekdayLabels: string[]; // Monday first
  showRaw: boolean;
}

const PRESETS: Preset[] = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'workdays', 'weekend', 'custom'];
const FREQS: Freq[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

export default function RecurrenceEditor({ t, value, onChange, weekdayLabels, showRaw }: Props) {
  const id = useId();
  const set = (patch: Partial<Recurrence>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor={`${id}-preset`}>
          {t('repeat')}
        </label>
        <select
          id={`${id}-preset`}
          className="input"
          value={value.preset}
          disabled={!!value.raw.trim()}
          onChange={(e) => set({ preset: e.target.value as Preset })}
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(p)}
            </option>
          ))}
        </select>
      </div>

      {value.preset === 'custom' && !value.raw.trim() && (
        <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-3 dark:border-white/15">
          <div className="flex items-center gap-2">
            <span className="text-sm">{t('every')}</span>
            <input
              type="number"
              min={1}
              max={99}
              className="input w-20"
              aria-label={t('every')}
              value={value.interval}
              onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })}
            />
            <select
              className="input w-auto"
              aria-label={t('repeat')}
              value={value.freq}
              onChange={(e) => set({ freq: e.target.value as Freq })}
            >
              {FREQS.map((f) => (
                <option key={f} value={f}>
                  {t(`unit${f}`)}
                </option>
              ))}
            </select>
          </div>

          {value.freq === 'WEEKLY' && (
            <fieldset>
              <legend className="label">{t('onDays')}</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d, i) => {
                  const on = value.byDay.includes(d);
                  return (
                    <button
                      type="button"
                      key={d}
                      className="chip min-w-11 justify-center capitalize"
                      aria-pressed={on}
                      onClick={() => set({ byDay: on ? value.byDay.filter((x) => x !== d) : [...value.byDay, d] })}
                    >
                      {weekdayLabels[i]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className="label">{t('ends')}</legend>
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name={`${id}-end`} checked={value.end === 'never'} onChange={() => set({ end: 'never' })} className="accent-accent-600" />
                {t('endsNever')}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name={`${id}-end`} checked={value.end === 'until'} onChange={() => set({ end: 'until' })} className="accent-accent-600" />
                {t('endsOn')}
                <input
                  type="date"
                  className="input w-auto py-1.5"
                  value={value.until}
                  aria-label={t('endsOn')}
                  onChange={(e) => set({ until: e.target.value, end: 'until' })}
                />
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name={`${id}-end`} checked={value.end === 'count'} onChange={() => set({ end: 'count' })} className="accent-accent-600" />
                {t('endsAfter')}
                <input
                  type="number"
                  min={1}
                  className="input w-20 py-1.5"
                  value={value.count}
                  aria-label={t('occurrencesUnit')}
                  onChange={(e) => set({ count: Math.max(1, Number(e.target.value) || 1), end: 'count' })}
                />
                {t('occurrencesUnit')}
              </label>
            </div>
          </fieldset>
        </div>
      )}

      {showRaw && (
        <div>
          <label className="label" htmlFor={`${id}-raw`}>
            {t('rawRule')}
          </label>
          <input
            id={`${id}-raw`}
            className="input font-mono text-sm"
            placeholder={t('rawRulePh')}
            value={value.raw}
            spellCheck={false}
            onChange={(e) => set({ raw: e.target.value.toUpperCase() })}
          />
          <p className="hint">{t('rawRuleHint')}</p>
        </div>
      )}
    </div>
  );
}
