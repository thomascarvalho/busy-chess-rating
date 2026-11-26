import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNT_MS, countAt, counting } from "../src/count.ts";
import { nextPollMs, POLL_MS, RETRY_FIRST_MS, RETRY_MAX_MS } from "../src/poll.ts";

test("the count goes from the old rating to the new one, and stays there", () => {
  const count = { from: 1500, to: 1520, startedAt: 1000 };
  assert.equal(countAt(count, 1000), 1500);
  assert.equal(countAt(count, 1000 + COUNT_MS), 1520);
  assert.equal(countAt(count, 1000 + COUNT_MS * 3), 1520);

  let last = 1500;
  for (let t = 1000; t <= 1000 + COUNT_MS; t += 75) {
    const value = countAt(count, t);
    assert.ok(value >= last, "never goes back");
    last = value;
  }

  assert.equal(countAt({ from: 1500, to: 1488, startedAt: 0 }, COUNT_MS), 1488);
  assert.ok(counting(count, 1000 + COUNT_MS - 1));
  assert.ok(!counting(count, 1000 + COUNT_MS));
  assert.ok(!counting(undefined, 0));
});

test("polls every few minutes, and backs off after failures", () => {
  assert.equal(nextPollMs(0), POLL_MS);
  assert.equal(nextPollMs(1), RETRY_FIRST_MS);
  assert.equal(nextPollMs(2), RETRY_FIRST_MS * 2);
  assert.equal(nextPollMs(50), RETRY_MAX_MS);
  assert.ok(POLL_MS >= 60_000, "no faster than once a minute");
});
