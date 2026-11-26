import assert from "node:assert/strict";
import { test } from "node:test";
import type { DisplayElement } from "../shared/device.ts";
import { formatDelta, frame, type View } from "../src/view.ts";

const BASE: View = {
  site: "lichess",
  username: "Someone",
  control: "blitz",
  status: "ok",
  perf: { rating: 1847, provisional: false, games: 120 },
  shown: 1847,
  delta: 8,
  counting: false,
};

function byId(elements: DisplayElement[], id: string) {
  return elements.find((element) => element.id === id);
}

function textOf(elements: DisplayElement[], id: string): string | undefined {
  const element = byId(elements, id);
  return element?.type === "text" ? element.text : undefined;
}

const VIEWS: View[] = [
  BASE,
  { ...BASE, status: "loading", perf: undefined, shown: undefined, delta: undefined },
  { ...BASE, status: "unknown", perf: undefined, shown: undefined },
  { ...BASE, status: "invalid", perf: undefined, shown: undefined },
  { ...BASE, status: "offline" },
  { ...BASE, status: "offline", perf: undefined, shown: undefined },
  { ...BASE, perf: undefined, shown: undefined },
  { ...BASE, counting: true, shown: 1843 },
  { ...BASE, site: "chesscom", perf: { rating: 2239, provisional: false, best: 2464, record: { win: 73, draw: 4, loss: 11 } } },
];

test("every element has a unique id, ASCII text and stays on its display", () => {
  for (const view of VIEWS) {
    const elements = frame(view);
    const ids = elements.map((element) => element.id);
    assert.equal(new Set(ids).size, ids.length, `duplicate id in ${view.status}`);

    for (const element of elements) {
      if (element.type === "text") assert.match(element.text, /^[\x20-\x7e]+$/, element.id);
      if (element.display === "front") assert.ok(element.x >= 0 && element.x < 72 && element.y >= 0 && element.y < 16, element.id);
      // The system draws its status icons in a column on the right edge of the back.
      else assert.ok(element.x >= 0 && element.x <= 144 && element.y >= 0 && element.y < 80, element.id);
    }
  }
});

test("the front shows the rating, its time control and the last change", () => {
  const elements = frame(BASE);
  assert.equal(textOf(elements, "rating"), "1847");
  assert.equal(textOf(elements, "label"), "BLITZ");
  assert.equal(textOf(elements, "delta"), "+8");
  assert.equal(textOf(frame({ ...BASE, perf: { ...BASE.perf!, provisional: true } }), "rating"), "1847?");
});

test("a word takes the place of a missing rating", () => {
  assert.equal(textOf(frame(VIEWS[1]!), "rating"), "....");
  assert.equal(textOf(frame(VIEWS[2]!), "rating"), "NO USER");
  assert.equal(textOf(frame(VIEWS[5]!), "rating"), "OFFLINE");
  assert.equal(byId(frame(VIEWS[2]!), "label"), undefined, "no room for the label next to a word");
  assert.equal(textOf(frame(VIEWS[6]!), "rating"), "----");
});

test("a count step only changes the front's rating", () => {
  const before = frame({ ...BASE, counting: true, shown: 1840 });
  const after = frame({ ...BASE, counting: true, shown: 1841 });
  const changed = after.filter((element, i) => JSON.stringify(element) !== JSON.stringify(before[i]));
  assert.deepEqual(changed.map((element) => element.id), ["rating"]);
});

test("the back says what is wrong, in place of the record", () => {
  assert.equal(textOf(frame(BASE), "b_details"), "120 games");
  assert.equal(textOf(frame(VIEWS[8]!), "b_details"), "Best 2464   73W 4D 11L");
  assert.equal(textOf(frame(VIEWS[4]!), "b_status"), "No connection, trying again soon");
  assert.equal(byId(frame(VIEWS[4]!), "b_details"), undefined);
  assert.equal(textOf(frame(VIEWS[2]!), "b_status"), "No such user on Lichess");
});

test("changes read +8, -12, and nothing for none", () => {
  assert.equal(formatDelta(8), "+8");
  assert.equal(formatDelta(-12), "-12");
  assert.equal(formatDelta(0), "");
  assert.equal(formatDelta(undefined), "");
});
