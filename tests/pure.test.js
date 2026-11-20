// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('./load-pure');

// ---------- Clinch math: made-up final-week standings (12 teams, 6 make it, 2 byes, one week left) ----------
const P = 6, BYES = 2, LEFT = 1, GPW = 1;
const pairsOf = list => list.map(([a, b]) => [a, b]);

test('9-4 with only 5 teams able to reach 9 → playoff spot clinched', () => {
  const W = [9, 11, 10, 10, 9, 8, 7, 7, 6, 5, 4, 3];          // me = 0; 11,10,10,9,8 can reach 9
  assert.equal(F.raceClinched(W, 0, P, LEFT), true);
  assert.equal(F.raceClinchScenarios(W, 0, P, LEFT, GPW, null).status, 'clinched');
  assert.equal(F.raceMagic(W, 0, P, LEFT), 0);
});

test('11-2 with next best 8 → bye clinched', () => {
  const W = [11, 8, 8, 7, 7, 6, 6, 5, 5, 4, 3, 2];
  assert.equal(F.raceClinchScenarios(W, 0, BYES, LEFT, GPW, null).status, 'clinched');
  assert.equal(F.raceMagic(W, 0, BYES, LEFT), 0);
});

test('3-10 → eliminated', () => {
  const W = [3, 10, 9, 9, 8, 8, 7, 6, 5, 5, 4, 3];
  assert.equal(F.raceEliminated(W, 0, P, LEFT), true);
  assert.equal(F.raceClinchScenarios(W, 0, P, LEFT, GPW, null).status, 'out');
});

test('10-3 playing the other 10-3 team → win = bye', () => {
  const W = [10, 10, 9, 9, 8, 8, 7, 6, 5, 4, 3, 2];
  const pairs = pairsOf([[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]]);
  const s = F.raceClinchScenarios(W, 0, BYES, LEFT, GPW, pairs);
  assert.equal(s.status, 'open');
  assert.equal(s.outcomes.length, 1);
  assert.equal(s.outcomes[0].kind, 'clinch');
  assert.equal(s.winIn, true);
});

// me 9-4 vs a 6-7 team; a 10-3 team leads; two 9-win teams that don't play each other.
const W5 = [9, 10, 9, 9, 8, 6, 7, 7, 5, 5, 4, 4];

test('9-4 vs 6-7, a 10-3 leader and two unpaired 9-win teams → win + both of those teams lose', () => {
  const pairs = pairsOf([[0, 5], [1, 4], [2, 6], [3, 7], [8, 9], [10, 11]]);
  const s = F.raceClinchScenarios(W5, 0, BYES, LEFT, GPW, pairs);
  assert.equal(s.status, 'open');
  const o = s.outcomes[0];
  assert.equal(o.kind, 'need');
  assert.equal(o.n, 2);
  assert.deepEqual(o.teams.map(t => t.i).sort(), [2, 3]);
  assert.deepEqual(o.teams.map(t => t.opp).sort(), [6, 7]);
  assert.equal(s.winIn, false);
  assert.equal(F.raceMagic(W5, 0, BYES, LEFT), 2);
});

test('same, but the two 9-win teams play each other → cannot clinch', () => {
  const pairs = pairsOf([[0, 5], [1, 4], [2, 3], [6, 7], [8, 9], [10, 11]]);
  const s = F.raceClinchScenarios(W5, 0, BYES, LEFT, GPW, pairs);
  assert.equal(s.status, 'open');
  assert.equal(s.outcomes[0].kind, 'no');
});

test('ties on wins count against me', () => {
  // I go to 10 with a win; a 10-3 team that loses stays at 10 and still counts as a threat.
  const W = [9, 10, 10, 8, 8, 7, 7, 6, 5, 4, 3, 2];
  const pairs = pairsOf([[0, 11], [1, 3], [2, 4], [5, 6], [7, 8], [9, 10]]);
  assert.equal(F.raceClinchScenarios(W, 0, BYES, LEFT, GPW, pairs).outcomes[0].kind, 'no');
});

test('median leagues spell out win + beat the median and win only', () => {
  // gpw = 2 (head-to-head + median), one week left → 2 games left.
  const W = [18, 20, 17, 15, 14, 12, 12, 10, 9, 8, 7, 6];
  const pairs = pairsOf([[0, 9], [1, 2], [3, 4], [5, 6], [7, 8], [10, 11]]);
  const s = F.raceClinchScenarios(W, 0, BYES, 2, 2, pairs);
  assert.equal(s.status, 'open');
  assert.deepEqual(s.outcomes.map(o => o.label), ['Win and beat the median', 'Win only']);
  // The 20-win team reaches me either way. The 17-win team (who plays it) tops out at 19:
  // short of my 20 with win + median, but it ties my 19 if I win only, so it has to lose.
  assert.equal(s.outcomes[0].kind, 'clinch');
  assert.equal(s.outcomes[1].kind, 'need');
  assert.deepEqual(s.outcomes[1].teams, [{ i: 2, opp: 1 }]);
});

