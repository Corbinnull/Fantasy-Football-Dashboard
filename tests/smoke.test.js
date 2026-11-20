// Browser smoke test: opens the real index.html in headless Chromium with Sleeper and ESPN replaced
// by made-up data (tests/fixture.js), waits for the simulations, then visits every screen the new
// features touch and fails on any page error. Skips itself when Playwright isn't installed.
// Run with: node --test tests/   (set SHOTS=dir to save phone-size screenshots)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { build, espn } = require('./fixture');

let playwright = null;
try { playwright = require('playwright'); } catch (_) {}

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, out) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
      if (!p.startsWith(ROOT) || !fs.existsSync(p)) { out.writeHead(404); out.end(); return; }
      out.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(out);
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

function sleeperRoutes(data) {
  return url => {
    const u = new URL(url), p = u.pathname.replace(/^\/v1/, '');
    let m;
    if (u.hostname === 'site.api.espn.com') return espn();
    if (u.hostname !== 'api.sleeper.app') return null;
    if (p === '/state/nfl') return { season: '2026', week: 12, display_week: 12 };
    if (p.startsWith('/projections/')) return [];
    if (p === '/players/nfl') return data.players;
    if ((m = p.match(/^\/user\/([^/]+)$/))) return { user_id: 'u0', username: m[1], display_name: 'blueface37' };
    if (p.match(/^\/user\/u0\/leagues\/nfl\/\d+$/)) return data.leagues;
    if ((m = p.match(/^\/league\/(\w+)\/rosters$/))) return data.rosters[m[1]];
    if ((m = p.match(/^\/league\/(\w+)\/users$/))) return data.users[m[1]];
    if ((m = p.match(/^\/league\/(\w+)\/matchups\/(\d+)$/))) return data.matchups[m[1]][m[2]] || [];
    if (p.match(/^\/league\/\w+\/transactions\/\d+$/)) return [];
    if ((m = p.match(/^\/league\/(\w+)$/))) return data.leagues.find(l => l.league_id === m[1]);
    if (p.match(/^\/players\/nfl\/trending/)) return [];
    return [];
  };
}

