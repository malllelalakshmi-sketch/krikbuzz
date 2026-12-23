import crypto from 'node:crypto';
import express from 'express';

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

export async function gemini(prompt) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error('GEMINI_API_KEY is missing');
  let problem;
  for (const model of MODELS) {
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (text) return text;
      problem = res.status + ' ' + (data.error?.message || 'empty reply');
    } catch (err) { problem = err.message; }
  }
  throw new Error(problem);
}

// every number comes from our own data, never from the AI
function facts(balls) {
  const last = balls.at(-1);
  if (!last) return 'No balls bowled yet.';
  const inn = balls.filter((b) => b.innings === last.innings);
  const count = (r) => inn.filter((b) => b.result === r).length;
  const [over, part] = last.overs.split('.').map(Number);
  const legal = over * 6 + part;
  return 'Demo T20 match, Hyderabad Hawks batting against Mumbai Mariners. Score ' + last.runs + '/' + last.wickets +
    ' after ' + last.overs + ' of 20 overs. Run rate ' + (legal ? (last.runs * 6 / legal).toFixed(2) : '0') +
    '. Fours ' + count(4) + ', sixes ' + count(6) + ', wides ' + count('Wd') +
    '. Last 6 deliveries, oldest first: ' + inn.slice(-6).map((b) => b.result).join(' ') + ' (W = wicket, Wd = wide).';
}

export function userId(req) {
  const [data, sig] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!data || !sig) return null;
  const secret = process.env.AUTH_SECRET || process.env.DATABASE_URL;
  const good = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  if (sig !== good) return null;
  const user = JSON.parse(Buffer.from(data, 'base64url'));
  return user.exp > Date.now() ? user.id : null;
}

export function addAI(app, balls, wss) {
  const commentary = [];
  const asked = new Map();
  let lastSeq = 0, lastTime = 0;

  // only big moments, at most one per 90 seconds, to stay inside the free limit
  setInterval(async () => {
    const ball = balls.at(-1);
    if (!ball || ball.seq === lastSeq || !wss.clients.size) return;
    if (!['W', 6, 4].includes(ball.result) || Date.now() - lastTime < 90000) return;
    lastSeq = ball.seq; lastTime = Date.now();
    try {
      const text = await gemini('Write one short cricket commentary sentence. What just happened: the Hyderabad Hawks batter ' +
        (ball.result === 'W' ? 'got OUT, a success for the Mumbai Mariners bowler' : 'hit a ' + (ball.result === 6 ? 'SIX' : 'FOUR') + ', a success for Hyderabad Hawks') +
        '. Invent no player names or numbers. Match facts: ' + facts(balls));
      commentary.unshift({ seq: ball.seq, overs: ball.overs, text });
      commentary.splice(5);
    } catch (err) { console.error('AI commentary:', err.message); }
  }, 2000);

  app.get('/api/commentary', (req, res) => res.json({ commentary }));

  app.post('/api/ask', express.json(), async (req, res) => {
    const id = userId(req);
    if (!id) return res.status(401).json({ error: 'Log out and log in again' });
    const question = String(req.body?.question || '').trim().slice(0, 200);
    if (!question) return res.status(400).json({ error: 'Type a question' });
    if (Date.now() - (asked.get(id) || 0) < 10000) return res.status(429).json({ error: 'Wait 10 seconds' });
    asked.set(id, Date.now());
    try {
      res.json({ answer: await gemini('Answer a cricket fan in at most 2 sentences using ONLY the match facts. ' +
        'If the facts do not contain the answer, say you cannot tell from the match data. Facts: ' + facts(balls) +
        ' Question: ' + question) });
    } catch (err) {
      console.error('AI ask:', err.message);
      res.status(503).json({ error: 'AI is busy. Try again in a minute.' });
    }
  });
}
