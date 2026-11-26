// Where the ratings come from, and how each site's answer is read. Pure: fetching is main.ts's job.

export type Site = "lichess" | "chesscom";

/** In the order the wheel goes through them. */
export const CONTROLS = ["bullet", "blitz", "rapid", "classical", "daily"] as const;
export type Control = (typeof CONTROLS)[number];

export interface Perf {
  rating: number;
  /** Lichess marks a rating with few games behind it as provisional, and shows it with a "?". */
  provisional: boolean;
  /** Rated games played at this time control, when the site says. */
  games?: number;
  /** Highest rating reached, when the site says. */
  best?: number;
  /** Wins, draws and losses, when the site says. */
  record?: { win: number; draw: number; loss: number };
}

export interface Profile {
  /** Only the time controls with at least one rated game. */
  perfs: Partial<Record<Control, Perf>>;
}

/** Usernames the sites accept; anything else is not worth a request. */
const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;

export function validUsername(name: string): boolean {
  return USERNAME.test(name);
}

export function profileUrl(site: Site, username: string): string {
  const name = encodeURIComponent(username);
  return site === "lichess"
    ? `https://lichess.org/api/user/${name}`
    : `https://api.chess.com/pub/player/${name.toLowerCase()}/stats`;
}

/** How the site is named on the back display, whose large fonts have no lowercase. */
export const SITE_NAME: Record<Site, string> = { lichess: "LICHESS", chesscom: "CHESS.COM" };

type Json = Record<string, unknown>;

function object(value: unknown): Json | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

function integer(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined;
}

/** Thrown when the site answers, but with something that is not a profile. */
export class UnexpectedAnswer extends Error {}

/** Lichess `/api/user/{name}`. A closed account answers with no perfs at all. */
export function readLichess(body: unknown): Profile {
  const user = object(body);
  if (user === undefined) throw new UnexpectedAnswer("not an object");
  if (user["disabled"] === true) return { perfs: {} };

  const source = object(user["perfs"]) ?? {};
  const names: Record<Control, string> = {
    bullet: "bullet",
    blitz: "blitz",
    rapid: "rapid",
    classical: "classical",
    daily: "correspondence",
  };

  const perfs: Partial<Record<Control, Perf>> = {};
  for (const control of CONTROLS) {
    const perf = object(source[names[control]]);
    const rating = integer(perf?.["rating"]);
    const games = integer(perf?.["games"]);
    // Lichess gives every account a starting 1500 in every perf; only games played make it a rating.
    if (rating === undefined || games === undefined || games < 1) continue;

    perfs[control] = { rating, provisional: perf?.["prov"] === true, games };
  }

  return { perfs };
}

/** Chess.com `/pub/player/{name}/stats`. It has no classical. */
export function readChessCom(body: unknown): Profile {
  const stats = object(body);
  if (stats === undefined) throw new UnexpectedAnswer("not an object");

  const names: Partial<Record<Control, string>> = {
    bullet: "chess_bullet",
    blitz: "chess_blitz",
    rapid: "chess_rapid",
    daily: "chess_daily",
  };

  const perfs: Partial<Record<Control, Perf>> = {};
  for (const control of CONTROLS) {
    const key = names[control];
    if (key === undefined) continue;

    const perf = object(stats[key]);
    const rating = integer(object(perf?.["last"])?.["rating"]);
    if (rating === undefined) continue;

    const entry: Perf = { rating, provisional: false };

    const best = integer(object(perf?.["best"])?.["rating"]);
    if (best !== undefined) entry.best = best;

    const record = object(perf?.["record"]);
    const win = integer(record?.["win"]);
    const draw = integer(record?.["draw"]);
    const loss = integer(record?.["loss"]);
    if (win !== undefined && draw !== undefined && loss !== undefined) {
      entry.record = { win, draw, loss };
      entry.games = win + draw + loss;
    }

    perfs[control] = entry;
  }

  return { perfs };
}

export function readProfile(site: Site, body: unknown): Profile {
  return site === "lichess" ? readLichess(body) : readChessCom(body);
}

/** The controls the profile has a rating for, in wheel order; all of them when it has none, so the wheel still turns. */
export function availableControls(profile: Profile | undefined): Control[] {
  const present = CONTROLS.filter((control) => profile?.perfs[control] !== undefined);
  return present.length > 0 ? present : [...CONTROLS];
}
