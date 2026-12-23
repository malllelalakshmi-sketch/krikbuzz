import { test } from 'node:test';
import assert from 'node:assert';
import { newDb } from 'pg-mem';
import { createApp } from '../app.js';

test('required API contract', async () => {
  delete process.env.GEMINI_API_KEY;
  process.env.ADMIN_EMAIL = 'admin@test.com';
  process.env.ADMIN_PASSWORD = 'admin-pass';
  const { Pool } = newDb().adapters.createPg();
  const { server, playBall } = await createApp(new Pool());
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, body, token) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  assert.deepStrictEqual((await call('/api/health')).body, { status: 'ok' });
  const fan = (await call('/api/auth/signup', { email: 'a@b.com', password: 'secret1', name: 'A' })).body;
  assert.strictEqual(fan.user.role, 'fan');
  assert.ok((await call('/api/auth/login', { email: 'a@b.com', password: 'secret1' })).body.token);

  await playBall();
  await playBall();
  assert.strictEqual((await call('/api/matches')).body.matches[0].id, 'demo');
  assert.deepStrictEqual((await call('/api/matches/demo/balls?since=1')).body.balls.map((b) => b.seq), [2]);

  const open = (await call('/api/matches')).body.matches[0].openPrediction;
  const guess = { ...open, bucket: '6-10' };
  assert.strictEqual((await call('/api/matches/demo/predictions', guess, fan.token)).status, 201);
  assert.strictEqual((await call('/api/matches/demo/predictions', guess, fan.token)).status, 409);
  assert.strictEqual((await call('/api/matches/demo/predictions', { ...guess, over: 1 }, fan.token)).status, 409);
  assert.strictEqual((await call('/api/matches/demo/leaderboard')).status, 200);

  assert.strictEqual((await call('/api/matches/demo/chat', { text: 'you idiot' }, fan.token)).status, 422);
  assert.strictEqual((await call('/api/matches/demo/chat', { text: 'great match' }, fan.token)).status, 200);
  assert.ok((await call('/api/matches/demo/ask', { question: 'who is the top scorer?' }, fan.token)).body.answer);

  assert.strictEqual((await call('/api/matches/demo/simulate', {}, fan.token)).status, 403);
  const admin = (await call('/api/auth/login', { email: 'admin@test.com', password: 'admin-pass' })).body;
  assert.strictEqual((await call('/api/matches/demo/simulate', {}, admin.token)).status, 200);
  server.close();
});
