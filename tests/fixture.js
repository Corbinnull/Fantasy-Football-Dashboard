// Made-up Sleeper + ESPN data for the browser smoke test: 3 leagues of 12 (or 4) teams, 11 weeks
// played, week 12 underway. Deterministic so the test sees the same season every run.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const NFL = ['ARI','ATL','BAL','BUF','CAR','CHI','CIN','CLE','DAL','DEN','DET','GB','HOU','IND','JAX','KC','LAC','LAR','LV','MIA','MIN','NE','NO','NYG','NYJ','PHI','PIT','SEA','SF','TB','TEN','WAS'];
const POS = ['QB','RB','RB','WR','WR','WR','TE','K','DEF','RB','WR','QB','TE','WR'];
const DONE = 11, WEEK = 12, REG_END = 14;

function build() {
  const r = rng(42);
  const players = {
    '9493': { player_id: '9493', full_name: 'Puka Nacua', first_name: 'Puka', last_name: 'Nacua', position: 'WR', team: 'LAR', injury_status: null },
    '5859': { player_id: '5859', full_name: 'Terry McLaurin', first_name: 'Terry', last_name: 'McLaurin', position: 'WR', team: 'WAS', injury_status: null },
    'inj1': { player_id: 'inj1', full_name: 'Torn Guy', first_name: 'Torn', last_name: 'Guy', position: 'RB', team: 'DAL', injury_status: 'IR', injury_notes: 'Torn ACL', injury_body_part: 'Knee' },
    'q1': { player_id: 'q1', full_name: 'Maybe Guy', first_name: 'Maybe', last_name: 'Guy', position: 'WR', team: 'DET', injury_status: 'Questionable', injury_notes: 'Torn ACL', injury_body_part: 'Knee' }
  };
  for (let i = 1; i <= 400; i++) {
    const pos = POS[i % POS.length];
    players['p' + i] = { player_id: 'p' + i, full_name: `Player ${i}`, first_name: 'Player', last_name: String(i), position: pos, team: NFL[i % NFL.length], injury_status: null };
  }
  const ids = Object.keys(players);
  const leagues = [
    { league_id: 'L1', name: 'Chicago Bears', season: '2026', status: 'in_season', total_rosters: 12,
      settings: { playoff_teams: 6, playoff_week_start: 15, league_average_match: 0 } },
    { league_id: 'L2', name: 'Friends League', season: '2026', status: 'in_season', total_rosters: 12,
      settings: { playoff_teams: 6, playoff_week_start: 15, league_average_match: 1 } },
    { league_id: 'L3', name: '$100 Four Pack', season: '2026', status: 'in_season', total_rosters: 4,
      settings: { playoff_teams: 2, playoff_week_start: 15, league_average_match: 0 } }
  ].map(l => ({ ...l, roster_positions: ['QB','RB','RB','WR','WR','TE','FLEX','K','DEF','BN','BN','BN','BN','BN'], scoring_settings: { rec: 1 } }));

  const data = { players, leagues, users: {}, rosters: {}, matchups: {} };
  leagues.forEach((lg, li) => {
    const n = lg.total_rosters;
    const pool = ids.slice().sort(() => r() - 0.5);
    // Make sure my team (roster 1) in L1 has Puka and the torn-ACL player; another team started McLaurin then dropped him.
    const rosterPlayers = Array.from({ length: n }, (_, k) => pool.slice(k * 14, k * 14 + 14).filter(x => !['9493', '5859', 'inj1', 'q1'].includes(x)).slice(0, 13));
    if (li === 0) { rosterPlayers[0].unshift('9493'); rosterPlayers[1].unshift('inj1'); rosterPlayers[2].unshift('q1'); }
    const strength = Array.from({ length: n }, () => 95 + r() * 30);
    const users = Array.from({ length: n }, (_, k) => ({ user_id: 'u' + k, display_name: k ? `mgr${k}` : 'blueface37', metadata: { team_name: k ? `Team ${String.fromCharCode(65 + k)}${li}` : 'My Squad' } }));
    const W = Array(n).fill(0), Lo = Array(n).fill(0), PF = Array(n).fill(0);
    const weeks = {};
    for (let w = 1; w <= REG_END; w++) {
      // circle-method round robin
      const order = Array.from({ length: n }, (_, k) => k), rot = (w - 1) % (n - 1);
      const rest = order.slice(1); for (let t = 0; t < rot; t++) rest.unshift(rest.pop());
      const seq = [0, ...rest], pairs = [];
      for (let k = 0; k < n / 2; k++) pairs.push([seq[k], seq[n - 1 - k]]);
      const scored = w <= DONE, partial = w === WEEK;
      const ms = [];
      const pts = Array(n).fill(0);
      pairs.forEach(([a, b], mi) => [a, b].forEach(t => {
        const starters = rosterPlayers[t].slice(0, 9);
        if (li === 0 && t === 3 && w <= 4) starters[8] = '5859';      // McLaurin scored for team 3, then got dropped
        const sp = starters.map(() => scored ? Math.round((strength[t] / 9) * (0.5 + r()) * 10) / 10 : partial ? Math.round(r() * 80) / 10 : 0);
        const total = Math.round(sp.reduce((x, y) => x + y, 0) * 100) / 100;
        pts[t] = total;
        const pp = {}; starters.forEach((p, j) => { pp[p] = sp[j]; });
        ms.push({ roster_id: t + 1, matchup_id: mi + 1, starters, starters_points: sp, players_points: pp, points: total, players: rosterPlayers[t] });
      }));
      if (scored) {
        pairs.forEach(([a, b]) => { if (pts[a] > pts[b]) { W[a]++; Lo[b]++; } else { W[b]++; Lo[a]++; } });
        if (lg.settings.league_average_match) {
          const ord = pts.map((p, k) => k).sort((x, y) => pts[y] - pts[x]);
          ord.forEach((k, j) => { if (j < n / 2) W[k]++; else Lo[k]++; });
        }
        pts.forEach((p, k) => { PF[k] += p; });
      }
      weeks[w] = ms;
    }
    data.users[lg.league_id] = users;
    data.matchups[lg.league_id] = weeks;
    data.rosters[lg.league_id] = rosterPlayers.map((pl, k) => ({
      roster_id: k + 1, owner_id: 'u' + k, players: pl, starters: pl.slice(0, 9),
      settings: { wins: W[k], losses: Lo[k], ties: 0, fpts: Math.floor(PF[k]), fpts_decimal: Math.round((PF[k] % 1) * 100) }
    }));
  });
  return data;
}

function espn() {
  const events = [];
  for (let i = 0; i < 14; i++) {
    const away = NFL[i * 2], home = NFL[i * 2 + 1];
    const live = i < 2;
    events.push({ date: `2026-11-2${2 + (i % 2)}T18:00Z`, competitions: [{ status: { period: live ? 3 : 0, clock: 300, type: { state: live ? 'in' : 'pre', completed: false, shortDetail: live ? '5:00 - 3rd' : 'Sun 1:00 PM' } },
      competitors: [{ homeAway: 'away', score: live ? '14' : '0', team: { abbreviation: away } }, { homeAway: 'home', score: live ? '10' : '0', team: { abbreviation: home } }] }] });
  }
  return { events };
}

module.exports = { build, espn, DONE, WEEK };