test('every new screen renders against made-up league data', { skip: !playwright && 'Playwright not installed', timeout: 180000 }, async () => {
  const data = build(), route = sleeperRoutes(data);
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await playwright.chromium.launch();
  const shots = process.env.SHOTS;
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem('fantasy-hq-username-v1', 'blueface37'); } catch (_) {} });
    await ctx.route('**/*', r => {
      const url = r.request().url();
      if (url.startsWith(base)) return r.continue();
      const body = route(url);
      if (body == null) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e && e.stack || e)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.goto(base);
    await page.waitForFunction(() => typeof raceUpdatedAt !== 'undefined' && raceUpdatedAt > 0 && !raceRunning, null, { timeout: 120000 });

    // Simulation results for every league
    const races = await page.evaluate(() => allLeagues.map(l => { const r = leagueState[l.league_id].race; return r && { id: l.league_id, po: r.po, bye: r.bye, p1: r.p1, done: r.done, place: r.place, inj: r.injured.map(i => i.name), scen: r.scen && r.scen.status, swing: r.byeSwing && r.byeSwing.length }; }));
    assert.equal(races.length, 3);
    races.forEach(r => { assert.ok(r, 'every league simulated'); assert.equal(r.done, 11); assert.ok(r.po >= 0 && r.po <= 1); });
    const l1 = races.find(r => r.id === 'L1');
    assert.ok(l1.inj.includes('Puka Nacua'), 'Puka always counts');
    assert.ok(l1.inj.includes('Terry McLaurin'), 'McLaurin counts for the team that dropped him');
    assert.ok(l1.inj.includes('Torn Guy'), 'IR + torn ACL counts');
    assert.ok(!l1.inj.includes('Maybe Guy'), 'Questionable never counts');
    assert.equal(l1.swing, 12);

    // Leagues: place on each row, filters
    await page.evaluate(() => showHQTab('lineups', true));
    await page.waitForSelector('#board .lg-row');
    assert.match(await page.textContent('#board'), /1st|2nd|3rd|\dth/);
    assert.ok(await page.isVisible('#lgFilters select[data-race-filter="place"]'));
    await page.selectOption('#lgFilters select[data-race-filter="place"]', '7');
    const shownWith7 = await page.$$eval('#board .lg-row', els => els.length);
    const want7 = races.filter(r => r.place >= 7).length;
    assert.equal(shownWith7, want7);
    await page.click('#lgFiltersClear');
    assert.equal(await page.$$eval('#board .lg-row', els => els.length), 3);
    if (shots) await page.screenshot({ path: path.join(shots, 'leagues.png'), fullPage: true });

    // Playoff race view
    await page.click('#lgSwitch [data-lgview="race"]');
    await page.waitForSelector('#raceTable tbody tr');
    assert.equal(await page.$$eval('#raceTable tbody tr', els => els.length), 3);
    assert.match(await page.textContent('#raceClinch'), /Clinch watch/);
    assert.match(await page.textContent('#raceScen'), /clinch scenarios/i);
    assert.match(await page.textContent('#racePath'), /Path to a bye/);
    await page.click('#raceTable th[data-race-sort="po"]');
    assert.match(await page.textContent('#raceTable thead'), /Playoffs ▲/);
    if (shots) await page.screenshot({ path: path.join(shots, 'race.png'), fullPage: true });
    // League page
    await page.click('#raceTable tbody tr[data-open-league="L1"]');
    await page.waitForSelector('#lgBody .lgd-race');
    assert.match(await page.textContent('#lgBody'), /without .*Puka Nacua/);
    if (shots) await page.screenshot({ path: path.join(shots, 'league.png'), fullPage: true });
    await page.click('#lgBack');
    await page.click('#lgSwitch [data-lgview="leagues"]');

    // Game Day
    await page.evaluate(() => showHQTab('gameday', true));
    await page.waitForSelector('#gdRace .race-card');
    const gd = await page.textContent('#gdRace');
    assert.match(gd, /Clinch scenarios this week/);
    assert.match(gd, /Bye race: who to root for/);
    await page.waitForSelector('#gameRootingList .gr-row');
    assert.match(await page.textContent('#gameRootingList'), /Good|Bad|Even|—/);
    if (shots) await page.screenshot({ path: path.join(shots, 'gameday.png'), fullPage: true });

    // Player search scope
    await page.evaluate(() => openPlayerSheet());
    assert.match(await page.textContent('#psBody'), /Searching 3 leagues/);
    await page.evaluate(() => closePlayerSheet());

    // Finances
    await page.evaluate(() => showHQTab('finances', true));
    await page.waitForSelector('#finSummary .fin-stats');
    const fin = await page.textContent('#finSummary');
    assert.match(fin, /Expected return/);
    assert.match(fin, /Expected titles/);
    assert.match(fin, /Best league/);
    const buyIns = await page.evaluate(() => allLeagues.map(l => finFor(l).buyIn));
    assert.deepEqual(buyIns, [100, 50, 100]);
    await page.waitForSelector('#finSummary svg.fin-chart', { timeout: 60000 });
    if (shots) await page.screenshot({ path: path.join(shots, 'finances.png'), fullPage: true });

    // Settings
    await page.evaluate(() => showHQTab('settings', true));
    await page.waitForSelector('#seasonOutBody .so-chip');
    assert.match(await page.textContent('#seasonOutBody'), /Puka Nacua/);
    assert.match(await page.textContent('#seasonOutBody'), /Torn Guy/);

    // Hiding a league still works and the race view follows it
    await page.evaluate(() => { selectedLeagueIds.delete('L3'); showHQTab('lineups', true); setLeaguesView('race'); });
    assert.equal(await page.$$eval('#raceTable tbody tr', els => els.length), 2);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.close();
  }
});
