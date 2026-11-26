// What the app remembers between launches: the last rating seen at each time control, and the
// change that led to it. Pure apart from the storage it is handed.

import { CONTROLS, type Control, type Profile } from "./sources.ts";

export interface Seen {
  rating: number;
  /** How the rating moved the last time it moved; undefined until it has moved once while watched. */
  delta?: number;
}

export interface Remembered {
  /** Which account the ratings are for: changing the username starts afresh. */
  account: string;
  seen: Partial<Record<Control, Seen>>;
}

/** The part of `localStorage` used here. */
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = "state";

export function accountKey(site: string, username: string): string {
  return `${site}:${username.toLowerCase()}`;
}

/**
 * Lines up a fresh profile with what was seen before.
 * @returns The ratings to remember, and the controls whose rating moved, with how much.
 */
export function compare(
  before: Partial<Record<Control, Seen>>,
  profile: Profile,
): { seen: Partial<Record<Control, Seen>>; moved: Partial<Record<Control, number>> } {
  const seen: Partial<Record<Control, Seen>> = {};
  const moved: Partial<Record<Control, number>> = {};

  for (const control of CONTROLS) {
    const perf = profile.perfs[control];
    const old = before[control];

    if (perf === undefined) {
      // The site left it out this time; keep what is known rather than forget a rating.
      if (old !== undefined) seen[control] = old;
      continue;
    }

    if (old === undefined) {
      seen[control] = { rating: perf.rating };
    } else if (old.rating !== perf.rating) {
      const delta = perf.rating - old.rating;
      seen[control] = { rating: perf.rating, delta };
      moved[control] = delta;
    } else {
      seen[control] = old;
    }
  }

  return { seen, moved };
}

function same(a: Remembered, b: Remembered): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Every write rewrites the app's whole store to flash, so a write only happens when something
 * changed: a rating moved, or a time control was seen for the first time.
 */
export class Memory {
  private readonly store: Store | undefined;
  private saved: Remembered | undefined;

  constructor(store: Store | undefined) {
    this.store = store;
  }

  /** What was stored for `account`; nothing when it was stored for another one, or could not be read. */
  load(account: string): Remembered {
    const empty: Remembered = { account, seen: {} };

    try {
      const raw = this.store?.getItem(KEY);
      if (raw === null || raw === undefined) return empty;

      const parsed = JSON.parse(raw) as Partial<Remembered>;
      if (parsed.account !== account || typeof parsed.seen !== "object" || parsed.seen === null) return empty;

      const value: Remembered = { account, seen: {} };
      for (const control of CONTROLS) {
        const entry = (parsed.seen as Record<string, unknown>)[control] as Partial<Seen> | undefined;
        if (typeof entry?.rating !== "number") continue;
        value.seen[control] = typeof entry.delta === "number" ? { rating: entry.rating, delta: entry.delta } : { rating: entry.rating };
      }

      this.saved = value;
      return value;
    } catch {
      return empty;
    }
  }

  /** @returns An error message when the write failed, undefined otherwise, including when there was nothing to write. */
  save(value: Remembered): string | undefined {
    if (this.store === undefined) return undefined;
    if (this.saved !== undefined && same(this.saved, value)) return undefined;

    try {
      this.store.setItem(KEY, JSON.stringify(value));
      this.saved = value;
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
}
