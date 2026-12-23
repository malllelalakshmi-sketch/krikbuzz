import { test } from 'node:test';
import assert from 'node:assert';
import { bucketOf, pointsFor, nextBall, openSlot, OUTCOMES } from '../game.js';
import { grounded } from '../ai.js';
import { rateLimiter, allowed } from '../chat.js';

const pick = (result) => () => OUTCOMES.indexOf(result) / OUTCOMES.length;

test('prediction buckets and points', () => {
  assert.deepStrictEqual([0, 5, 6, 10, 11].map(bucketOf), ['0-5', '0-5', '6-10', '6-10', '11+']);
  assert.strictEqual(pointsFor('6-10', 8), 10);
  assert.strictEqual(pointsFor('11+', 8), 3);
  assert.strictEqual(pointsFor('0-5', 14), 0);
});

test('a wide adds a run but not a legal ball', () => {
  const ball = nextBall(null, pick('Wd'));
  assert.deepStrictEqual([ball.runs, ball.overs], [1, '0.0']);
});

test('six legal balls make one over and only the next over is open', () => {
  let ball = null;
  for (let i = 0; i < 6; i++) ball = nextBall(ball, pick(2));
  assert.deepStrictEqual([ball.overs, ball.overEnd, ball.seq], ['1.0', true, 6]);
  assert.deepStrictEqual(openSlot(ball), { innings: 1, over: 2 });
});

test('ten wickets end the innings and the next ball starts a new one', () => {
  let ball = null;
  for (let i = 0; i < 10; i++) ball = nextBall(ball, pick('W'));
  assert.strictEqual(ball.wickets, 10);
  assert.strictEqual(nextBall(ball, pick(0)).innings, 2);
});

test('AI replies with invented numbers are rejected', () => {
  assert.ok(grounded('Sai has 42 runs', 'Sai 42 (20 balls)'));
  assert.ok(!grounded('Sai has 57 runs', 'Sai 42 (20 balls)'));
});

test('chat allows 5 messages per 10 seconds and blocks abuse', async () => {
  const limit = rateLimiter(5, 10000);
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6].map((t) => limit('u', t)), [true, true, true, true, true, false]);
  assert.ok(limit('u', 20000));
  assert.strictEqual(await allowed('you idiot', async () => 'OK'), false);
  assert.strictEqual(await allowed('great shot', async () => 'OK'), true);
});
