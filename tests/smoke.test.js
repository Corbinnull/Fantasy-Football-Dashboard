// Browser smoke test: opens the real index.html in headless Chromium with Sleeper and ESPN replaced
// by made-up data (tests/fixture.js), waits for the simulations, then visits every screen the new
// features touch and fails on any page error. Skips itself when Playwright isn't installed.
// Run with: node --test tests/   (set SHOTS=dir to save phone-size screenshots)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { build } = require('./fixture');
const { playwright, openApp } = require('./browser');

test('every new screen renders against made-up league data', { skip: !playwright && 'Playwright not installed', timeout: 180000 }, async () => {
  const shots = process.env.SHOTS;
  // This test checks the screens with all 3 leagues on; turning leagues off on its own is tested in playoffs.test.js.
  const { page, errors, close } = await openApp(build(), { storage: { 'fantasy-hq-auto-off-out-v1': '0' } });
  try {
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
    // The odds filters are folded under "More filters"
    await page.click('#lgFilters .lg-more-filters > summary');
    assert.ok(await page.isVisible('#lgFilters select[data-race-filter="place"]'));
    // Leagues with under a 1% shot get turned off automatically, so count only the ones still on.
    const onIds = await page.evaluate(() => [...selectedLeagueIds]);
    await page.selectOption('#lgFilters select[data-race-filter="place"]', '7');
    const shownWith7 = await page.$$eval('#board .lg-row', els => els.length);
    const want7 = races.filter(r => r.place >= 7 && onIds.includes(r.id)).length;
    assert.equal(shownWith7, want7);
    await page.click('#lgFiltersClear');
    assert.equal(await page.$$eval('#board .lg-row', els => els.length), onIds.length);
    if (shots) await page.screenshot({ path: path.join(shots, 'leagues.png'), fullPage: true });

    // Playoff race view
    await page.click('#lgSwitch [data-lgview="race"]');
    // Phone: one card per league, sorted with a menu
    await page.waitForSelector('#raceCards .rc-card');
    assert.equal(await page.$$eval('#raceCards .rc-card', els => els.length), 3);
    assert.equal(await page.isVisible('#raceTable'), false);
    assert.match(await page.textContent('#raceClinch'), /Clinch watch/);
    assert.match(await page.textContent('#raceScen'), /clinch scenarios/i);
    assert.match(await page.textContent('#racePath'), /Path to a bye/);
    await page.selectOption('#raceSortSel', 'po');
    const cardOrder = await page.$$eval('#raceCards .rc-card', els => els.map(e => e.dataset.openLeague));
    const byPo = races.slice().sort((a, b) => b.po - a.po).map(r => r.id);
    assert.equal(cardOrder[0], byPo[0]);
    if (shots) await page.screenshot({ path: path.join(shots, 'race.png'), fullPage: true });
    // Wider screens: the sortable table
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.waitForSelector('#raceTable tbody tr');
    assert.equal(await page.$$eval('#raceTable tbody tr', els => els.length), 3);
    assert.match(await page.textContent('#raceTable thead'), /Playoffs ▲/);
    await page.click('#raceTable th[data-race-sort="po"]');
    assert.match(await page.textContent('#raceTable thead'), /Playoffs ▼/);
    await page.setViewportSize({ width: 390, height: 844 });
    // League page
    await page.click('#raceCards .rc-card[data-open-league="L1"]');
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
    assert.equal(await page.$$eval('#raceCards .rc-card', els => els.length), 2);

    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
