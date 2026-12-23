import { exec } from 'node:child_process';
import pg from 'pg';
import { createApp } from './app.js';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch {} // .env chaduvu

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL?.trim() });
db.on('error', (err) => console.error('DB error:', err.message));

const { server, playBall, writeCommentary, balls, isLeader, isActive } = await createApp(db);
console.log(`Loaded ${balls.length} balls from database`);

async function loop() { // one ball every 2.5 seconds while anyone is using the site; rests otherwise to stay free
  try { if (isLeader() && (await isActive())) await playBall(); } catch (err) { console.error('Ball not saved:', err.message); }
  setTimeout(loop, 2500);
}
loop();
setInterval(writeCommentary, 120000); // every 2 minutes, to stay inside the free AI limit

server.listen(process.env.PORT || 4000, () => {
  console.log('Server running: http://localhost:4000');
  if (process.platform === 'win32') exec('start "" http://localhost:4000');
});
