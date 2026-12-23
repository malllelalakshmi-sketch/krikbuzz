// Web push: tells subscribed fans when a wicket falls, even if the site is closed
import webpush from 'web-push';

// Only real browser push services, so nobody can make our server call other addresses
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const safe = (endpoint) => {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && HOSTS.test(u.hostname); } catch { return false; }
};

export async function addPush(app, db, auth, send = (sub, body, options) => webpush.sendNotification(sub, body, options)) {
  await db.query('CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
  await db.query('CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, data JSONB NOT NULL)');

  // The keys are made once and kept in the database, so every server copy uses the same pair
  const made = webpush.generateVAPIDKeys();
  await db.query("INSERT INTO settings (name, value) VALUES ('vapid', $1) ON CONFLICT (name) DO NOTHING", [JSON.stringify(made)]);
  const keys = JSON.parse((await db.query("SELECT value FROM settings WHERE name = 'vapid'")).rows[0].value);
  const vapidDetails = { subject: 'https://krikbuzz-pxpv.onrender.com', ...keys };

  app.get('/api/push/key', (req, res) => res.json({ key: keys.publicKey }));

  app.post('/api/push/subscribe', auth(), async (req, res) => {
    const { endpoint, keys: k } = req.body?.subscription ?? {};
    if (!safe(endpoint) || typeof k?.p256dh !== 'string' || typeof k?.auth !== 'string')
      return res.status(400).json({ error: 'Bad subscription' });
    await db.query('DELETE FROM subscriptions WHERE endpoint = $1', [endpoint]);
    await db.query('INSERT INTO subscriptions (endpoint, data) VALUES ($1, $2)', [endpoint, { endpoint, keys: { p256dh: k.p256dh, auth: k.auth } }]);
    res.status(201).json({ ok: true });
  });

  app.post('/api/push/unsubscribe', auth(), async (req, res) => {
    await db.query('DELETE FROM subscriptions WHERE endpoint = $1', [String(req.body?.endpoint)]);
    res.json({ ok: true });
  });

  let last = 0;
  return async function notify(ball, now = Date.now()) {
    if (ball.result !== 'W' || now - last < 120000) return; // at most one every 2 minutes
    last = now;
    const body = JSON.stringify({ title: 'WICKET! ' + ball.battingTeam, body: `${ball.batter} is out. ${ball.runs}/${ball.wickets} in ${ball.overs} overs` });
    const { rows } = await db.query('SELECT data FROM subscriptions');
    await Promise.allSettled(rows.map(async ({ data }) => {
      try { await send(data, body, { vapidDetails, TTL: 120, timeout: 10000 }); } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) await db.query('DELETE FROM subscriptions WHERE endpoint = $1', [data.endpoint]);
        else console.error('Push:', err.statusCode || err.message);
      }
    }));
  };
}
