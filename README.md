# Krikbuzz Live
Real-time cricket match centre with AI. Live: https://krikbuzz-pxpv.onrender.com

## Run
    npm install --prefix server
    npm install --prefix client
    npm start            # http://localhost:4000

On Windows PowerShell, use `npm.cmd` if `npm` is blocked by the execution policy.

Settings: copy `server/.env.example` to `server/.env` and fill in the values.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | demo@krikbuzz.com | demo12345 |
| Admin | shared privately with the evaluator | not stored in this public repo |

## Feature status

| Feature | Status |
|---|---|
| Signup, login, fan and admin roles | Done. Admin-only simulate checked on the live site |
| Sequenced balls and scoreboard | Done |
| WebSocket feed and replay after reconnect | Done. Live link: 50 sockets from one browser got all 6 balls checked, max gap 255 ms |
| Predictions and leaderboard | Done. "Next one" is read as the neighbouring bucket (3 points) |
| Chat, rate limit, moderation | Done |
| AI commentary | Partial: AI lines are batched and limited by the free daily quota; other balls show a standard line |
| Ask AI and innings summary | Done. Summary highlights are calculated by code |
| Redis pub/sub across 2 copies | Done. A chat message crossed between the two live copies |
| Offline scorecard (PWA), voice Ask | Done, checked on the live site |
| Wicket push notifications | Implemented and unit tested; wicket delivery on the live site not confirmed |
| Continuous balls | Changed: the match rests after 5 idle minutes to stay inside free limits |

## AI usage log

An AI assistant (Claude, by Anthropic) wrote most of the code and documentation. I ran it, deployed it, set up the services and tested the live site.

| Date | AI helped with | I did |
|---|---|---|
| 22 Dec | Project setup, first server, client and database code, fixing errors | Installed tools, set up Neon, GitHub and Render |
| 23 Dec | Main features, tests, Redis, push, offline and free-limit fixes | Applied changes, pushed commits, deployed, tested on the live site |
| 24 Dec | README and ARCHITECTURE | Reviewed and submitted |

In the product, Google Gemini is used for commentary, Ask AI and chat moderation.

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
