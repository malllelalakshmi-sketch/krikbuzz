import { fileURLToPath } from 'node:url';
import http from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';
import { TEAMS, nextBall, openSlot, inningsOver } from './game.js';
import { answer, commentate, templateLine, highlights } from './ai.js';
import { addAuth } from './auth.js';
import { addChat } from './chat.js';
import { addPredictions } from './predictions.js';
import { createCluster } from './cluster.js';
import { addPush } from './push.js';

const KEEP = 5000; // balls kept for replay; older ones are deleted so free storage and memory never fill up

export async function createApp(db, redisUrl = process.env.REDIS_URL?.trim()) {
  await db.query('CREATE TABLE IF NOT EXISTS balls (seq INTEGER PRIMARY KEY, data JSONB NOT NULL)');
  const newest = (await db.query('SELECT seq FROM balls ORDER BY seq DESC LIMIT 1')).rows[0]?.seq ?? 0;
  await db.query('DELETE FROM balls WHERE seq <= $1', [newest - KEEP]);
  const balls = (await db.query('SELECT data FROM balls ORDER BY seq')).rows.map((r) => r.data);
  const trim = () => { if (balls.length > KEEP + 500) balls.splice(0, balls.length - KEEP); };

  const app = express();
  app.use(express.json({ limit: '10kb' }));
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const sendLocal = (message) => {
    const json = JSON.stringify(message); // build once, send to everyone
    for (const client of wss.clients) if (client.readyState === 1) client.send(json);
  };
  const ballsAfter = (since) => {
    let i = balls.length;
    while (i > 0 && balls[i - 1].seq > since) i--;
    return balls.slice(i);
  };
  const inningsBalls = () => balls.filter((b) => b.batter && b.innings === balls.at(-1)?.innings);
  const lastSummary = () => {
    const done = balls.findLast((b) => b.batter && inningsOver(b));
    return done ? highlights(balls.filter((b) => b.innings === done.innings)) : null;
  };
  const matchInfo = () => {
    const last = balls.at(-1);
    return {
      id: 'demo', title: 'Demo T20 Match', status: 'live', teams: TEAMS.map((t) => t.name),
      battingTeam: last?.battingTeam, innings: last?.innings ?? 1,
      score: last ? { runs: last.runs, wickets: last.wickets, overs: last.overs } : null,
      openPrediction: openSlot(last),
    };
  };

  let visited = Date.now(); // last time someone used the match API

  // Messages from this copy and from other copies arrive here, one at a time, in order
  let inbox = Promise.resolve();
  async function receive(message) {
    if (message.type === 'ball' && message.seq > (balls.at(-1)?.seq ?? 0)) {
      if (message.seq > (balls.at(-1)?.seq ?? 0) + 1) { // we missed some: read them from the database
        const more = await db.query('SELECT data FROM balls WHERE seq > $1 AND seq < $2 ORDER BY seq', [balls.at(-1)?.seq ?? 0, message.seq]);
        for (const row of more.rows) { balls.push(row.data); sendLocal(row.data); }
      }
      balls.push(message);
      trim();
    }
    if (message.type === 'commentary') {
      const ball = balls.findLast((b) => b.seq === message.seq);
      if (ball) { ball.commentary = message.text; ball.ai = true; }
    }
    sendLocal(message);
  }
  const cluster = await createCluster(redisUrl, (message) => {
    inbox = inbox.then(() => receive(message)).catch((err) => console.error('Feed:', err.message));
  }, () => wss.clients.size > 0 || Date.now() - visited < 300000);
  const broadcast = cluster.publish;
  server.on('close', cluster.close);

  const auth = await addAuth(app, db);
  await addChat(app, db, auth, broadcast, cluster.limit);
  const settle = await addPredictions(app, db, auth, balls);
  const notify = await addPush(app, db, auth);

  async function bowl() {
    const ball = nextBall(balls.at(-1));
    ball.commentary = templateLine(ball); // instant line, AI replaces it later without delaying the feed
    try {
      await db.query('INSERT INTO balls (seq, data) VALUES ($1, $2)', [ball.seq, ball]); // save first
    } catch (err) {
      if (err.code === '23505') { // another copy of the server wrote first: catch up
        const more = await db.query('SELECT data FROM balls WHERE seq > $1 ORDER BY seq', [balls.at(-1)?.seq ?? 0]);
        balls.push(...more.rows.map((r) => r.data));
      }
      throw err;
    }
    balls.push(ball);
    trim();
    broadcast(ball);
    if (ball.seq % 500 === 0) await db.query('DELETE FROM balls WHERE seq <= $1', [ball.seq - KEEP]);
    notify(ball).catch((err) => console.error('Push:', err.message)); // never holds up the feed
    if (ball.overEnd) await settle(ball);
    return ball;
  }
  let queue = Promise.resolve(); // one ball at a time, even if admin and timer collide
  const playBall = () => {
    const result = queue.then(bowl);
    queue = result.catch(() => {});
    return result;
  };

  let done = balls.at(-1)?.seq ?? 0;
  let busy = false;
  async function writeCommentary() {
    if (busy || !cluster.isLeader() || !(await cluster.hasViewers())) return; // no viewers, no AI calls
    const fresh = ballsAfter(done).slice(-50); // one call covers many balls
    if (!fresh.length) return;
    busy = true;
    try {
      for (const line of await commentate(fresh)) {
        const ball = fresh.find((b) => b.seq === line.seq);
        if (!ball) continue;
        ball.commentary = line.text; ball.ai = true;
        await db.query('UPDATE balls SET data = $2 WHERE seq = $1', [ball.seq, ball]);
        broadcast({ type: 'commentary', seq: ball.seq, text: line.text });
      }
      done = fresh.at(-1).seq;
    } catch (err) { console.error('AI commentary:', err.message); }
    busy = false;
  }

  wss.on('connection', (socket, req) => {
    const since = new URL(req.url, 'http://x').searchParams.get('since');
    if (since !== null) for (const ball of ballsAfter(Number(since) || 0)) socket.send(JSON.stringify(ball));
    socket.on('error', () => {});
  });

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/matches', (req, res, next) => { visited = Date.now(); next(); });
  app.get('/api/matches', (req, res) => res.json({ matches: [matchInfo()] }));
  app.use('/api/matches/:id', (req, res, next) => (req.params.id === 'demo' ? next() : res.status(404).json({ error: 'Match not found' })));
  app.get('/api/matches/:id', (req, res) => res.json({ match: matchInfo(), balls: inningsBalls(), lastSeq: balls.at(-1)?.seq ?? 0, summary: lastSummary() }));
  app.get('/api/matches/:id/balls', (req, res) => res.json({ balls: ballsAfter(Number(req.query.since) || 0) }));

  app.post('/api/matches/:id/ask', auth(), async (req, res) => {
    const question = String(req.body?.question || '').trim().slice(0, 200);
    if (!question) return res.status(400).json({ error: 'Type a question' });
    if (!(await cluster.limit(`ask:${req.user.id}`, 5, 30000))) return res.status(429).json({ error: 'Please wait a few seconds' });
    res.json({ answer: await answer(question, balls) });
  });
  app.post('/api/matches/:id/simulate', auth('admin'), async (req, res) => res.json({ ball: await playBall() }));

  app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));
  app.use((err, req, res, next) => {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? 'Bad request' : 'Something went wrong' });
  });

  return { server, playBall, writeCommentary, balls, isLeader: cluster.isLeader, isActive: cluster.hasViewers };
}
