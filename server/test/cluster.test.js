import { test } from 'node:test';
import assert from 'node:assert';
import { newDb } from 'pg-mem';
import { createApp } from '../app.js';

const url = process.env.TEST_REDIS_URL;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('two server copies share the feed through Redis', { skip: !url && 'set TEST_REDIS_URL to run' }, async () => {
  const { Pool } = newDb().adapters.createPg();
  const db = new Pool();
  const a = await createApp(db, url);
  // pg-mem cannot repeat CREATE TABLE, so the second copy skips it (real Postgres is fine with it)
  const b = await createApp({ query: (sql, args) => (sql.startsWith('CREATE TABLE') ? { rows: [] } : db.query(sql, args)) }, url);
  for (const app of [a, b]) await new Promise((r) => app.server.listen(0, r));
  assert.strictEqual([a, b].filter((x) => x.isLeader()).length, 1);

  const got = [];
  const socket = new WebSocket(`ws://localhost:${b.server.address().port}/ws?matchId=demo`);
  socket.onmessage = (e) => got.push(JSON.parse(e.data).seq);
  await new Promise((r) => { socket.onopen = r; });

  for (let i = 0; i < 3; i++) await a.playBall(); // bowled on copy A, watched on copy B
  await wait(300);
  assert.deepStrictEqual(got, [1, 2, 3]);
  assert.deepStrictEqual(b.balls.map((x) => x.seq), [1, 2, 3]);

  socket.close();
  for (const app of [a, b]) app.server.close();
});
