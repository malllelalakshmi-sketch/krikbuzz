import crypto from 'node:crypto';
import express from 'express';

export async function addAuth(app, db) {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan')`);

  const secret = process.env.AUTH_SECRET || process.env.DATABASE_URL;
  const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex');

  const reply = (res, user) => {
    const data = Buffer.from(JSON.stringify({ id: user.id, exp: Date.now() + 7 * 864e5 })).toString('base64url');
    res.json({ token: data + '.' + sign(data), user: { name: user.name, role: user.role } });
  };

  app.use('/api/auth', express.json());

  app.post('/api/auth/signup', async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (!name?.trim() || !email?.includes('@') || !(password?.length >= 6))
      return res.status(400).json({ error: 'Enter your name, a valid email and a password of 6+ characters' });
    const salt = crypto.randomBytes(16).toString('hex');
    const result = await db.query(
      'INSERT INTO users (name, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING *',
      [name.trim().slice(0, 40), email.trim().toLowerCase(), salt + ':' + hash(password, salt)]);
    if (!result.rows[0]) return res.status(409).json({ error: 'This email already has an account. Log in instead.' });
    reply(res, result.rows[0]);
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const result = await db.query('SELECT * FROM users WHERE email = $1', [String(email).trim().toLowerCase()]);
    const user = result.rows[0];
    const [salt, saved] = user ? user.password.split(':') : [];
    if (!user || hash(String(password), salt) !== saved)
      return res.status(401).json({ error: 'Wrong email or password' });
    reply(res, user);
  });
}
