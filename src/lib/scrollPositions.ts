/**
 * Saved scroll state per history entry (`location.key`).
 *
 * Written by `ScrollToTop`, read back when a POP navigation returns to that
 * entry. Module level so it survives route remounts, and mirrored to
 * sessionStorage so it survives a reload; insertion-ordered so the oldest
 * entry is the one evicted.
 *
 * Two things are stored:
 *
 * - `y`: the raw `window.scrollY`, updated on every scroll event.
 * - `anchor` (optional): the feed item the user last clicked, with its top
 *   edge's viewport offset. Restoring against the element rather than the raw
 *   offset makes the result independent of how tall everything *above* it
 *   turns out to be after the page remounts (placeholder heights, images and
 *   embeds still loading, prepended posts).
 *
 * The anchor also records the `y` at which it was captured. If the offset
 * has moved since (the click didn't navigate and the user scrolled on), the
 * anchor is stale and the raw offset is used instead.
 */

/** How many history entries to remember. */
const MAX_ENTRIES = 50;

export interface ScrollAnchor {
  /** `data-scroll-key` of the anchor element. */
  key: string;
  /** `getBoundingClientRect().top` of the element when captured. */
  top: number;
  /** `window.scrollY` when captured; the anchor is valid only while it matches. */
  y: number;
}

export interface SavedScroll {
  y: number;
  anchor?: ScrollAnchor;
}

/**
 * The entries are mirrored to sessionStorage, which a reload keeps along with
 * the history stack. Without it, a reload on a post (auto-lock reloads the
 * page to drop the decrypted key) left the history entries without their
 * offsets, and going back landed at the top of the feed.
 */
const STORAGE_KEY = 'ditto:scroll-positions';

/** Quiet time (ms) after the last change before the entries are written out. */
const PERSIST_DELAY_MS = 250;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseEntry(value: unknown): SavedScroll | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { y, anchor } = value as Record<string, unknown>;
  if (!isNumber(y)) return undefined;
  if (typeof anchor !== 'object' || anchor === null) return { y };
  const { key, top, y: anchorY } = anchor as Record<string, unknown>;
  if (typeof key !== 'string' || !isNumber(top) || !isNumber(anchorY)) return { y };
  return { y, anchor: { key, top, y: anchorY } };
}

function load(): Map<string, SavedScroll> {
  const map = new Map<string, SavedScroll>();
  if (typeof window === 'undefined') return map;
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return map;
    for (const item of parsed.slice(-MAX_ENTRIES)) {
      if (!Array.isArray(item) || typeof item[0] !== 'string') continue;
      const entry = parseEntry(item[1]);
      if (entry) map.set(item[0], entry);
    }
  } catch {
    // Unavailable or malformed: start empty.
  }
  // Someone who reloads a page wants it fresh, from the top; the entries
  // behind it keep their offsets for going back.
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type === 'reload') {
    // React Router's `location.key`: the entry's state key, or "default" for
    // the entry the app was opened on, which has none.
    const state: unknown = window.history.state;
    const key = typeof state === 'object' && state !== null ? (state as Record<string, unknown>).key : undefined;
    map.delete(typeof key === 'string' ? key : 'default');
  }
  return map;
}

const entries = load();

let persistTimer: ReturnType<typeof setTimeout> | undefined;

function persist(): void {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...entries]));
  } catch {
    // Storage full or unavailable: positions last until the next reload.
  }
}

/** Write out soon; scroll events change the current entry many times a second. */
function schedulePersist(): void {
  if (persistTimer === undefined) persistTimer = setTimeout(persist, PERSIST_DELAY_MS);
}

if (typeof window !== 'undefined') {
  // Write out anything pending before the page goes away or into the background.
  window.addEventListener('pagehide', () => {
    if (persistTimer !== undefined) persist();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && persistTimer !== undefined) persist();
  });
}

function touch(key: string): SavedScroll {
  let entry = entries.get(key);
  if (entry) {
    // Re-insert so the map stays ordered oldest-first.
    entries.delete(key);
  } else {
    entry = { y: 0 };
  }
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  schedulePersist();
  return entry;
}

export function saveScrollPosition(key: string, y: number): void {
  touch(key).y = y;
}

export function saveScrollAnchor(key: string, anchor: ScrollAnchor): void {
  const entry = touch(key);
  entry.anchor = anchor;
  entry.y = anchor.y;
}

export function getSavedScroll(key: string): SavedScroll | undefined {
  return entries.get(key);
}

export function hasScrollPosition(key: string): boolean {
  return entries.has(key);
}
