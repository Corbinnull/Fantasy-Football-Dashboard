// Shared helpers for the browser tests: serves the app folder, answers Sleeper and ESPN with the
// made-up data from tests/fixture.js, and opens the app in headless Chromium.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { espn } = require('./fixture');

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
  const week = data.week || 12;
  return url => {
    const u = new URL(url), p = u.pathname.replace(/^\/v1/, '');
    let m;
    if (u.hostname === 'site.api.espn.com') return espn();
    if (u.hostname !== 'api.sleeper.app') return null;
    if (p === '/state/nfl') return { season: '2026', week, display_week: week };
    if (p.startsWith('/projections/')) return [];
    if (p === '/players/nfl') return data.players;
    if ((m = p.match(/^\/user\/([^/]+)$/))) return { user_id: 'u0', username: m[1], display_name: 'blueface37' };
    if (p.match(/^\/user\/u0\/leagues\/nfl\/\d+$/)) return data.leagues;
    if ((m = p.match(/^\/league\/(\w+)\/rosters$/))) return data.rosters[m[1]];
    if ((m = p.match(/^\/league\/(\w+)\/users$/))) return data.users[m[1]];
    if ((m = p.match(/^\/league\/(\w+)\/matchups\/(\d+)$/))) return data.matchups[m[1]][m[2]] || [];
    if ((m = p.match(/^\/league\/(\w+)\/winners_bracket$/))) return (data.brackets || {})[m[1]] || null;
    if (p.match(/^\/league\/\w+\/transactions\/\d+$/)) return [];
    if ((m = p.match(/^\/league\/(\w+)$/))) return data.leagues.find(l => l.league_id === m[1]);
    if (p.match(/^\/players\/nfl\/trending/)) return [];
    return [];
  };
}

// Opens the app with `data`; `storage` is put in localStorage before the page loads (first load only).
async function openApp(data, { viewport = { width: 390, height: 844 }, storage = {} } = {}) {
  const route = sleeperRoutes(data);
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await playwright.chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript(s => {
    try { if (!sessionStorage.getItem('fhq-test-init')) { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); sessionStorage.setItem('fhq-test-init', '1'); } } catch (_) {}
  }, { 'fantasy-hq-username-v1': 'blueface37', ...storage });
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
  const close = async () => { await browser.close(); srv.close(); };
  return { page, errors, close, base };
}

// Anything sticking out past the right edge of the screen, outside a box that scrolls sideways on purpose.
function overflowCheck(page) {
  return page.evaluate(() => {
    const W = window.innerWidth, bad = [];
    const scrolls = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
    document.querySelectorAll('body *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
      if (r.right > W + 1 && !scrolls(el)) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${[...el.classList].join('.')} right=${Math.round(r.right)}`);
    });
    // Boxes that scroll sideways by accident (only the chip row and the wide-screen table may).
    document.querySelectorAll('body *').forEach(el => {
      const o = getComputedStyle(el).overflowX;
      if ((o === 'auto' || o === 'scroll') && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !el.matches('.po-chips, .race-scroll, .rec-cols'))
        bad.push(`scrolls sideways: ${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${[...el.classList].join('.')} ${el.scrollWidth}>${el.clientWidth}`);
    });
    return { scrollWidth: document.documentElement.scrollWidth, W, bad: bad.slice(0, 15) };
  });
}

module.exports = { playwright, serve, sleeperRoutes, openApp, overflowCheck };