test('no game for me this week → nothing to clinch with', () => {
  const W = [9, 10, 9, 9, 8, 6, 7, 7, 5, 5, 4, 4];
  const pairs = pairsOf([[1, 4], [2, 6], [3, 7], [8, 9], [10, 11]]);
  assert.deepEqual(F.raceClinchScenarios(W, 0, BYES, LEFT, GPW, pairs).outcomes, []);
});

test('magic number = max(0, Nth-highest other team + games left + 1 − my wins)', () => {
  assert.equal(F.raceMagic([8, 9, 7, 6, 5], 0, 2, 3), 7 + 3 + 1 - 8);
  assert.equal(F.raceMagic([4, 9, 8, 7, 6], 0, 2, 2), 8 + 2 + 1 - 4);
});

// ---------- Bracket ----------
test('bracket order is the standard one', () => {
  assert.deepEqual(F.raceBracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(F.raceBracketOrder(4), [1, 4, 2, 3]);
});

test('6-team bracket: 2 byes, fixed seeding (no reseeding), 3rd-place game', () => {
  // seeds 1..6 = team indexes 0..5; no randomness so the better mean always wins.
  const mean = [80, 100, 10, 60, 50, 90], z = () => 0;
  // Round 1: 4 beats 5, 6 beats 3. Fixed semis: 1 vs 4, 2 vs 6 (reseeding would give 1 vs 6).
  assert.deepEqual(F.racePlayBracket([0, 1, 2, 3, 4, 5], mean, 1, z), [1, 0, 5]);
});

test('4-team bracket has no byes; 2-team bracket has no 3rd place', () => {
  // semis 1v4 (index 3 wins), 2v3 (index 1 wins); 3rd place: index 2 beats index 0
  assert.deepEqual(F.racePlayBracket([0, 1, 2, 3], [10, 40, 30, 20], 1, () => 0), [1, 3, 2]);
  assert.deepEqual(F.racePlayBracket([0, 1], [10, 40], 1, () => 0), [1, 0, -1]);
});

// ---------- Team strength + injuries ----------
test('strength is blended toward the league average; spread = max(14, 20% of average)', () => {
  const m = F.raceModelFrom([[100, 120], [80]], null);
  assert.equal(m.lgAvg, 100);
  assert.equal(m.mean[0], (2 * 110 + 3 * 100) / 5);
  assert.equal(m.mean[1], (1 * 80 + 3 * 100) / 4);
  assert.equal(m.sd, 20);
  assert.equal(F.raceModelFrom([[50], [50]], null).sd, 14);
  assert.equal(F.raceModelFrom([[100], [100]], [10, 0]).mean[0], 90);
});

test('season-ending injury cuts every team he scored for, including one that dropped him', () => {
  const wk = (a, b) => [
    { roster_id: 1, points: 100, starters: a ? ['X', 'Y'] : ['Y'], starters_points: a ? [20, 10] : [10] },
    { roster_id: 2, points: 100, starters: b ? ['X', 'Z'] : ['Z'], starters_points: b ? [30, 10] : [10] }
  ];
  const weeks = { 1: wk(true, false), 2: wk(true, false), 3: wk(false, true) };
  const cuts = F.raceInjuryCuts(weeks, [1, 2], 3, pid => pid === 'X').sort((a, b) => a.i - b.i);
  assert.equal(cuts.length, 2);
  assert.equal(cuts[0].i, 0); assert.ok(Math.abs(cuts[0].cut - 0.55 * 40 / 3) < 1e-9);
  assert.equal(cuts[1].i, 1); assert.ok(Math.abs(cuts[1].cut - 0.55 * 30 / 3) < 1e-9);
});

test('who counts as out for the season', () => {
  const p = (status, notes, part) => ({ injury_status: status, injury_notes: notes, injury_body_part: part });
  assert.equal(F.seasonEndingAuto(p('Out', 'Torn ACL', 'Knee')), true);
  assert.equal(F.seasonEndingAuto(p('IR', '', 'Achilles')), true);
  assert.equal(F.seasonEndingAuto(p('IR', 'Placed on IR, out for the season', 'Shoulder')), true);
  assert.equal(F.seasonEndingAuto(p('Doubtful', 'Ruptured tendon', '')), true);
  assert.equal(F.seasonEndingAuto(p('PUP', 'torn labrum', '')), true);
  assert.equal(F.seasonEndingAuto(p('Questionable', 'Torn ACL', 'Knee')), false);
  assert.equal(F.seasonEndingAuto(p('Out', 'Hamstring', 'Hamstring')), false);
  assert.equal(F.seasonEndingAuto(p('', 'ACL', 'Knee')), false);
  assert.ok(F.SEASON_OUT_ALWAYS.includes('Puka Nacua'));
  assert.ok(F.SEASON_OUT_ALWAYS.includes('Terry McLaurin'));
});

// ---------- Simulation ----------
const league = (over = {}) => {
  const n = 10;
  return { n, W: [8, 8, 7, 7, 6, 6, 5, 5, 4, 3], PF: Array.from({ length: n }, (_, i) => 1200 - i * 20),
    mean: Array(n).fill(110), sd: 22, median: false, P: 6, byes: 2, me: 2, sims: 1500, seed: 7,
    schedule: [[[2, 3], [0, 1], [4, 5], [6, 7], [8, 9]], [[2, 0], [1, 3], [4, 6], [5, 8], [7, 9]]], ...over };
};

test('simulation is repeatable and its odds are consistent', () => {
  const a = F.raceSimulate(league()), b = F.raceSimulate(league());
  assert.deepEqual([a.po, a.bye, a.p1], [b.po, b.bye, b.p1]);
  assert.ok(a.bye <= a.po);
  assert.ok(a.p1 + a.p2 + a.p3 <= a.po);
  assert.equal(a.win.n + a.loss.n, a.sims);
  assert.ok(a.win.po / a.win.n > a.loss.po / a.loss.n, 'winning this week helps');
});

test('a clinched team always makes it; per-team swings point the right way', () => {
  const s = F.raceSimulate(league({ W: [12, 4, 4, 4, 4, 4, 4, 4, 4, 4], me: 0 }));
  assert.equal(s.po, s.sims);
  const t = F.raceSimulate(league());
  assert.ok(F.raceTeamSwing(t, 2, 'bye') > 0, 'my own win helps my bye odds');
  assert.ok(F.raceTeamSwing(t, 3, 'bye') < 0, "my opponent's win hurts");
});

test('finished-season odds: no games left still plays the bracket', () => {
  const s = F.raceSimulate(league({ schedule: [], me: 0 }));
  assert.equal(s.po, s.sims);
  assert.equal(s.bye, s.sims);   // 1st on points for with 8 wins
  assert.ok(s.p1 > 0 && s.p1 < s.sims);
});

test('bye targets and path to a bye', () => {
  const W = [8, 8, 7, 7, 6, 6, 5, 5, 4, 3], PF = [1200, 1180, 1160, 1140, 1120, 1100, 1080, 1060, 1040, 1020];
  const t = F.raceByeTargets({ 8: [100, 10], 9: [100, 60], 10: [100, 95] }, W, 2, 2, 3);
  assert.deepEqual(t, { t50: 9, t80: 10, sure: null });
  assert.equal(F.raceByeTargets({}, W, 0, 2, 2).sure, 10);
  const p = F.raceByePath(W, PF, 2, 2, 3, [{ week: 12, opp: 3 }, { week: 13, opp: 0 }, { week: 14, opp: 9 }]);
  assert.deepEqual(p.rivals.slice(0, 3).map(r => r.i), [0, 1, 3]);
  assert.equal(p.rivals[0].ahead, 1);
  assert.deepEqual(p.rivals[0].weeks, [13]);
  assert.ok(p.sched.find(g => g.week === 12).rival);
  assert.deepEqual([p.biggest.i, p.biggest.week], [3, 12]);   // the rival closest in wins
});

// ---------- Money ----------
test('buy-ins and payouts', () => {
  assert.equal(F.guessBuyIn('Chicago Bears'), 100);
  assert.equal(F.guessBuyIn('$100 Dynasty'), 100);
  assert.equal(F.guessBuyIn('Friends & Family'), 50);
  assert.equal(F.guessBuyIn('$1000 Mega'), 50);
  assert.deepEqual(F.defaultPayouts(100), [700, 400, 100]);
  assert.deepEqual(F.defaultPayouts(50), [300, 200, 100]);
  assert.deepEqual(F.defaultPayouts(0), [0, 0, 0]);
  assert.equal(F.finExpected([0.2, 0.1, 0.1], [700, 400, 100], 100), 140 + 40 + 10 - 100);
});
