# Chess Rating

Your Chess.com or Lichess rating on the BUSY Bar, in big digits, with a jingle and a green or red count after every rated game.

The app runs entirely on the bar (on-device JavaScript, written in TypeScript). It asks the site for your public profile every three minutes, straight from the bar: no account, no API key, no computer.

App id: `com.thomascarvalho.chessrating`. It needs a bar with HTTP API 27.12.0 or later, and was developed and tested on firmware 1.4.1 (HTTP API 27.15.0).

| Front | Back |
| --- | --- |
| ![The front display after a won game: hikaru and BLITZ on top, the knight, 3450 and +8 in green under them](screenshots/gain-front.png) | ![The back display: the username, the site, the time control, the rating, the change, the best rating and the record](screenshots/gain-back.png) |

The captures are taken from the bar, at its native resolution.

## What it shows

- **Front:** your username on a small top line, with the time control on its right, then a knight, your rating at the chosen time control and how it moved after your last game: `+8` in green, `-12` in red, A username too long for the line is cut with `..`. The site can be shown on that line too, in place of the time control, which then moves next to the rating when there is no change to show. With the username and the site both hidden, the rating takes the whole height again, with the time control above its change. When a rating moves, the app switches to that time control, counts from the old rating to the new one and plays a jingle, rising for a win, falling for a loss.
- **Back:** your username and the site, the time control, the rating and its last change, and what the site says about it: best rating and wins, draws and losses on Chess.com, games played on Lichess.
- A `?` after a rating is Lichess saying it is provisional: Lichess adds it when the rating is not reliable yet, because of too few games or a long break, and shows it on its own site the same way.
- `NO USER` means the site has no such username, or it cannot be a username; the back says which. `OFFLINE` means the last request failed; the app keeps trying, less and less often, and keeps the last rating on screen, dimmed.

## Controls

| Key | Action |
| --- | --- |
| Wheel | next or previous time control (only the ones you have played) |
| Big button or OK | refresh now (at most once every 10 seconds) |
| Back | quit |

## Settings

Set them from the BUSY app; they are read when the app starts.

| Setting | Values | Default | |
| --- | --- | --- | --- |
| Site | Lichess, Chess.com | Lichess | |
| Username | your username on that site | `DrNykterstein` | |
| Time control | Bullet, Blitz, Rapid, Classical, Daily | Blitz | the one shown first; Chess.com has no Classical |
| Show username | on/off | on | on the front's top line |
| Show site | on/off | off | on the front's top line; when it is off, the time control takes its place |
| Sound | on/off | on | the jingles after a rated game |

The change after a game is worked out on the bar, from the last rating it saw: the first time the app sees an account, it has no change to show yet. It remembers the ratings between launches, for one account at a time.

## Data

The app only calls two public endpoints, with nothing but the username in them:

- `https://lichess.org/api/user/<username>`
- `https://api.chess.com/pub/player/<username>/stats`

Chess.com caches these statistics on its side, so a new rating can take a while to show up there; Lichess updates them right after the game.

## Installation

### From a release

No build needed. Download `com.thomascarvalho.chessrating-<version>.tgz` from the [latest release](https://github.com/thomascarvalho/busy-chess-rating/releases/latest), then send it to the bar connected over USB:

```sh
npx -p @busy-app/cli busy-cli app install com.thomascarvalho.chessrating-0.1.0.tgz
```

Over Wi-Fi, HTTP API access must be enabled in the bar's web interface (Network, then HTTP API). Add `--addr <host>` to the command, plus `--password <password>` if password protection is on.

### From source

Requires Node 24 (not Node 26), pnpm, and a BUSY Bar connected over USB or reachable over Wi-Fi.

```sh
pnpm install
pnpm build          # produces dist/com.thomascarvalho.chessrating.tgz
pnpm app:install    # uploads the package to the bar (USB, 10.0.4.20)
pnpm app:run        # launches the app
```

Over Wi-Fi, add `--addr <host>` (and `--password <password>` if password protection is enabled) to the `app:*` commands. Never pass `--addr` to `pnpm build`.

## Development

```sh
pnpm test           # unit tests, on Node, no bar needed
pnpm typecheck
pnpm sounds         # regenerates src/sounds/*.snd
pnpm icons          # regenerates the two app icons in src/appmeta/
pnpm app:stop       # quits the app on the bar
pnpm app:uninstall  # removes it (settings are kept)
```

| File | Role |
| --- | --- |
| `src/sources.ts` | the two sites: URLs, and reading their answers. Pure, no I/O |
| `src/memory.ts` | the last ratings seen, and how they moved; stored in `localStorage` |
| `src/count.ts` | the count from the old rating to the new one |
| `src/poll.ts` | when to ask the site again, and the backoff after failures |
| `src/view.ts` | state → elements for both displays |
| `src/painter.ts` | sends the bar only the elements that changed, one request at a time |
| `src/input.ts` | bar keys → actions |
| `src/settings.ts` | settings |
| `src/main.ts` | wiring: requests, timers, sounds, cleanup on exit |
| `shared/device.ts` | HTTP client for the bar |
| `tools/` | scripts that generate the sounds and the icons |
| `test/` | unit tests for everything above except `main.ts` and `device.ts` |

## License

[MIT](LICENSE)
