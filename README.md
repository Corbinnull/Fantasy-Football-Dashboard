# Fantasy HQ

Start/sit command center for all your Sleeper leagues, built as an installable phone app (PWA).

## Files
- `index.html` — the whole app
- `manifest.webmanifest` — app name, icon and full-screen settings
- `sw.js` — lets the app open offline and caches Sleeper's big player list for a day
- `icons/` — home-screen icons

## Put it on your phone
1. Host this folder anywhere that serves plain files over https (GitHub Pages, Netlify, Cloudflare Pages).
2. Open the link in Safari (iPhone) or Chrome (Android).
3. iPhone: Share → **Add to Home Screen**. Android: ⋮ → **Install app**.

The app remembers your Sleeper username and loads your leagues as soon as it opens.

## Tests
`npm test` (or `node --test tests/*.test.js`). No packages needed.
- `tests/pure.test.js` checks the playoff simulator, exact clinch math, magic numbers, bracket reading, the season-over check, playoff filters, injuries and money rules, loaded straight from the `fhqPure` block in `index.html`.
- `tests/smoke.test.js` opens the app in headless Chromium against made-up Sleeper data and visits every screen (skipped if Playwright isn't installed).
- `tests/playoffs.test.js` opens it at phone size (375×812) at playoff time: Sleeper brackets, turning off leagues you're out of on every load, playoff filter chips, players whose game has started, and no sideways scrolling.
- `tests/browser.js` and `tests/fixture.js` are the shared browser helpers and made-up data.
