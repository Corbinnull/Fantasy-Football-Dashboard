// Browser test for playoff time, at a 375×812 phone size: the regular season is over (made-up data
// from build({ playoffs: true })), brackets are out, Week 15 is underway with two games live.
// Checks "Your playoffs", turning off leagues you're out of on every load (and "Turn back on"),
// the playoff filter chips, the lineup rules for players whose game has started, and that
// nothing needs sideways scrolling. Skips itself when Playwright isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { build } = require('./fixture');
const { playwright, openApp, overflowCheck } = require('./browser');

const loaded = page => page.waitForFunction(() => typeof currentUser !== 'undefined' && currentUser && !document.getElementById('loadBtn').disabled
  && allLeagues.every(l => leagueState[l.league_id]), null, { timeout: 60000 });
const noOverflow = async (page, where) => {
  const o = await overflowCheck(page);
  assert.ok(o.scrollWidth <= o.W, `${where}: page is ${o.scrollWidth}px wide`);
  assert.deepEqual(o.bad, [], `${where}: sticks out or scrolls sideways`);
};
const tapSizes = (page, sel) => page.$$eval(sel, els => els.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 30), h: Math.round(r.height) }; }));

test('playoff time on a phone', { skip: !playwright && 'Playwright not installed', timeout: 240000 }, async () => {
  const shots = process.env.SHOTS;
  const { page, errors, close } = await openApp(build({ playoffs: true }), { viewport: { width: 375, height: 812 } });
  try {
    await loaded(page);
    await page.waitForFunction(() => typeof raceUpdatedAt !== 'undefined' && raceUpdatedAt > 0 && !raceRunning, null, { timeout: 120000 });

    // Statuses: L1 bye, L2 round 1 vs roster 6, L3 missed, L4 still waiting (15-week season; its bracket is ignored)
    const st = await page.evaluate(() => Object.fromEntries(playoffStatuses().map(x => [x.lg.league_id, x.s])));
    assert.equal(st.L1.key, 'bye'); assert.equal(st.L1.final, true);
    assert.equal(st.L2.key, 'playing'); assert.equal(st.L2.oppName, 'Team F1');
    assert.equal(st.L3.key, 'missed');
    assert.equal(st.L4.final, false); assert.equal(st.L4.over, false);
    const outIds = Object.keys(st).filter(id => ['missed', 'out'].includes(st[id].key));
    assert.ok(outIds.includes('L3'));

    // Turned off on load, with a note; not saved as "off", so it's checked again next time
    const sel = () => page.evaluate(() => [...selectedLeagueIds].sort());
    assert.deepEqual(await sel(), ['L1', 'L2', 'L3', 'L4'].filter(id => !outIds.includes(id)));
    await page.evaluate(() => showHQTab('lineups', true));
    assert.match(await page.textContent('#missedNote'), new RegExp(`Turned off ${outIds.length} leagues? you're out of the playoffs in: .*\\$100 Four Pack`));
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('fantasy-hq-off-leagues-v1') || '[]')), []);

    // Your playoffs
    const head = await page.textContent('#myPlayoffs .mp-head');
    const inN = Object.values(st).filter(s => ['bye', 'playing', 'byeLocked', 'in', 'inNoBye'].includes(s.key)).length;
    const byeN = Object.values(st).filter(s => ['bye', 'byeLocked'].includes(s.key)).length;
    assert.equal(head, `In the playoffs in ${inN} of 4 leagues · ${byeN} Week 15 bye${byeN === 1 ? '' : 's'}`);
    const tab = async k => { await page.click(`#myPlayoffs [data-mp-tab="${k}"]`); return page.$$eval('#myPlayoffs .mp-row', els => els.map(e => ({ href: e.getAttribute('href'), text: e.innerText.replace(/\s+/g, ' ').trim() }))); };
    const byes = await tab('bye');
    assert.equal(byes[0].href, 'https://sleeper.com/leagues/L1/matchup');
    assert.match(byes[0].text, new RegExp(`Chicago Bears #${st.L1.seed} seed · bye in Week 15`));
    const playing = await tab('playing');
    assert.deepEqual(playing.map(r => r.href), ['https://sleeper.com/leagues/L2/matchup']);
    assert.match(playing[0].text, new RegExp(`#${st.L2.seed} seed vs Team F1`));
    assert.match((await tab('missed'))[0].text, /\$100 Four Pack .*turned off/);
    const waiting = await tab('wait');
    assert.equal(waiting.length, 1);
    assert.match(waiting[0].text, /Extremely Long League Name.*(Bye locked|In|Alive|Out)/);
    assert.ok((await tapSizes(page, '#myPlayoffs .mp-row, #myPlayoffs [data-mp-tab], #missedNote button')).every(x => x.h >= 44), 'tap targets ≥ 44px');
    if (shots) await page.screenshot({ path: path.join(shots, 'po-leagues.png'), fullPage: true });
    await noOverflow(page, 'Leagues');

    // "Turn back on" keeps it on until the next load…
    await page.click('#missedNote [data-missed-note="on"]');
    assert.ok((await sel()).includes('L3'));
    assert.equal(await page.isVisible('#missedNote'), false);
    await page.evaluate(() => runRaceAll());   // an odds update doesn't turn it back off
    await page.waitForFunction(() => !raceRunning, null, { timeout: 60000 });
    assert.ok((await sel()).includes('L3'));
    // …and every load turns it off again
    await page.click('#abReload');
    await page.waitForFunction(() => !selectedLeagueIds.has('L3'), null, { timeout: 60000 });
    await loaded(page);
    assert.equal(await page.isVisible('#missedNote'), true);
    // A full reopen of the app does too
    await page.reload();
    await loaded(page);
    assert.ok(!(await sel()).includes('L3'));
    assert.equal(await page.isVisible('#missedNote'), true);

    // Setting: switching it off brings the leagues back and keeps them on
    await page.evaluate(() => showHQTab('settings', true));
    await page.waitForSelector('#autoOutToggle');
    assert.equal(await page.isChecked('#autoOutToggle'), true);
    await page.click('#autoOutToggle');
    assert.ok((await sel()).includes('L3'));
    await page.click('#abReload');
    await page.waitForTimeout(300);
    await loaded(page);
    assert.ok((await sel()).includes('L3'));
    await noOverflow(page, 'Settings');
    await page.evaluate(() => showHQTab('settings', true));
    await page.click('#autoOutToggle');
    assert.ok(!(await sel()).includes('L3'));

    // Playoff filter chips: one scrollable row
    await page.evaluate(() => { showHQTab('lineups', true); setLeaguesView('leagues'); });
    await page.waitForSelector('#lgFilters .po-chips [data-po-chip="bye"]');
    const chipRow = await page.$eval('#lgFilters .po-chips', el => ({ h: el.getBoundingClientRect().height, wrap: getComputedStyle(el).flexWrap, ox: getComputedStyle(el).overflowX }));
    assert.equal(chipRow.wrap, 'nowrap'); assert.equal(chipRow.ox, 'auto'); assert.ok(chipRow.h < 70, 'chips stay on one line');
    assert.ok((await tapSizes(page, '#lgFilters .po-chips button')).every(x => x.h >= 44));
    assert.deepEqual(await page.$$eval('#lgFilters .po-chips button', els => els.map(e => e.textContent.replace(/\s*\d+$/, '').trim())), ['Any', 'In playoffs', 'Week 15 bye', 'Playing Week 15', 'Still alive']);
    const rows = () => page.$$eval('#board .lg-row', els => els.map(e => e.dataset.leagueRow).sort());
    const match = chip => page.evaluate(c => playoffStatuses().filter(x => playoffChipMatch(x.s, c) && selectedLeagueIds.has(x.lg.league_id)).map(x => x.lg.league_id).sort(), chip);
    for (const chip of ['in', 'bye', 'playing', 'alive']) {
      await page.click(`#lgFilters [data-po-chip="${chip}"]`);
      assert.deepEqual(await rows(), await match(chip), chip);
    }
    await page.click('#lgFilters [data-po-chip="bye"]');
    assert.ok((await rows()).includes('L1'));
    assert.ok(!(await rows()).includes('L2'));
    // "Show only these" turns on just the matching leagues
    await page.click('#lgFilters [data-po-only]');
    assert.deepEqual(await sel(), await page.evaluate(() => playoffStatuses().filter(x => playoffChipMatch(x.s, 'bye')).map(x => x.lg.league_id).sort()));
    await page.click('#lgFilters [data-po-chip="any"]');
    await page.evaluate(() => document.getElementById('lpAll').click());

    // Lineups: Hurt Live (ARI, game on) is never flagged or badged; Hurt Later (DEN, not started) is
    const reasons = await page.evaluate(() => leagueActionReasons('L2').map(r => r.text).join(' | '));
    assert.match(reasons, /Hurt Later is Out/);
    assert.doesNotMatch(reasons, /Hurt Live/);
    await page.click('#board .lg-row[data-league-row="L2"]');
    await page.waitForSelector('#lgBody .lgd-played');
    const secs = await page.$$eval('#lgBody .lgd-sec span', els => els.map(e => e.textContent));
    const counts = await page.evaluate(() => { const ps = leagueState.L2.players.filter(p => p.starting); return { all: ps.length, left: ps.filter(p => !isLockedTeam(p.team)).length, played: leagueState.L2.players.filter(p => isLockedTeam(p.team)).length }; });
    assert.ok(secs.includes(`Starters left to play (${counts.left} of ${counts.all})`), secs.join(','));
    assert.equal(await page.$eval('#lgBody .lgd-played', d => d.open), false, 'folded by default');
    assert.match(await page.textContent('#lgBody .lgd-played > summary'), new RegExp(`Already played or playing \\(${counts.played}\\)\\s*[\\d.]+ pts from starters`));
    const live = await page.$eval('#lgBody .lgd-played', d => [...d.querySelectorAll('.pr')].find(r => /Hurt Live/.test(r.textContent)).outerHTML);
    assert.doesNotMatch(live, /pr-badge/);
    const later = await page.$$eval('#lgBody > .pr', els => els.find(r => /Hurt Later/.test(r.textContent)).outerHTML);
    assert.match(later, /pr-badge bad">OUT</);
    await page.click('#lgBody .lgd-played > summary');
    if (shots) await page.screenshot({ path: path.join(shots, 'po-league.png'), fullPage: true });
    await noOverflow(page, 'League page');
    await page.click('#lgBack');

    // Playoff race view: "Your playoffs" first, cards instead of the wide table
    await page.click('#lgSwitch [data-lgview="race"]');
    await page.waitForSelector('#raceCards .rc-card');
    const order = await page.$$eval('#panel-lineups > *', els => els.filter(e => e.offsetParent).map(e => e.id || e.className));
    assert.ok(order.indexOf('myPlayoffs') >= 0 && order.indexOf('myPlayoffs') < order.indexOf('raceWrap'), order.join(','));
    assert.equal(await page.isVisible('#raceTable'), false);
    const nameCss = await page.$eval('#raceCards .rc-card[data-open-league="L4"] .rc-name', e => { const c = getComputedStyle(e); return [c.textOverflow, c.whiteSpace, e.scrollWidth > e.clientWidth]; });
    assert.deepEqual(nameCss, ['ellipsis', 'nowrap', true], 'long league names end in …');
    if (shots) await page.screenshot({ path: path.join(shots, 'po-race.png'), fullPage: true });
    await noOverflow(page, 'Playoff race');

    // Game Day and Finances still fit
    await page.evaluate(() => showHQTab('gameday', true)); await page.waitForTimeout(300);
    await noOverflow(page, 'Game Day');
    await page.evaluate(() => showHQTab('finances', true)); await page.waitForTimeout(300);
    await noOverflow(page, 'Finances');

    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
