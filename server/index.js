import { addChat } from './chat.js';
import { addAI } from './ai.js';
import { addAuth } from './auth.js';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { exec } from 'node:child_process';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import pg from 'pg';                         // database library

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch {} // .env chaduvu

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL?.trim() });
db.on('error', (err) => console.error('DB error:', err.message));

// table lekapothe create cheyi
await db.query('CREATE TABLE IF NOT EXISTS balls (seq INTEGER PRIMARY KEY, data JSONB NOT NULL)');

// paatha balls ni database nunchi tecchuko
const saved = await db.query('SELECT data FROM balls ORDER BY seq');
const balls = saved.rows.map((row) => row.data);
console.log(`Loaded ${balls.length} balls from database`);

// chivari ball nunchi score continue cheyi
const last = balls.at(-1);
let innings = last?.innings ?? 1;
let runs = last?.runs ?? 0;
let wickets = last?.wickets ?? 0;
let legal = 0;
if (last) {
  const [over, part] = last.overs.split('.').map(Number);
  legal = over * 6 + part;
}

const app = express();
await addAuth(app, db);
await addChat(app, db);
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
addAI(app, balls, wss);

async function nextBall() {
  let s = { innings, runs, wickets, legal };
  if (s.wickets === 10 || s.legal === 120) s = { innings: s.innings + 1, runs: 0, wickets: 0, legal: 0 };

  const outcomes = [0, 0, 1, 1, 1, 2, 4, 6, 'W', 'Wd'];
  const result = outcomes[Math.floor(Math.random() * outcomes.length)];

  if (result === 'W') { s.wickets++; s.legal++; }
  else if (result === 'Wd') { s.runs++; }
  else { s.runs += result; s.legal++; }

  const ball = {
    type: 'ball',
    seq: (balls.at(-1)?.seq ?? 0) + 1,
    innings: s.innings,
    result,
    runs: s.runs,
    wickets: s.wickets,
    overs: `${Math.floor(s.legal / 6)}.${s.legal % 6}`,
  };

  await db.query('INSERT INTO balls (seq, data) VALUES ($1, $2)', [ball.seq, ball]); // mundu save

  ({ innings, runs, wickets, legal } = s);
  balls.push(ball);

  for (const client of wss.clients) {        // taruvata andariki pampu
    if (client.readyState === 1) client.send(JSON.stringify(ball));
  }
}

const ballsAfter = (since) => balls.filter((b) => b.seq > since); // missed balls

wss.on('connection', (socket, req) => {
  const since = Number(new URL(req.url, 'http://localhost').searchParams.get('since')) || 0;
  for (const ball of ballsAfter(since)) socket.send(JSON.stringify(ball));
});

app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/matches/:id/balls', (req, res) =>
  res.json({ balls: ballsAfter(Number(req.query.since) || 0) })
);

async function loop() {                      // prati 2.5 sec ki ball
  try { await nextBall(); } catch (err) { console.error('Ball not saved:', err.message); }
  setTimeout(loop, 2500);
}
loop();

server.listen(process.env.PORT || 4000, () => {
  console.log('Server running: http://localhost:4000');
  if (process.platform === 'win32') exec('start "" http://localhost:4000'); // browser open
});