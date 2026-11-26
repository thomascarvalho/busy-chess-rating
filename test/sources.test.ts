import assert from "node:assert/strict";
import { test } from "node:test";
import { availableControls, profileUrl, readChessCom, readLichess, UnexpectedAnswer, validUsername } from "../src/sources.ts";

/** The shape of a real answer from lichess.org/api/user/{name}, cut down. */
const LICHESS = {
  id: "someone",
  username: "Someone",
  perfs: {
    ultraBullet: { games: 92, rating: 2406, rd: 239, prog: -7, prov: true },
    bullet: { games: 9585, rating: 3263, rd: 92, prog: 23 },
    blitz: { games: 614, rating: 3196, rd: 153, prog: 66, prov: true },
    rapid: { games: 0, rating: 2500, rd: 150, prog: 0, prov: true },
    correspondence: { games: 3, rating: 1720, rd: 200, prog: 0, prov: true },
    puzzle: { games: 40, rating: 2100, rd: 80, prog: 0 },
  },
  count: { all: 10000, win: 6000, draw: 1000, loss: 3000 },
};

/** The shape of a real answer from api.chess.com/pub/player/{name}/stats, cut down. */
const CHESSCOM = {
  chess_daily: { last: { rating: 2239, date: 1770563021, rd: 103 }, best: { rating: 2464, date: 1, game: "x" }, record: { win: 73, loss: 11, draw: 4 } },
  chess_blitz: { last: { rating: 3301, date: 1, rd: 40 }, best: { rating: 3401, date: 1, game: "x" }, record: { win: 9000, loss: 2000, draw: 1000 } },
  chess_bullet: { last: { rating: 3200, date: 1, rd: 40 }, record: { win: 1, loss: 2, draw: 3 } },
  fide: 2800,
  tactics: { highest: { rating: 3000, date: 1 } },
};

test("Lichess: the five time controls, without the ones never played and without variants", () => {
  const { perfs } = readLichess(LICHESS);

  assert.deepEqual(Object.keys(perfs).sort(), ["blitz", "bullet", "daily"]);
  assert.deepEqual(perfs.bullet, { rating: 3263, provisional: false, games: 9585 });
  assert.deepEqual(perfs.blitz, { rating: 3196, provisional: true, games: 614 });
  assert.equal(perfs.daily?.rating, 1720, "correspondence is the daily rating");
});

test("Lichess: a closed account has no ratings", () => {
  assert.deepEqual(readLichess({ id: "gone", username: "Gone", disabled: true }), { perfs: {} });
});

test("Chess.com: rating, best and record per time control; no classical there", () => {
  const { perfs } = readChessCom(CHESSCOM);

  assert.deepEqual(Object.keys(perfs).sort(), ["blitz", "bullet", "daily"]);
  assert.deepEqual(perfs.daily, { rating: 2239, provisional: false, best: 2464, record: { win: 73, draw: 4, loss: 11 }, games: 88 });
  assert.equal(perfs.bullet?.best, undefined);
});

test("an answer that is not an object is reported, a missing field is skipped", () => {
  assert.throws(() => readLichess("nope"), UnexpectedAnswer);
  assert.throws(() => readChessCom(null), UnexpectedAnswer);
  assert.deepEqual(readChessCom({ chess_blitz: { last: {} } }), { perfs: {} });
  assert.deepEqual(readLichess({ perfs: { blitz: { rating: "1500", games: 3 } } }), { perfs: {} });
});

test("URLs: Chess.com wants the name in lower case, both are escaped", () => {
  assert.equal(profileUrl("lichess", "DrNykterstein"), "https://lichess.org/api/user/DrNykterstein");
  assert.equal(profileUrl("chesscom", "Hikaru"), "https://api.chess.com/pub/player/hikaru/stats");
});

test("usernames: letters, digits, _ and -, 2 to 30 of them", () => {
  for (const name of ["ab", "Magnus_Carlsen", "a-b", "x".repeat(30)]) assert.ok(validUsername(name), name);
  for (const name of ["a", "", "two words", "x".repeat(31), "../api", "é"]) assert.ok(!validUsername(name), name);
});

test("the wheel goes through the controls played, or all of them when there are none", () => {
  assert.deepEqual(availableControls(readLichess(LICHESS)), ["bullet", "blitz", "daily"]);
  assert.deepEqual(availableControls({ perfs: {} }), ["bullet", "blitz", "rapid", "classical", "daily"]);
  assert.deepEqual(availableControls(undefined), ["bullet", "blitz", "rapid", "classical", "daily"]);
});
