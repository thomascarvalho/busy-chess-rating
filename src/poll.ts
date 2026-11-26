// When to ask the site again. Pure.

/** Ratings move once a game, and a game lasts minutes: asking more often would only load the site. */
export const POLL_MS = 3 * 60_000;

/** The first retry after a failure, doubled each time it fails again. */
export const RETRY_FIRST_MS = 30_000;
export const RETRY_MAX_MS = 10 * 60_000;

/** A refresh asked for with the button is ignored this soon after the last request went out. */
export const REFRESH_GAP_MS = 10_000;

/** A request the site has not answered after this long is counted as failed. */
export const REQUEST_TIMEOUT_MS = 15_000;

/** @param failures - Requests failed in a row, 0 after a success. */
export function nextPollMs(failures: number): number {
  if (failures <= 0) return POLL_MS;
  return Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** (failures - 1));
}
