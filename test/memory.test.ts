import assert from "node:assert/strict";
import { test } from "node:test";
import { accountKey, compare, Memory, type Store } from "../src/memory.ts";

class FakeStore implements Store {
  data = new Map<string, string>();
  writes = 0;
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.writes++;
    this.data.set(key, value);
  }
}

test("a rating seen for the first time has no change; one that moves has", () => {
  const first = compare({}, { perfs: { blitz: { rating: 1500, provisional: false } } });
  assert.deepEqual(first, { seen: { blitz: { rating: 1500 } }, moved: {} });

  const second = compare(first.seen, { perfs: { blitz: { rating: 1492, provisional: false } } });
  assert.deepEqual(second, { seen: { blitz: { rating: 1492, delta: -8 } }, moved: { blitz: -8 } });

  // Unchanged: the last change is kept, and nothing counts as moved.
  const third = compare(second.seen, { perfs: { blitz: { rating: 1492, provisional: false } } });
  assert.deepEqual(third, { seen: { blitz: { rating: 1492, delta: -8 } }, moved: {} });
});

test("a time control the site leaves out is not forgotten", () => {
  const { seen } = compare({ rapid: { rating: 1800, delta: 5 } }, { perfs: {} });
  assert.deepEqual(seen, { rapid: { rating: 1800, delta: 5 } });
});

test("the store is written only when something changed, and read back for the same account only", () => {
  const store = new FakeStore();
  const memory = new Memory(store);
  const account = accountKey("lichess", "Someone");
  assert.equal(account, "lichess:someone");

  assert.deepEqual(memory.load(account), { account, seen: {} });
  memory.save({ account, seen: { blitz: { rating: 1500 } } });
  memory.save({ account, seen: { blitz: { rating: 1500 } } });
  assert.equal(store.writes, 1);

  assert.deepEqual(new Memory(store).load(account), { account, seen: { blitz: { rating: 1500 } } });
  assert.deepEqual(new Memory(store).load("chesscom:someone"), { account: "chesscom:someone", seen: {} });

  const again = new Memory(store);
  again.load(account);
  again.save({ account, seen: { blitz: { rating: 1500 } } });
  assert.equal(store.writes, 1, "what was loaded counts as saved");
});

test("a broken store is ignored, and a failed write is reported", () => {
  const store = new FakeStore();
  store.data.set("state", "{not json");
  assert.deepEqual(new Memory(store).load("a"), { account: "a", seen: {} });

  const failing: Store = { getItem: () => null, setItem: () => { throw new Error("flash full"); } };
  assert.equal(new Memory(failing).save({ account: "a", seen: {} }), "flash full");
  assert.equal(new Memory(undefined).save({ account: "a", seen: {} }), undefined);
});
