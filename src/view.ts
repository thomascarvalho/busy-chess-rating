// What both displays show for a given state. Pure: builds elements, sends nothing.

import type { Align, DeviceFont, DisplayElement, ImageElement, TextElement } from "@shared/device";
import { SITE_NAME, type Control, type Perf, type Site } from "./sources.ts";

/** Why there is no fresh rating to show, if there is none. */
export type Status =
  /** Nothing asked yet, or the first answer is still on its way. */
  | "loading"
  /** Fresh from the site. */
  | "ok"
  /** The site has no such user. */
  | "unknown"
  /** The username in the settings cannot be one. */
  | "invalid"
  /** The last request failed; what is shown, if anything, is from an earlier one. */
  | "offline";

export interface View {
  site: Site;
  username: string;
  control: Control;
  status: Status;
  /** The rating at `control`, fresh or from the last answer; undefined when there is none. */
  perf: Perf | undefined;
  /** The rating on screen right now: it counts towards `perf.rating` after a change. */
  shown: number | undefined;
  /** How the rating moved last time, if it has moved while watched. */
  delta: number | undefined;
  /** Whether the rating is still counting towards its new value. */
  counting: boolean;
  /** The username on the front's top line. */
  showName: boolean;
  /** The site on the front's top line. */
  showSite: boolean;
}

export const COLORS = {
  plain: "#FFFFFFFF",
  /** Text that carries no state: the time control, and a rating that may be out of date. */
  dim: "#FFFFFF80",
  up: "#40FF70FF",
  down: "#FF4040FF",
  /** A problem worth reading: no such user, no network. */
  warn: "#FFB000FF",
} as const;

const BACK_BRIGHT = "#FFFFFFFF";
const BACK_DIM = "#FFFFFF90";

const CONTROL_NAME: Record<Control, string> = {
  bullet: "BULLET",
  blitz: "BLITZ",
  rapid: "RAPID",
  classical: "CLASSICAL",
  daily: "DAILY",
};

// --- The LED front, 72×16

const FRONT = { width: 72, left: 1, right: 71 };
const KNIGHT = { path: "appmeta/icon_front_8x8.png", x: 1 };
const RATING_X = 12;

/** One line: the knight and the rating centred, the time control above the change on the right. */
const SINGLE = { knightY: 4, ratingY: 8, labelY: 4, deltaY: 11 };
/** Two lines: the username and the site on top, the rating and the change under them. */
const DOUBLE = { topY: 2, knightY: 8, ratingY: 11 };

/**
 * How wide each character is in the `tiny` font, in pixels, measured on the bar (firmware 1.4.1).
 * Every character is followed by one blank column. Characters a username cannot hold are not listed.
 */
const TINY_WIDTHS: Record<string, number> = {
  ...Object.fromEntries([..."ABCDEFGHIJLPRSTXabcdehknopqstuvxyz0123456789_-"].map((ch) => [ch, 3])),
  ...Object.fromEntries([..."KNOQUZ"].map((ch) => [ch, 4])),
  ...Object.fromEntries([..."MVWYmw"].map((ch) => [ch, 5])),
  f: 2,
  g: 2,
  r: 2,
  i: 1,
  j: 1,
  l: 1,
  ".": 1,
};
/** For a character missing from the table: as wide as the widest. */
const TINY_WIDEST = 5;

/** Space kept between the username and what sits to its right. */
const TOP_GAP = 4;

/** How many pixels `value` takes in the `tiny` font. */
export function tinyWidth(value: string): number {
  if (value === "") return 0;
  let width = -1;
  for (const ch of value) width += (TINY_WIDTHS[ch] ?? TINY_WIDEST) + 1;
  return width;
}

// --- The greyscale back, 160×80; the system keeps its status icons in a column on the right edge

const BACK = { left: 4, right: 144 };
const BACK_KNIGHT = { path: "appmeta/icon_back_11x11.png", x: 4, y: 3 };
const BACK_ROW = { name: 5, control: 22, rating: 44, details: 58, help: 70 };
const BACK_NAME_X = 20;

