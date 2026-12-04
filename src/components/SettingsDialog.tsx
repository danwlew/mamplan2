import { useEffect, useRef } from 'react';
import { Check, Monitor, Moon, Sun, X } from 'lucide-react';
import type { Accent, ThemePref } from '../hooks';
import { LANGUAGES, type Language, type T, type TKey } from '../i18n';

export const ACCENTS: { id: Accent; key: TKey; swatch: string }[] = [
  { id: 'indigo', key: 'colorIndigo', swatch: '#4f46e5' },
  { id: 'violet', key: 'colorViolet', swatch: '#7c3aed' },
  { id: 'rose', key: 'colorRose', swatch: '#e11d48' },
  { id: 'amber', key: 'colorAmber', swatch: '#d97706' },
  { id: 'emerald', key: 'colorEmerald', swatch: '#059669' },
  { id: 'sky', key: 'colorSky', swatch: '#0284c7' },
];

const LANG_NAMES: Record<Language, string> = { pl: 'Polski', en: 'English', de: 'Deutsch' };

interface Props {
  open: boolean;
  onClose: () => void;
  t: T;
  language: Language;
  setLanguage: (l: Language) => void;
  theme: ThemePref;
  setTheme: (t: ThemePref) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  weekStart: 0 | 1;
  setWeekStart: (w: 0 | 1) => void;
}

const segBtn =
  'inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm font-medium text-slate-600 transition aria-pressed:bg-accent-600 aria-pressed:text-white dark:text-slate-300 dark:aria-pressed:bg-accent-500';
const seg = 'inline-flex flex-wrap rounded-xl border border-slate-300 p-0.5 dark:border-white/15';

export default function SettingsDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.open && !d.open) d.showModal();
    if (!p.open && d.open) d.close();
  }, [p.open]);

  const { t } = p;
  const themes: { id: ThemePref; key: TKey; icon: React.ReactNode }[] = [
    { id: 'system', key: 'themeSystem', icon: <Monitor className="size-4" /> },
    { id: 'light', key: 'themeLight', icon: <Sun className="size-4" /> },
    { id: 'dark', key: 'themeDark', icon: <Moon className="size-4" /> },
  ];

  return (
    <dialog
      ref={ref}
      onClose={p.onClose}
      onClick={(e) => {
        if (e.target === ref.current) p.onClose();
      }}
      aria-labelledby="settings-title"
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-[#121a33] dark:text-slate-100"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
        <h2 id="settings-title" className="text-lg font-semibold">{t('settings')}</h2>
        <button type="button" className="btn btn-ghost -mr-2" onClick={p.onClose} aria-label={t('close')}>
          <X className="size-4" />
        </button>
      </div>

      <div className="space-y-6 px-5 py-5">
        <fieldset>
          <legend className="label">{t('language')}</legend>
          <div className={seg}>
            {LANGUAGES.map((l) => (
              <button key={l} type="button" lang={l} className={segBtn} aria-pressed={p.language === l} onClick={() => p.setLanguage(l)}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">{t('theme')}</legend>
          <div className={seg}>
            {themes.map((x) => (
              <button key={x.id} type="button" className={segBtn} aria-pressed={p.theme === x.id} onClick={() => p.setTheme(x.id)}>
                {x.icon} {t(x.key)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">{t('accentColor')}</legend>
          <div className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                title={t(a.key)}
                aria-label={t(a.key)}
                aria-pressed={p.accent === a.id}
                onClick={() => p.setAccent(a.id)}
                className="grid size-10 place-items-center rounded-full text-white ring-offset-2 ring-offset-white transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 aria-pressed:ring-2 aria-pressed:ring-slate-900 dark:ring-offset-[#121a33] dark:aria-pressed:ring-white"
                style={{ backgroundColor: a.swatch }}
              >
                {p.accent === a.id && <Check className="size-5" />}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">{t('weekStartsOn')}</legend>
          <div className={seg}>
            {([1, 0] as const).map((w) => (
              <button key={w} type="button" className={segBtn} aria-pressed={p.weekStart === w} onClick={() => p.setWeekStart(w)}>
                {t(w === 1 ? 'monday' : 'sunday')}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </dialog>
  );
}
