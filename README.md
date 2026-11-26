# Chess Rating

Your Chess.com or Lichess rating on the BUSY Bar, in big digits. After every rated game, the bar counts to your new rating in green or red and plays a jingle.

The app runs entirely on the bar (on-device JavaScript, written in TypeScript). It reads your public profile straight from the site every three minutes: no account, no API key, no computer.

App id: `com.thomascarvalho.chessrating`. It needs a bar with HTTP API 27.12.0 or later, was developed and tested on firmware 1.4.1 (HTTP API 27.15.0), and tested again on firmware 1.5.1 (HTTP API 27.16.0).

![The front display after a win and after a loss, with a provisional Lichess rating and with the site shown, and the back display after a win and after a loss](docs/screens.svg)

These are screen captures taken from the bar, redrawn as LED dots for the front and as pixels for the back. The captures themselves, at the bar's native resolution, are in [`screenshots/`](screenshots/).

## Getting started

1. [Install the app](#installation) on your bar.
2. Open the bar's web interface at its address (`http://10.0.4.20` over USB), find Chess Rating among the apps, and enter your **Username**. Pick the **Site** too if you play on Lichess. The username can only be typed there: the bar's own Setup menu shows *Set up via http://…* for it.
3. Launch Chess Rating from the bar's Apps menu. Your rating shows up within a few seconds.

Until you set a username, the app shows the Chess.com blitz rating of `hikaru`, Hikaru Nakamura's account.

## What it shows

### Front

- **Top line:** your username, and the time control on the right. A username too long for the line is cut with `..`.
- **Bottom line:** a knight, your rating at that time control, and how it moved after your last game: `+8` in green, `-12` in red.
- **After a game:** when a rating moves, the app switches to that time control, counts from the old rating to the new one in green or red, and plays a jingle, rising for a win, falling for a loss. The change stays on screen until the next game.
- **Optional site:** with *Show site* on, the site takes the time control's place on top, and the time control moves next to the rating when there is no change to show.
- **No top line:** with *Show username* and *Show site* both off, the rating takes the whole height, with the time control above its change.

### Back

Your username and the site, the time control, the rating and its last change, then what the site says about that time control: best rating and wins, draws and losses on Chess.com, number of games on Lichess. The last line recalls the controls.

### What the marks mean

- **`?` after a rating:** Lichess considers it provisional, because there are too few games behind it or it has not been played for a while. Lichess shows it with the same `?` on its own site.
- **`NO USER`:** the site has no such user, or the username cannot be one. The back says which.
- **`OFFLINE`:** the last request failed. The app keeps the last rating on screen, dimmed, and tries again, less and less often.
- **`....`:** the first answer is on its way.

## Controls

| Key | Action |
| --- | --- |
| Wheel | next or previous time control, among the ones you have played |
| Big button or OK | refresh now, at most once every 10 seconds |
| Back | quit |

## Settings

The site, the time control and the switches can be changed on the bar (Apps, Chess Rating, Setup) or in its web interface; the username only in the web interface. The app reads its settings when it starts: restart it after a change.

| Setting | Values | Default | Purpose |
| --- | --- | --- | --- |
| Site | Chess.com, Lichess | Chess.com | where you play |
| Username | your username on that site | `hikaru` | letters, digits, `_` and `-` |
| Time control | Bullet, Blitz, Rapid, Classical, Daily | Blitz | the rating shown first; Chess.com has no Classical |
| Show username | on/off | on | the username on the front's top line |
| Show site | on/off | off | the site on the front's top line, in place of the time control |
| Sound | on/off | on | the jingles after a rated game |

The change after a game is worked out on the bar, from the last rating it saw: the first time the app sees an account, there is no change to show yet. It remembers the ratings between launches, for one account at a time.

## Data

The app calls two public endpoints, with nothing but the username in them:

- `https://lichess.org/api/user/<username>`
- `https://api.chess.com/pub/player/<username>/stats`

It asks once at launch, then every three minutes, one request at a time. Lichess updates a rating right after the game. Chess.com caches these statistics on its side, so a new rating can take a while to show up there.

## Installation

### From a release

No build needed. Download `com.thomascarvalho.chessrating-<version>.tgz` from the [latest release](https://github.com/thomascarvalho/busy-chess-rating/releases/latest), then send it to the bar connected over USB, either way:

With the official CLI (needs Node 20 or later):

```sh
npx -p @busy-app/cli busy-cli app install com.thomascarvalho.chessrating-0.1.1.tgz
```

Or with nothing but curl, in two requests; the second takes the `install_key` the first one answers with:

```sh
curl -X POST 'http://10.0.4.20/api/apps/stage' --data-binary '@com.thomascarvalho.chessrating-0.1.1.tgz'
curl -X POST 'http://10.0.4.20/api/apps/install?install_key=<install_key>'
```

The app then shows up in the bar's Apps menu.

Over Wi-Fi, HTTP API access must be enabled in the bar's web interface (Network, then HTTP API). Add `--addr <host>` to the CLI command, plus `--password <password>` if password protection is on. With curl, use the bar's address instead of `10.0.4.20` and send the password in an `X-API-Token` header.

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
pnpm screens        # redraws docs/screens.svg from the captures in screenshots/
pnpm app:stop       # quits the app on the bar
pnpm app:uninstall  # removes it (settings are kept)
```

| File | Role |
| --- | --- |
| `src/sources.ts` | the two sites: URLs, and reading their answers. Pure, no I/O |
| `src/memory.ts` | the last ratings seen and how they moved, kept in `localStorage` |
| `src/count.ts` | the count from the old rating to the new one |
| `src/poll.ts` | when to ask the site again, and the backoff after failures |
| `src/view.ts` | state → elements for both displays, including the width of each character of the `tiny` font |
| `src/painter.ts` | sends the bar only the elements that changed, one request at a time |
| `src/input.ts` | bar keys → actions |
| `src/settings.ts` | settings |
| `src/main.ts` | wiring: requests, timers, sounds, cleanup on exit |
| `shared/device.ts` | HTTP client for the bar |
| `tools/` | scripts that generate the sounds, the icons and `docs/screens.svg` |
| `test/` | unit tests for everything above except `main.ts` and `device.ts` |

A tag that matches the version in `src/appmeta/manifest.json` (`0.1.1`) builds the package and attaches it to a GitHub release.

## License

[MIT](LICENSE)
