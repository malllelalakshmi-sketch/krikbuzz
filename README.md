# Krikbuzz Live
Real-time cricket match centre with AI. Live: https://krikbuzz-pxpv.onrender.com

## Run
    npm install --prefix server
    npm install --prefix client
    npm start            # http://localhost:4000

Settings (server/.env): DATABASE_URL, GEMINI_API_KEY, ADMIN_EMAIL, ADMIN_PASSWORD, AUTH_SECRET (optional)

## Test
    cd server && npm test      # unit tests + API contract test (in-memory Postgres)

## How it works
React (Vite) -> Express REST + WebSocket (/ws) -> Postgres (Neon). Gemini for commentary, Q&A and moderation.
- Every ball is saved with an increasing seq, then sent to all clients. A reconnecting client sends `since=<seq>` and gets every missed ball in order, then live ones.
- Predictions: only the next over is open; over numbers start at 1. One per fan per over (database primary key). Exact bucket 10 points, neighbouring bucket 3.
- AI never calculates: code computes the facts, and replies containing a number that is not in those facts are rejected.
- Commentary: every ball gets an instant line; AI lines replace them in batches, so the feed never waits.
- Chat: 5 messages per 10 seconds (429), word filter + AI moderation (422).

## Limits at 100,000 fans
One Node process breaks first (open sockets and per-ball fan-out; balls are also kept in memory).
Redis pub/sub between copies is built in (see below). Next steps: a separate simulator process, more WebSocket copies behind a load balancer, and keeping less history in memory.

## Running two or more copies (Redis pub/sub)

Set `REDIS_URL` on every copy and point them at the same `DATABASE_URL`.

- One copy holds a short lock in Redis and bowls. If it stops, another takes over in a few seconds.
- Balls, commentary and chat are published through Redis, so fans on any copy see them.
- Chat and Ask rate limits are counted in Redis.
- Without `REDIS_URL` the app runs as a single copy.

Test: `TEST_REDIS_URL=redis://localhost:6379 npm test --prefix server`

## Wicket alerts (web push)

Logged-in fans can turn on alerts on the home page. The server sends at most one wicket alert every 2 minutes. Keys are created on first start and stored in the database.

## Staying inside free limits

- The match rests when nobody has used it for 5 minutes (no open page and no match API call) and resumes on the next visit. This lets the free database sleep.
- Only the latest 5000 or so balls are kept.
