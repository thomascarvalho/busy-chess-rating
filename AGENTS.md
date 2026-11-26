# AGENTS.md

Instructions for AI coding agents working on `Chess Rating` (`com.thomascarvalho.chessrating`), a JavaScript application for the BUSY Bar that shows a player's Chess.com or Lichess rating. See [README.md](./README.md) for the build, packaging and settings reference.

The app runs on the bar itself, in the firmware's embedded [JerryScript](https://compat-table.github.io/compat-table/es2016plus/#jerryscript3_0_0) runtime. It is not Node.js and not a browser.

## Firmware API boundary

The BUSY Bar firmware is an external dependency of this app.

- Never modify or patch BUSY Bar firmware source code as part of work on this project. Treat the firmware repository as read-only reference material.
- If the required capability is not available in the target firmware, use a supported fallback or degrade gracefully. If neither is possible, report the missing capability and required API version; do not implement a firmware change.
- Before treating a capability as missing, check the target device at `http://<device-host>/docs` and `GET /api/version`, or inspect the matching firmware OpenAPI definitions.
- If the target firmware lacks a required capability, use a supported fallback, degrade gracefully, or report the required API version. Do not invent an endpoint or silently depend on unreleased firmware behavior.

## Entry point and lifecycle

`src/main.ts` or `src/main.js` is the entry point. The build emits it as `scripts/main.js`, the file the firmware starts. It is a script, not a module: the firmware runs it from top to bottom once, it must not export anything, and it starts the app by calling `main()` at the end.

**`main()` is not run in an infinite loop.** It is a one-time launch. The firmware does not keep the app alive because `main()` was called, and it does not restart it when `main()` returns. The app stays alive only while something the script started is still pending:

- an input listener registered with `listen("input", ...)`;
- a pending `setTimeout` or a running `setInterval`;
- a `fetch` request that has not settled yet.

When `main()` returns, the app keeps running while at least one of those remains. Once the last listener is unbound, every interval is cleared, every timeout is cleared or has fired, and every outstanding `fetch` has settled, the JavaScript process exits and the app closes. The bar takes the screen back.

That makes cleanup part of the app design, not an afterthought:

- Keep the reason the app stays alive explicit: one listener or timer per thing the app is doing.
- To quit, release everything: clear every timer, unbind every listener, and let outstanding fetches settle. There is no exit function — releasing the last handle is the exit.
- Do the same cleanup on every path that ends a mode or the app, not only in the `back` handler.
- Do not unbind the last handler from inside that handler's own callback: the process would stop while the callback is still running. Schedule it instead, as the template does with `setTimeout(unbind, 0)`.
- `listen()` accepts one handler at a time and throws if a handler is already attached. Unbind the old one before attaching another.
- Keep `main()` synchronous and start asynchronous work from it explicitly. Give every promise a rejection handler (`void work().catch(report)` or `try`/`catch`); an unhandled rejection must not be the only error path.
- Do not keep the app open with a dummy long-running timer "just in case", and never busy-wait to stay alive.

The shape of a minimal app:

```ts
function main(): void {
  const timer = setInterval(() => {
    // redraw
  }, 1000);

  const unbind = listen("input", (event) => {
    if (event.key !== "back" || event.action !== "short") return;

    clearInterval(timer);
    // The unbind is the last handle: schedule it so this callback returns first.
    setTimeout(unbind, 0);
  });
}

main();
```

## Conserve device resources

The BUSY Bar is a small embedded device. The JavaScript runtime, the web server that serves the bar's HTTP API, and the rest of the firmware share the same CPU and memory. An app that is greedy slows down the whole bar, not just itself.

### Memory

