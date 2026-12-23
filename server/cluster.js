// Lets two or more copies of the server work together through Redis pub/sub.
// Without REDIS_URL everything stays inside this one process.
import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { rateLimiter } from './chat.js';

const CHANNEL = 'krikbuzz:feed';
const LEADER = 'krikbuzz:leader';
const VIEWERS = 'krikbuzz:viewers';
const RENEW = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) end return 0";

export async function createCluster(url, deliver, watching = () => false) {
  const local = new Map();
  const localLimit = (key, max, ms) => {
    const name = `${max}/${ms}`;
    if (!local.has(name)) local.set(name, rateLimiter(max, ms));
    return local.get(name)(key);
  };
  if (!url) return { publish: deliver, isLeader: () => true, hasViewers: async () => watching(), limit: async (...a) => localLimit(...a), close: async () => {} };

  const id = randomUUID();
  const redis = createClient({ url, disableOfflineQueue: true });
  const listener = redis.duplicate();
  for (const c of [redis, listener]) c.on('error', (err) => console.error('Redis:', err.message));

  let leader = false;
  async function elect() {
    if (watching()) redis.set(VIEWERS, '1', { PX: 3000 }).catch(() => {}); // tell the leader someone is here // only one copy bowls; if it dies, another takes over in about 5 seconds
    try {
      leader = !!(await redis.set(LEADER, id, { NX: true, PX: 5000 })) ||
        !!(await redis.eval(RENEW, { keys: [LEADER], arguments: [id, '5000'] }));
    } catch { leader = true; } // Redis down: keep the match going, the database still blocks duplicate balls
  }

  const ready = Promise.all([redis.connect(), listener.connect()])
    .then(() => listener.subscribe(CHANNEL, (json) => deliver(JSON.parse(json))))
    .then(elect)
    .catch((err) => console.error('Redis:', err.message));
  await Promise.race([ready, new Promise((r) => setTimeout(r, 5000).unref())]);
  const timer = setInterval(elect, 1000);

  return {
    async hasViewers() { // on any copy
      try { return watching() || !!(await redis.exists(VIEWERS)); } catch { return watching(); }
    },
    isLeader: () => leader,
    publish(message) {
      redis.publish(CHANNEL, JSON.stringify(message)).catch(() => deliver(message));
    },
    async limit(key, max, ms) { // counted in Redis so the limit holds across all copies
      try {
        const name = `krikbuzz:limit:${max}:${ms}:${key}`;
        const count = await redis.incr(name);
        if (count === 1) await redis.pExpire(name, ms);
        return count <= max;
      } catch { return localLimit(key, max, ms); }
    },
    async close() {
      clearInterval(timer);
      await Promise.allSettled([redis.close(), listener.close()]);
    },
  };
}
