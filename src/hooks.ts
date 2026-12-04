import { useEffect, useState } from 'react';

/** useState mirrored to localStorage (falls back silently when storage is unavailable). */
export function usePersistentState<T>(key: string, initial: T | (() => T)) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      /* ignore */
    }
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);

  return [value, setValue] as const;
}

export type Accent = 'indigo' | 'violet' | 'rose' | 'amber' | 'emerald' | 'sky';

export function useAccent() {
  const [accent, setAccent] = usePersistentState<Accent>('mamplan.accent', 'indigo');
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);
  return [accent, setAccent] as const;
}

export type ThemePref = 'system' | 'light' | 'dark';

export function useTheme() {
  const [pref, setPref] = usePersistentState<ThemePref>('mamplan.theme', 'system');
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = pref === 'dark' || (pref === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
  return [pref, setPref] as const;
}