- `heap_size_kib` in `src/appmeta/manifest.json` is the entire heap for the app: 1–512 KiB, 128 KiB by default. Keep the default unless measurements show the app needs more; a larger heap takes memory from other subsystems. Prefer reducing allocations over raising the heap.
- Avoid large buffers, long-lived caches, and unbounded arrays. Keep only the state the app needs and what is currently on screen.
- Send display elements from the data you already have instead of keeping parallel copies of every frame.
- Parse only the fields you need from responses; do not retain whole payloads.
- Logging costs memory and time. Do not log inside tight loops or per-frame redraws.

### Requests and timers

- Every API call is an HTTP request handled by the device's web server. It costs CPU and memory on the bar and can be slow. Poll on human time scales (seconds or minutes), never per frame and never in a loop.
- Keep at most one display request in flight. When one is still unanswered, skip or coalesce the next update rather than queueing it.
- Do not retry immediately on failure. Use a bounded backoff, and stop retrying while the device reports that it is offline or still connecting.
- Send only what changed. Elements are addressed by `id`, so update an element instead of redrawing the whole screen; clear removed ids once with `displayClear()` instead of resending an empty frame. `Painter` in `src/painter.ts` does both.
- Run timers only while something needs updating, and clear them when the app is idle. Do not use `setInterval(..., 0)` or a `while` loop as a wait.
- Prefer coarse, aligned timers: redraw on the minute rather than every 100 ms, and refresh remote data every few minutes rather than every few seconds.
- Package images, animations and sounds with the app instead of downloading them at runtime, and keep them small. Do not decode large files into memory.

When in doubt, choose the cheaper option: a slower refresh, fewer requests, less data on screen.

## Display, input, network and settings

