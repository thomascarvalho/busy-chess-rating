// The rating counting up or down to its new value after a game. Pure: main.ts runs the timer.

/** How long the count lasts, whatever the change: a 3-point game and a 40-point one feel the same. */
export const COUNT_MS = 1500;

/** How often the front is redrawn while counting: the draws are one element each. */
export const COUNT_STEP_MS = 75;

export interface Count {
  from: number;
  to: number;
  startedAt: number;
}

/** The value to show at `now`: fast at first, slowing down onto the new rating. */
export function countAt(count: Count, now: number): number {
  const t = Math.min(1, Math.max(0, (now - count.startedAt) / COUNT_MS));
  const eased = 1 - (1 - t) ** 3;
  return Math.round(count.from + (count.to - count.from) * eased);
}

export function counting(count: Count | undefined, now: number): boolean {
  return count !== undefined && now - count.startedAt < COUNT_MS;
}
