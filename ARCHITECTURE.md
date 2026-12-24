# Architecture

## Diagram

```mermaid
flowchart LR
  F[Fan browser: React PWA] -- REST --> S1[Server copy 1: Node, Express, ws]
  F -- WebSocket /ws --> S1
  F2[Fan browser] -- REST + WebSocket --> S2[Server copy 2]
  S1 <-- pub/sub, leader lock, rate limits --> R[(Redis)]
  S2 <--> R
  S1 --> P[(Postgres on Neon)]
  S2 --> P
  S1 --> G[Gemini API]
  S2 --> G
  S1 --> W[Browser push services]
```

One copy holds the leader lock and bowls. A ball is saved to Postgres first, then published to Redis, and every copy sends it to its own sockets.

## Data model

| Table | Columns | Notes |
|---|---|---|
| users | id, name, email, password, role | Password is stored as a salted scrypt hash |
| balls | seq (primary key), data (JSON) | seq only increases; latest 5000 or so are kept |
| messages | id, name, text | Fan chat |
| predictions | user_id, innings, over_no, bucket, points | Primary key (user_id, innings, over_no) |
| settings | name, value | Web push keys |
| subscriptions | endpoint, data (JSON) | Push subscriptions |

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Save each ball before sending it | A reconnecting fan can always get it again | One database write of delay per ball |
| Whole ball kept as JSON | Simple, and the score travels with the ball | Harder to query with SQL |
| Balls also held in memory | Fast reads and replay | Limits how much history one copy can serve |
| Single leader bowls | No duplicate balls | A few seconds pause if the leader stops |
| AI commentary in batches | Free AI quota is small; the feed never waits | Not every ball gets an AI line |
| Facts computed by code, AI only words them | Stops most invented numbers | A real number could still be linked to the wrong player |
| Match rests when idle | Free database compute lasts longer | Balls do not advance with no visitors |

## At 100,000 fans

The WebSocket fan-out in each Node process breaks first. Next steps: many more copies behind a load balancer, a separate simulator process, less history in memory and paid database and AI plans.
