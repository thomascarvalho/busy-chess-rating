import { audioPlay, displayClear, displayDraw, getAppSettings } from "@shared/device";
import manifest from "./appmeta/manifest.json";
import { COUNT_STEP_MS, countAt, counting, type Count } from "./count.ts";
import { toAction } from "./input.ts";
import { accountKey, compare, Memory, type Remembered } from "./memory.ts";
import { Painter } from "./painter.ts";
import { nextPollMs, REFRESH_GAP_MS, REQUEST_TIMEOUT_MS } from "./poll.ts";
import { DEFAULTS, readSettings, SETTINGS_VERSION, type Settings } from "./settings.ts";
import {
  availableControls,
  CONTROLS,
  profileUrl,
  readProfile,
  validUsername,
  type Control,
  type Profile,
} from "./sources.ts";
import { frame, type Status } from "./view.ts";

/** The name the app draws under; the device clears elements by this id. */
const APP = manifest.id;

/** How long after a request the device did not take the frame is sent again. */
const RETRY_DRAW_MS = 1000;

/** What the device answers when asked to clear elements it is not showing. */
const ALREADY_GONE = "HTTP 400";

/** Chess.com turns away requests that do not say who they are. */
const USER_AGENT = `${manifest.name}/${manifest.version} (BUSY Bar app ${manifest.id})`;

/** Read once at startup; a change takes effect when the app is restarted. */
let settings: Settings = DEFAULTS;

const memory = new Memory(typeof localStorage === "undefined" ? undefined : localStorage);
let remembered: Remembered = { account: "", seen: {} };

let profile: Profile | undefined;
let control: Control = DEFAULTS.control;
let status: Status = "loading";
let count: Count | undefined;

let stopped = false;
let loaded = false;

/** Requests failed in a row. */
let failures = 0;
/** Counts requests, so an answer that comes back after a newer request went out is dropped. */
let requestId = 0;
let requesting = false;
let lastRequestAt = -Infinity;

let pollTimer: ReturnType<typeof setTimeout> | undefined;
let countTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let unbindInput: BusyUnbind | undefined;

function report(what: string, error: unknown): void {
  console.error(`${APP}: ${what}: ${error instanceof Error ? error.message : String(error)}`);
}

const painter = new Painter({
  draw(elements) {
    displayDraw(APP, elements, (error) => settled("draw", error));
  },
  clear(ids) {
    // A 400 on a clear means the device no longer has those elements, which is what was asked for.
    displayClear(APP, ids, (error) => settled("clear", error === ALREADY_GONE ? undefined : error));
  },
});

/** The device answered a draw or a clear. */
function settled(what: string, error: string | undefined): void {
  if (error !== undefined) report(what, error);

  painter.settled(error !== undefined);
  if (stopped || error === undefined) return;

  // Not right away: a device in trouble gets a moment before the frame is sent again.
  if (retryTimer === undefined) {
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      paint();
    }, RETRY_DRAW_MS);
  }
}

function paint(): void {
  if (stopped || !loaded) return;

  const now = Date.now();
  const perf = profile?.perfs[control];
  const seen = remembered.seen[control];
  const live = count !== undefined && counting(count, now) && perf !== undefined;

  painter.paint(
    frame({
      site: settings.site,
      username: settings.username,
      control,
      status,
      perf,
      shown: perf === undefined ? undefined : live ? countAt(count!, now) : perf.rating,
      delta: seen?.delta,
      counting: live,
      showName: settings.showName,
      showSite: settings.showSite,
    }),
  );
}

function play(path: string): void {
  if (!settings.sound) return;
  audioPlay(APP, path, (error) => {
    if (error !== undefined) report(`sound ${path}`, error);
  });
}

function stopCount(): void {
  if (countTimer !== undefined) clearInterval(countTimer);
  countTimer = undefined;
  count = undefined;
}

/** Counts the front from the old rating to the new one; the timer stops by itself when it gets there. */
function startCount(from: number, to: number): void {
  stopCount();
  count = { from, to, startedAt: Date.now() };

  countTimer = setInterval(() => {
    if (count === undefined || !counting(count, Date.now())) stopCount();
    paint();
  }, COUNT_STEP_MS);
}

function remember(): void {
  const error = memory.save(remembered);
  if (error !== undefined) report("remembering the ratings", error);
}

/** A fresh profile came in. */
function received(fresh: Profile): void {
  profile = fresh;
  status = "ok";
  failures = 0;

  const { seen, moved } = compare(remembered.seen, fresh);
  const before = remembered.seen;
  remembered = { ...remembered, seen };

  // A game was played: show the time control it was played at, and count to its new rating.
  const changed = CONTROLS.find((each) => moved[each] !== undefined);
  if (changed !== undefined) {
    control = changed;
    const delta = moved[changed]!;
    startCount(before[changed]!.rating, seen[changed]!.rating);
    play(delta > 0 ? "sounds/up.snd" : "sounds/down.snd");
  } else if (fresh.perfs[control] === undefined) {
    // Opening on a time control the player never played: go to one they did.
    control = availableControls(fresh)[0]!;
  }

  paint();
  remember();
}

