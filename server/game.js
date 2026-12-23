// Pure cricket rules: no database, no network, easy to unit test
export const TEAMS = [
  { name: 'Hyderabad Hawks', players: ['Arjun', 'Vikram', 'Sai', 'Rahul', 'Kiran', 'Nikhil', 'Tarun', 'Manoj', 'Praveen', 'Harsha', 'Ganesh'], bowlers: ['Praveen', 'Harsha', 'Ganesh', 'Manoj', 'Tarun'] },
  { name: 'Mumbai Mariners', players: ['Rohan', 'Aditya', 'Varun', 'Yash', 'Sameer', 'Dev', 'Kunal', 'Omkar', 'Nitin', 'Farhan', 'Jay'], bowlers: ['Nitin', 'Farhan', 'Jay', 'Omkar', 'Kunal'] },
];
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
// 10 for the right bucket, 3 for the neighbouring one
export const pointsFor = (guess, runs) => {
  const gap = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
};
export const oversText = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
export const inningsOver = (b) => b.wickets >= 10 || b.legal >= 120;
export const OUTCOMES = [0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 4, 4, 6, 'W', 'Wd'];

export function nextBall(last, random = Math.random) {
  const fresh = !last || !last.batter || inningsOver(last);
  const innings = fresh ? (last?.innings ?? 0) + 1 : last.innings;
  const side = (innings - 1) % 2;
  const batting = TEAMS[side], bowling = TEAMS[1 - side];
  let { runs, wickets, legal, batter, nonStriker } = fresh
    ? { runs: 0, wickets: 0, legal: 0, batter: batting.players[0], nonStriker: batting.players[1] }
    : { ...last, batter: last.nextBatter, nonStriker: last.nextNonStriker };

  const overNo = Math.floor(legal / 6) + 1;
  const bowler = bowling.bowlers[(overNo - 1) % bowling.bowlers.length];
  const result = OUTCOMES[Math.floor(random() * OUTCOMES.length)];
  const ballRuns = result === 'W' ? 0 : result === 'Wd' ? 1 : result;
  runs += ballRuns;
  if (result !== 'Wd') legal++;
  if (result === 'W') wickets++;

  let next = batter, other = nonStriker;
  if (result === 'W') next = batting.players[Math.min(wickets + 1, 10)];
  if (result === 1) [next, other] = [other, next];
  const endOfOver = result !== 'Wd' && legal % 6 === 0;
  if (endOfOver) [next, other] = [other, next];

  return {
    type: 'ball', matchId: 'demo', seq: (last?.seq ?? 0) + 1, innings, overNo,
    result, ballRuns, runs, wickets, legal, overs: oversText(legal),
    batter, nonStriker, nextBatter: next, nextNonStriker: other, bowler,
    battingTeam: batting.name, bowlingTeam: bowling.name,
    overEnd: endOfOver || wickets >= 10,
  };
}

// The only over that is open for predictions: the next one that has not started
export function openSlot(last) {
  if (!last || !last.batter) return { innings: (last?.innings ?? 0) + 1, over: 1 };
  if (inningsOver(last) || last.overNo >= 20) return { innings: last.innings + 1, over: 1 };
  return { innings: last.innings, over: last.overNo + 1 };
}

export function scorecard(balls) {
  const bat = {}, bowl = {};
  for (const b of balls) {
    const p = (bat[b.batter] ??= { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
    const q = (bowl[b.bowler] ??= { name: b.bowler, balls: 0, runs: 0, wickets: 0 });
    q.runs += b.ballRuns;
    if (b.result !== 'Wd') { p.balls++; q.balls++; p.runs += b.ballRuns; }
    if (b.result === 4) p.fours++;
    if (b.result === 6) p.sixes++;
    if (b.result === 'W') { p.out = true; q.wickets++; }
  }
  return {
    batters: Object.values(bat),
    bowlers: Object.values(bowl).map((q) => ({ ...q, overs: oversText(q.balls) })),
  };
}