function text(
  display: "front" | "back",
  id: string,
  value: string,
  font: DeviceFont,
  color: string,
  x: number,
  y: number,
  align: Align,
): TextElement {
  return { type: "text", id, text: value, font, color, x, y, align, display };
}

function picture(display: "front" | "back", id: string, path: string, x: number, y: number): ImageElement {
  return { type: "image", id, path, x, y, display };
}

/** "+8", "-12"; nothing for no change. */
export function formatDelta(delta: number | undefined): string {
  if (delta === undefined || delta === 0) return "";
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function trendColor(delta: number | undefined): string {
  if (delta === undefined || delta === 0) return COLORS.dim;
  return delta > 0 ? COLORS.up : COLORS.down;
}

/** The big line on the front: a rating, or a word saying why there is none. */
function headline(view: View): { value: string; color: string } {
  if (view.status === "invalid" || view.status === "unknown") return { value: "NO USER", color: COLORS.warn };

  if (view.perf === undefined || view.shown === undefined) {
    if (view.status === "loading") return { value: "....", color: COLORS.dim };
    if (view.status === "offline") return { value: "OFFLINE", color: COLORS.warn };
    return { value: "----", color: COLORS.dim };
  }

  const value = `${view.shown}${view.perf.provisional ? "?" : ""}`;
  if (view.counting) return { value, color: trendColor(view.delta) };
  // Out of date: still worth showing, but not as if it were fresh.
  return { value, color: view.status === "offline" ? COLORS.dim : COLORS.plain };
}

/** Cuts `name` to fit in `room` pixels of the `tiny` font, marking the cut with "..". */
export function fit(name: string, room: number): string {
  if (tinyWidth(name) <= room) return name;

  for (let length = name.length - 1; length > 0; length--) {
    const cut = `${name.slice(0, length)}..`;
    if (tinyWidth(cut) <= room) return cut;
  }
  return "";
}

function front(view: View): DisplayElement[] {
  return view.showName || view.showSite ? frontDouble(view) : frontSingle(view);
}

function frontSingle(view: View): DisplayElement[] {
  const line = headline(view);
  const elements: DisplayElement[] = [
    picture("front", "knight", KNIGHT.path, KNIGHT.x, SINGLE.knightY),
    text("front", "rating", line.value, "bold", line.color, RATING_X, SINGLE.ratingY, "mid_left"),
  ];

  // The words that replace a rating take the whole width; a rating leaves room for its label and its change.
  if (line.value.length <= 5) {
    const delta = formatDelta(view.perf === undefined ? undefined : view.delta);
    // Alone, the label sits on the middle line; with a change under it, both share the height.
    const labelY = delta === "" ? SINGLE.ratingY : SINGLE.labelY;
    elements.push(text("front", "label", CONTROL_NAME[view.control], "tiny", COLORS.dim, FRONT.right, labelY, "mid_right"));

    if (delta !== "") {
      elements.push(text("front", "delta", delta, "small", trendColor(view.delta), FRONT.right, SINGLE.deltaY, "mid_right"));
    }
  }

  return elements;
}

/**
 * The top line has the username on the left and, on the right, the site, or the time control when
 * the site is hidden. The bottom line has the rating and, on the right, its change, or the time
 * control when the site took its place on top and there is no change to show.
 */
function frontDouble(view: View): DisplayElement[] {
  const line = headline(view);
  const label = CONTROL_NAME[view.control];
  const topRight = view.showSite ? SITE_NAME[view.site] : label;

  const elements: DisplayElement[] = [
    picture("front", "knight", KNIGHT.path, KNIGHT.x, DOUBLE.knightY),
    text("front", "rating", line.value, "bold", line.color, RATING_X, DOUBLE.ratingY, "mid_left"),
    text("front", "top_right", topRight, "tiny", COLORS.dim, FRONT.right, DOUBLE.topY, "mid_right"),
  ];

  if (view.showName) {
    const room = FRONT.right - FRONT.left - tinyWidth(topRight) - TOP_GAP;
    const name = fit(view.username, room);
    if (name !== "") elements.push(text("front", "name", name, "tiny", COLORS.plain, FRONT.left, DOUBLE.topY, "mid_left"));
  }

  if (line.value.length <= 5) {
    const delta = formatDelta(view.perf === undefined ? undefined : view.delta);
    if (delta !== "") {
      elements.push(text("front", "delta", delta, "small", trendColor(view.delta), FRONT.right, DOUBLE.ratingY, "mid_right"));
    } else if (view.showSite) {
      elements.push(text("front", "label", label, "tiny", COLORS.dim, FRONT.right, DOUBLE.ratingY, "mid_right"));
    }
  }

  return elements;
}

/** The line under the rating on the back: whatever the site told about this time control. */
function details(perf: Perf): string {
  const parts: string[] = [];
  if (perf.best !== undefined) parts.push(`Best ${perf.best}`);
  if (perf.record !== undefined) parts.push(`${perf.record.win}W ${perf.record.draw}D ${perf.record.loss}L`);
  else if (perf.games !== undefined) parts.push(`${perf.games} games`);
  return parts.join("   ");
}

function statusLine(view: View): string | undefined {
  switch (view.status) {
    case "invalid":
      return "Check the username in the settings";
    case "unknown":
      return `No such user on ${view.site === "lichess" ? "Lichess" : "Chess.com"}`;
    case "offline":
      return "No connection, trying again soon";
    case "loading":
      return view.perf === undefined ? "Fetching the ratings..." : undefined;
    case "ok":
      return view.perf === undefined ? "No rated game at this time control" : undefined;
  }
}

function back(view: View): DisplayElement[] {
  const elements: DisplayElement[] = [
    picture("back", "b_knight", BACK_KNIGHT.path, BACK_KNIGHT.x, BACK_KNIGHT.y),
    text("back", "b_name", view.username, "small", BACK_BRIGHT, BACK_NAME_X, BACK_ROW.name, "mid_left"),
    text("back", "b_site", SITE_NAME[view.site], "tiny", BACK_DIM, BACK.right, BACK_ROW.name, "mid_right"),
    text("back", "b_control", CONTROL_NAME[view.control], "bold", BACK_DIM, BACK.left, BACK_ROW.control, "mid_left"),
  ];

  // The back shows the new rating at once: only the front counts towards it, so each step is one element.
  if (view.perf !== undefined) {
    const value = `${view.perf.rating}${view.perf.provisional ? "?" : ""}`;
    elements.push(text("back", "b_rating", value, "extra_large", BACK_BRIGHT, BACK.left, BACK_ROW.rating, "mid_left"));

    const delta = formatDelta(view.delta);
    if (delta !== "") elements.push(text("back", "b_delta", delta, "extra_large", BACK_DIM, BACK.right, BACK_ROW.rating, "mid_right"));

    const line = details(view.perf);
    if (line !== "") elements.push(text("back", "b_details", line, "small", BACK_DIM, BACK.left, BACK_ROW.details, "mid_left"));
  }

  const status = statusLine(view);
  if (status !== undefined) {
    elements.push(text("back", "b_status", status, "small", BACK_BRIGHT, BACK.left, BACK_ROW.details, "mid_left"));
    // The status takes the details' line: a stale rating keeps its number, not its record.
    const at = elements.findIndex((element) => element.id === "b_details");
    if (at >= 0) elements.splice(at, 1);
  }

  elements.push(text("back", "b_help", "Wheel: time control   Button: refresh", "tiny", BACK_DIM, BACK.left, BACK_ROW.help, "mid_left"));

  return elements;
}

/** Everything on both displays. */
export function frame(view: View): DisplayElement[] {
  return [...front(view), ...back(view)];
}