/** Asks the site once. Every way out of here ends in `schedulePoll`, except a username that cannot work. */
function request(): void {
  if (stopped || requesting) return;

  requesting = true;
  lastRequestAt = Date.now();
  const id = ++requestId;
  const url = profileUrl(settings.site, settings.username);

  let settledRequest = false;
  const finish = (outcome: { profile: Profile } | { missing: true } | { error: unknown }) => {
    if (settledRequest) return;
    settledRequest = true;
    clearTimeout(timeout);
    requesting = false;
    if (stopped || id !== requestId) return;

    if ("profile" in outcome) {
      // Not left to the fetch's catch: by now the request is settled, and the error would go unseen.
      try {
        received(outcome.profile);
      } catch (error) {
        report("showing the ratings", error);
      }
    } else if ("missing" in outcome) {
      // No such user: asking again will not change that until the settings do, and they are read at startup.
      status = "unknown";
      paint();
      return;
    } else {
      failures++;
      status = "offline";
      report(`fetching ${url}`, outcome.error);
      paint();
    }

    schedulePoll();
  };

  const timeout = setTimeout(() => finish({ error: `no answer in ${REQUEST_TIMEOUT_MS} ms` }), REQUEST_TIMEOUT_MS);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (settings.site === "chesscom") headers["User-Agent"] = USER_AGENT;

  fetch(url, { headers })
    .then(async (res) => {
      if (res.status === 404) return finish({ missing: true });
      if (!res.ok) return finish({ error: `HTTP ${res.status}` });
      // Read here and dropped at once: only the ratings are kept, not the whole answer.
      return finish({ profile: readProfile(settings.site, await res.json()) });
    })
    .catch((error: unknown) => finish({ error }));
}

function schedulePoll(): void {
  if (pollTimer !== undefined) clearTimeout(pollTimer);
  pollTimer = undefined;
  if (stopped) return;

  pollTimer = setTimeout(() => {
    pollTimer = undefined;
    request();
  }, nextPollMs(failures));
}

/** The button: ask now, unless a request has just gone out or the username cannot work anyway. */
function refresh(): void {
  if (status === "invalid" || status === "unknown") return;
  if (requesting || Date.now() - lastRequestAt < REFRESH_GAP_MS) return;

  if (pollTimer !== undefined) clearTimeout(pollTimer);
  pollTimer = undefined;
  request();
}

function turn(step: 1 | -1): void {
  const controls = availableControls(profile);
  const at = controls.indexOf(control);
  const next = controls[(Math.max(0, at) + step + controls.length) % controls.length]!;
  if (next === control) return;

  stopCount();
  control = next;
  paint();
}

/**
 * Stops the app: clears every timer, wipes both displays and detaches the input handler.
 *
 * Neither the request that clears the displays nor one to the site is waited for: the runtime
 * keeps the app alive until they settle. The unbind waits for a timer: it is the last handle, and
 * this is called from inside the input handler, which is still running.
 */
function stop(): void {
  if (stopped) return;

  stopped = true;

  stopCount();
  if (pollTimer !== undefined) clearTimeout(pollTimer);
  if (retryTimer !== undefined) clearTimeout(retryTimer);
  pollTimer = undefined;
  retryTimer = undefined;

  painter.stop();

  displayClear(APP, undefined, (error) => {
    if (error !== undefined) report("clear on exit", error);
  });

  const unbind = unbindInput;
  unbindInput = undefined;
  if (unbind !== undefined) {
    setTimeout(unbind, 0);
  }
}

/** Reads the settings document. A failure or a version mismatch falls back to the defaults, so the app still runs. */
async function loadSettings(): Promise<Settings> {
  try {
    const { version, values } = await getAppSettings(APP);

    if (version !== SETTINGS_VERSION) {
      console.info(`${APP}: settings version ${version} != ${SETTINGS_VERSION}, using defaults`);
      return DEFAULTS;
    }

    return readSettings(values);
  } catch (error) {
    report("settings unavailable, using defaults", error);
    return DEFAULTS;
  }
}

/** Entry point, called at the end of the file: the device runs this script from top to bottom and starts nothing by itself. */
function main(): void {
  unbindInput = listen("input", (event) => {
    if (stopped) return;

    const action = toAction(event);
    if (action === null) return;

    if (action.type === "back") {
      stop();
      return;
    }

    if (!loaded) return;

    if (action.type === "wheel") turn(action.step);
    else refresh();
  });

  void loadSettings().then((stored) => {
    if (stopped) return;

    settings = stored;
    remembered = memory.load(accountKey(stored.site, stored.username));
    control = stored.control;
    loaded = true;

    if (!validUsername(stored.username)) {
      status = "invalid";
      paint();
      return;
    }

    paint();
    request();
  });
}

main();
