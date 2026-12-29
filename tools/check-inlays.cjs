// Verify the optional local maker and the two supported player releases. No network or player files.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const site = 'https://mcmods.esmp.app', slug = 'more-ores-more-fun';
const route = '/projects/' + slug + '/', projectURL = site + route;
const guide = 'https://wiki.mcmods.esmp.app/mods/' + slug + '/';
const project = JSON.parse(read('catalog.json')).projects.find(p => p.slug === slug);
assert.equal(project.id, 1699926);
const pins = JSON.parse(read('tools/expedition-files.json'));
const players = { Fabric: 8909876, Quilt: 10003144 };
const errors = [], events = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
const w = new JSDOM(read(route.slice(1) + 'index.html'), {
  url: projectURL, runScripts: 'outside-only', virtualConsole: events
}).window;
const doc = w.document;
const dialog = doc.querySelector('#download-picker');
dialog.showModal = () => { dialog.open = true; };
dialog.close = () => { dialog.open = false; };
w.open = w.fetch = () => assert.fail('Unexpected request');
function link(loader) {
  const links = [...doc.querySelectorAll('a[href="/inlays/"]')];
  assert.equal(links.length, 1);
  const a = links[0];
  assert.equal(a.textContent, 'Make an ore pack');
  assert(a.closest('.project-head .action-set'));
  assert(!a.closest('[hidden], [inert], [aria-hidden=true], dialog, details, [download]'));
  assert.match(a.parentElement.textContent, /optional client tool for Fabric or Quilt 1\.20\.1 only/i);
  const setup = loader ? 'game=1.20.1&loader=' + loader + '&mods=' + slug + '#downloads' : 'mods=' + slug;
  assert.equal(doc.querySelector('.project-head [data-installer]').href, site + '/install/?' + setup);
  const mining = loader ? '?mc=1.20.1&loader=' + loader + '&mining=' + players[loader] : '';
  assert.equal(doc.querySelector('.project-head a[href^="https://wiki."]').href, guide + mining);
}
link();
for (const tag of doc.querySelectorAll('script[src]')) {
  const name = new URL(tag.src).pathname.slice(1);
  if (/^assets\/(release-index|share-file|picker|filter)\.js$/.test(name)) w.eval(read(name));
}
const choices = JSON.parse(doc.querySelector('#download-options').textContent)[slug];
const page = read('inlays/index.html');
const maker = new JSDOM(page, { url: site + '/inlays/' });
const d = maker.window.document;
assert.equal(d.querySelector('main h1').textContent.trim(), 'Make an ore pack');
assert.match(d.querySelector('main').textContent, /Fabric\s+&\s+Quilt\s+1\.20\.1/);
assert.match(d.querySelector('main').textContent, /experimental client tool/i);
assert(d.querySelector('input[type="file"]'));
assert(d.querySelector('button#make:disabled'));
const targets = [...d.querySelectorAll('main a[href]')].map(a => a.href);
assert(targets.includes(projectURL) && targets.includes(guide));
for (const [loader, id] of Object.entries(players)) {
  assert.equal(pins[id].project, project.id);
  assert.equal(pins[id].role, 'Primary');
  assert.deepEqual(pins[id].loaders, [loader]);
  assert.deepEqual(pins[id].games, ['1.20.1']);
  const file = project.files.find(f => f.id === id);
  assert.equal(file.downloadUrl, project.projectUrl + '/download/' + id);
  assert(targets.includes(project.projectUrl + '/files/' + id));
  assert(choices.choices.some(([game, platform, , file]) =>
    game === '1.20.1' && platform === loader && file === id));
  assert(choices.files[id].optional.some(([, url]) => url === project.projectUrl + '/download/10009611'));
  w.history.replaceState({}, '', route + '?q=' + id + '#file-' + id);
  w.dispatchEvent(new w.Event('popstate'));
  link(loader);
  doc.querySelector('.project-head .pick-open').click();
  assert(dialog.open);
  assert.equal(doc.querySelector('#pick-loader').value, loader);
  assert.equal(doc.querySelector('#pick-version').textContent, '1.20.1');
  assert.equal(doc.querySelector('#pick-one').href, file.downloadUrl);
  assert(doc.querySelector('#pick-both').hidden);
  dialog.close();
}
assert.deepEqual(errors, []);
w.close();

// Require an offline page. External links for explicit navigation are fine.
assert(!d.querySelector('script[src], link[rel="stylesheet"], iframe, object, embed, form[action]'));
for (const node of d.querySelectorAll('[src]')) assert.match(node.getAttribute('src'), /^data:/);
const policy = d.head.querySelector('meta[http-equiv="Content-Security-Policy" i]');
assert(policy);
const csp = new Map(policy.content.split(';').filter(s => s.trim()).map(s => {
  const [name, ...values] = s.trim().split(/\s+/);
  return [name, values];
}));
for (const name of ['default-src', 'connect-src', 'object-src', 'form-action', 'base-uri']) {
  assert.deepEqual(csp.get(name), ["'none'"], name);
}
assert.deepEqual(csp.get('font-src'), ['data:']);
assert.deepEqual(csp.get('img-src'), ['data:']);
assert.deepEqual(csp.get('style-src'), ["'unsafe-inline'"]);
assert(!csp.has('script-src-elem'));
const scripts = [...d.querySelectorAll('script:not([type="application/json"])')];
assert(scripts.length);
const expected = [];
for (const tag of scripts) {
  const digest = crypto.createHash('sha256').update(tag.textContent).digest('base64');
  expected.push("'sha256-" + digest + "'");
  assert.doesNotMatch(tag.textContent, /\b(fetch\s*\(|XMLHttpRequest\b|WebSocket\b|sendBeacon\s*\()/);
}
assert.deepEqual(csp.get('script-src').sort(), expected.sort());
assert(policy.compareDocumentPosition(scripts[0]) & maker.window.Node.DOCUMENT_POSITION_FOLLOWING);
maker.window.close();
console.log(JSON.stringify({ route: '/inlays/', players, clientOnly: true, checks: 'static HTML and project jsdom',
  inlineScripts: scripts.length, policy: policy.content, sha256: crypto.createHash('sha256').update(page).digest('hex') }));
