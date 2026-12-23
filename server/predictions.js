import { BUCKETS, openSlot, pointsFor } from './game.js';

export async function addPredictions(app, db, auth, balls) {
  await db.query(`CREATE TABLE IF NOT EXISTS predictions (
    user_id INTEGER NOT NULL, innings INTEGER NOT NULL, over_no INTEGER NOT NULL,
    bucket TEXT NOT NULL, points INTEGER, PRIMARY KEY (user_id, innings, over_no))`);

  app.post('/api/matches/:id/predictions', auth(), async (req, res) => {
    const { innings, over, bucket } = req.body ?? {};
    if (!Number.isInteger(innings) || !Number.isInteger(over) || !BUCKETS.includes(bucket))
      return res.status(400).json({ error: 'Send innings, over and bucket (0-5, 6-10 or 11+)' });
    const slot = openSlot(balls.at(-1));
    if (innings !== slot.innings || over !== slot.over)
      return res.status(409).json({ error: `Locked. Open now: innings ${slot.innings}, over ${slot.over}`, open: slot });
    try { // the primary key allows one prediction per fan per over
      await db.query('INSERT INTO predictions (user_id, innings, over_no, bucket) VALUES ($1, $2, $3, $4)', [req.user.id, innings, over, bucket]);
    } catch (err) {
      if (err.code === '23505' || /duplicate key/i.test(err.message)) return res.status(409).json({ error: 'You already predicted this over' });
      throw err;
    }
    res.status(201).json({ prediction: { innings, over, bucket } });
  });

  app.get('/api/matches/:id/predictions', auth(), async (req, res) => {
    const { rows } = await db.query('SELECT innings, over_no, bucket, points FROM predictions WHERE user_id = $1 ORDER BY innings DESC, over_no DESC LIMIT 8', [req.user.id]);
    res.json({ predictions: rows.map((r) => ({ innings: r.innings, over: r.over_no, bucket: r.bucket, points: r.points })) });
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    const { rows } = await db.query(`SELECT u.name AS name, SUM(p.points) AS points, COUNT(*) AS total
      FROM predictions p JOIN users u ON u.id = p.user_id WHERE p.points IS NOT NULL
      GROUP BY u.id, u.name ORDER BY points DESC, total ASC LIMIT 20`);
    res.json({ leaderboard: rows.map((r, i) => ({ rank: i + 1, name: r.name, points: Number(r.points), predictions: Number(r.total) })) });
  });

  // Called when an over ends
  return async function settle(ball) {
    const runs = balls.filter((b) => b.innings === ball.innings && b.overNo === ball.overNo).reduce((n, b) => n + b.ballRuns, 0);
    for (const bucket of BUCKETS) {
      await db.query('UPDATE predictions SET points = $1 WHERE innings = $2 AND over_no = $3 AND bucket = $4 AND points IS NULL',
        [pointsFor(bucket, runs), ball.innings, ball.overNo, bucket]);
    }
    // overs that never happened because the innings ended early
    if (ball.wickets >= 10) await db.query('UPDATE predictions SET points = 0 WHERE innings = $1 AND over_no > $2 AND points IS NULL', [ball.innings, ball.overNo]);
  };
}
