import crypto from 'node:crypto';

export async function addAuth(app, db) {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan')`);

  const secret = process.env.AUTH_SECRET || process.env.DATABASE_URL || crypto.randomBytes(32).toString('hex');
  const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex');
  const stored = (password) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${hash(password, salt)}`; };

  // The only way to get the admin role: set these two on the server
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    await db.query(`INSERT INTO users (name, email, password, role) VALUES ('Admin', $1, $2, 'admin')
      ON CONFLICT (email) DO UPDATE SET password = $2, role = 'admin'`, [ADMIN_EMAIL.toLowerCase(), stored(ADMIN_PASSWORD)]);
  }

  const reply = (res, u) => {
    const data = Buffer.from(JSON.stringify({ id: u.id, exp: Date.now() + 7 * 864e5 })).toString('base64url');
    res.json({ token: `${data}.${sign(data)}`, user: { id: u.id, name: u.name, email: u.email, role: u.role } });
  };

  app.post('/api/auth/signup', async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < 6)
      return res.status(400).json({ error: 'Enter your name, a valid email and a password of 6+ characters' });
    const result = await db.query(
      'INSERT INTO users (name, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING *',
      [name.trim().slice(0, 40), email.trim().toLowerCase(), stored(password)]);
    if (!result.rows[0]) return res.status(409).json({ error: 'This email already has an account. Log in instead.' });
    reply(res, result.rows[0]);
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const result = await db.query('SELECT * FROM users WHERE email = $1', [String(email).trim().toLowerCase()]);
    const user = result.rows[0];
    const [salt, saved] = user ? user.password.split(':') : [];
    if (!user || hash(String(password), salt) !== saved) return res.status(401).json({ error: 'Wrong email or password' });
    reply(res, user);
  });

  // Middleware: role is read from the database on every request, never trusted from the client
  return (role) => async (req, res, next) => {
    const [data, sig] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
    if (!data || !sig || sig !== sign(data)) return res.status(401).json({ error: 'Please log in' });
    const { id, exp } = JSON.parse(Buffer.from(data, 'base64url'));
    const user = exp > Date.now() && (await db.query('SELECT id, name, role FROM users WHERE id = $1', [id])).rows[0];
    if (!user) return res.status(401).json({ error: 'Please log in again' });
    if (role && user.role !== role) return res.status(403).json({ error: 'Admins only' });
    req.user = user;
    next();
  };
}
