import { test } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import { newDb } from 'pg-mem';
import { addPush } from '../push.js';

test('wicket push: valid subscriptions only, throttled, dead ones removed', async () => {
  const { Pool } = newDb().adapters.createPg();
  const db = new Pool();
  const app = express();
  app.use(express.json());
  const sent = [];
  let gone = false;
  const notify = await addPush(app, db, () => (req, res, next) => next(), async (sub, body) => {
    if (gone) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push(JSON.parse(body));
  });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const add = (endpoint) => fetch(`http://localhost:${server.address().port}/api/push/subscribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: { endpoint, keys: { p256dh: 'k', auth: 'a' } } }),
  }).then((r) => r.status);

  assert.strictEqual(await add('http://localhost/x'), 400);
  assert.strictEqual(await add('https://evil.example.com/x'), 400);
  assert.strictEqual(await add('https://fcm.googleapis.com/fcm/send/abc'), 201);

  const wicket = { result: 'W', batter: 'Dev', battingTeam: 'Hawks', runs: 10, wickets: 1, overs: '1.2' };
  await notify({ ...wicket, result: '4' }, 1000000);
  await notify(wicket, 1000000);
  await notify(wicket, 1000500); // too soon
  assert.strictEqual(sent.length, 1);
  gone = true;
  await notify(wicket, 2000000);
  assert.strictEqual((await db.query('SELECT * FROM subscriptions')).rows.length, 0);
  server.close();
});
