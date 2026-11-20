// Loads the <script id="fhqPure"> block straight out of index.html, so the tests check the exact
// code the app (and its background worker) runs.
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/<script id="fhqPure">([\s\S]*?)<\/script>/);
if (!m) throw new Error('fhqPure block not found in index.html');
const names = [...m[1].matchAll(/^(?:function|const)\s+([A-Za-z_$][\w$]*)/gm)].map(x => x[1]);
// eslint-disable-next-line no-new-func
module.exports = new Function(`${m[1]}\nreturn { ${names.join(', ')} };`)();
