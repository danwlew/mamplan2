import { emptyDraft, type EventDraft } from './lib/event';
import { readSharedEvent } from './lib/links';
import { defaultRecurrence } from './lib/recurrence';
import { isValidTimeZone, localTimeZone } from './lib/time';

export const DRAFT_KEY = 'mamplan.draft';

function normalize(raw: Partial<EventDraft> | null | undefined): EventDraft {
  const base = emptyDraft(localTimeZone());
  const d: EventDraft = {
    ...base,
    ...raw,
    recurrence: { ...defaultRecurrence, ...(raw?.recurrence ?? {}) },
    attachments: Array.isArray(raw?.attachments) ? raw!.attachments.filter((a) => typeof a === 'string') : [],
  };
  if (!isValidTimeZone(d.timeZone)) d.timeZone = base.timeZone;
  return d;
}

/**
 * Runs before the first render: loads an event from a share link (#e=…) into the draft,
 * or repairs the stored draft. Returns true when a shared event was opened.
 */
export function bootstrap(): boolean {
  let stored: Partial<EventDraft> | null;
  try {
    stored = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
  } catch {
    stored = null;
  }

  const shared = readSharedEvent(location.hash);
  const draft = shared ? normalize(shared) : normalize(stored);
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage unavailable */
  }
  if (shared) history.replaceState(null, '', location.pathname + location.search);
  return !!shared;
}