- The front is a 72×16 RGB LED matrix, the back a 160×80 greyscale OLED (`display: "front" | "back"` on each element). `src/view.ts` builds the whole frame for both from the state; `Painter` in `src/painter.ts` sends only the elements that changed, through `displayDraw()` in `shared/device.ts`. Use `manifest.id` as the application name.
- Text is printable ASCII only, and everything the bar shows is in English. The `extra_large` font has no lowercase; the `tiny` and `small` fonts do.
- The front has two layouts (`src/view.ts`): one line (knight, rating, time control over the change) when the username and the site are both hidden, and two lines otherwise (username and site in `tiny` on top, rating and change under them). `TINY_WIDTHS` holds the width of every character a username can hold in the `tiny` font, measured on the bar on firmware 1.4.1, so that `fit()` cuts a long username to the pixel; measure again if the firmware's fonts change.
- The back display is 160×80, but the system draws its status icons in a column on the right edge: keep app elements at x ≤ 144. `test/view.test.ts` checks it.
- Give every element a stable `id`. Elements that leave the frame are removed by id with `displayClear()`; on exit the app clears everything it drew. A clear that names an element the device no longer shows is answered with HTTP 400, which `src/main.ts` treats as success.
- After a rating moves, only the front counts from the old value to the new one, every `COUNT_STEP_MS` for `COUNT_MS` (`src/count.ts`): each step is a one-element draw, and `test/view.test.ts` checks it. The back shows the new rating at once.
- The ratings come from `https://lichess.org/api/user/{name}` or `https://api.chess.com/pub/player/{name}/stats`, fetched directly from the bar; both answer without a key, in under 6 KB. `src/sources.ts` reads only the five time controls and drops the rest of the answer. Chess.com answers 403 to requests without a User-Agent it accepts (curl's default is refused), so `src/main.ts` sends one; checked from the bar on firmware 1.4.1.
- Observed once on firmware 1.4.1, right after the bar restarted on a low battery: for a few minutes a Chess.com request from the app neither settled nor let any timer fire, until a key was pressed. It could not be reproduced afterwards (dozens of launches, about 1.2 s per request). The request timeout in `src/main.ts` cannot help while timers are stalled; if this comes back, report it rather than work around it.
- One request at a time, every `POLL_MS` (3 minutes) after a success, with a doubling backoff from 30 s to 10 min after failures (`src/poll.ts`). A 404 means no such user: the app stops asking, since the settings are only read at startup. The button refreshes at most once every `REFRESH_GAP_MS`.
- `localStorage` holds one value: the last rating seen at each time control for the current account, and the change that led to it (`src/memory.ts`). It is written only when a rating moved or was seen for the first time, since every write rewrites the store to flash.
- Firmware 1.3.1 only provides `console.log`, `console.info` and `console.error`. `console.warn` does not exist there and throws `TypeError: Expected a function`; `test/runtime.test.ts` fails if any other console method is used. `console.log` lines do not show up in the bar's log; use `console.info` for anything that must be readable afterwards.
- `listen("input", handler)` delivers `ok`, `start` and `back` with a `press`, `release`, `short`, `long` or `repeat` action, and `encoder` with a `delta` of `1` or `-1`. Every button acts on `short` (`src/input.ts`): the wheel switches time control, OK and the big button refresh, Back quits.
- Settings are described in `src/appmeta/settings.json` and read once at startup with `GET /api/apps/settings`, then validated by `readSettings()` in `src/settings.ts`, which falls back to `DEFAULTS`. Keep `SETTINGS_VERSION`, `DEFAULTS` and the options there in step with `settings.json`; `test/settings.test.ts` checks that they are. The username is a `string` field: it is set from the BUSY app, not on the bar.
- Sounds are `.snd` files in `src/sounds/` (raw 16-bit mono PCM at 44100 Hz), generated by `pnpm sounds` and played with `audioPlay()`. Icons are generated by `pnpm icons`.
- `priority` is 50. Colors are `#RRGGBBAA`.

## Code rules

- The runtime is not Node.js and not a browser: no `fs`, `path`, `process`, `document` or `window`. `console`, `fetch` with `Request`/`Response`/`Headers`/`URL`, timers, `localStorage`, `Date`, `JSON` and standard ECMAScript are available.
- `localStorage` persists small values per app, but every `setItem` rewrites the whole store to flash. Keep values small and writes rare. This app stores one value there, described above.
- `src/` is the app and the only folder the build scans. `shared/` holds app-level helpers imported as `@shared/*`. The entry point must stay named `main.ts` or `main.js`.
- Parsing the sites' answers, the settings, the memory, input mapping, the count, the view and the painter are pure modules with unit tests in `test/`, run on Node with `pnpm test` (no bar needed). Write the test first when changing them. Only `src/main.ts` and `shared/device.ts` touch the device.
- TypeScript is strict when the app is written in `.ts`; run `pnpm typecheck`. The entry point may be plain JavaScript (`src/main.js`) instead.
- Third-party packages must run in this runtime: no Node built-ins and no DOM. Prefer the existing `@shared/*` helpers over adding dependencies; the app has no runtime dependency, and does not use `@busy-app/busy-lib`, to stay within the default 128 KiB heap.
- Never edit `dist/`; it is generated by `pnpm build`.
- Report failures with `console.error` and a stable app prefix, and keep one failed request from stopping timers or input handling.
- Put resources under `src/images`, `src/animations` and `src/sounds` in the formats the bar reads (`.png`/`.image`, `.anim`, `.snd`). Other formats are packaged into `resources/` and cannot be displayed by the bar.
- Keep this file and `README.md` accurate when conventions change.

## Before finishing

Run `pnpm test`, `pnpm typecheck` and `pnpm build`, then check:

- [ ] The app quits cleanly when `back` (or the app's quit action) is used: no timer or listener outlives it.
- [ ] No path leaks an interval, timeout or listener; errors do not leave timers running.
- [ ] Memory use is bounded: no unbounded caches, buffers or per-frame copies.
- [ ] Button activation uses `short`.
- [ ] Requests are infrequent and do not pile up; failures back off instead of retrying in a tight loop.
- [ ] Frames send only changed elements and are redrawn only when something visible changes.
- [ ] `src/appmeta/manifest.json` has a valid `id`, `name` and semver `version`, and `api_version` is no higher than needed.
