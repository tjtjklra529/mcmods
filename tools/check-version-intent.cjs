// Run node tools/check-version-intent.cjs [site root] on an already built site.
// This only evaluates the local catalog search. No downloads or remote requests.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const code = read('assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const files = projects.flatMap(p => p.files);
const byUrl = new Map(files.map(f => [f.downloadUrl, f]));
const games = new Set(files.flatMap(f => f.gameVersions));
// These genuine Cinder release numbers are also old Minecraft games. The bare
// term denotes a mod release. "Minecraft" or "MC" denotes the actual game.
const overlap = ['1.2.1', '1.2.2'];
const metrics = {games:games.size, pages:0, menuPairs:0, typed:0, shared:0, releases:0, checkedDownloadLinks:0};

function open(route = '', search = '') {
  const {window:w} = new JSDOM(read(route + 'index.html'), {
    url: 'https://mcmods.esmp.app/' + route + search, runScripts: 'outside-only',
  });
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(code);
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const choices = [...form.elements.game.options].map(o => o.value).filter(Boolean);
  const visible = (el, selector) => [...el.querySelectorAll(selector)].filter(n => !n.closest('[hidden]'));
  function state() {
    assert.deepEqual(errors, [], route);
    const rows = visible(d, '[data-record], [data-file-match], [data-pack-match]');
    return rows.map(el => ({
      row: el.id || el.dataset.fileMatch || el.dataset.id || el.querySelector('h3').textContent,
      links: visible(el, 'a[href]').map(link => link.href),
    }));
  }
  function searchFor(q, game = '', loader = '') {
    for (const [k,v] of Object.entries({q, game, loader})) {
      const field = form.elements.namedItem(k);
      if (!field && !v) continue;
      assert(field, route + ' ' + k);
      field.value = v;
      assert.equal(field.value, v);
    }
    form.elements.q.dispatchEvent(new w.Event('input', {bubbles:true}));
    return state();
  }
  return {choices, state, searchFor, saved: () => w.location.search, close: () => w.close()};
}
function primaryIds(state) {
  return state.flatMap(r => r.links.map(href => byUrl.get(href)).filter(f => f?.role === 'Primary').map(f => f.id));
}
function compare(page, game, {route = '', text = '', loader = '', terms, share = false} = {}) {
  const menu = page.searchFor(text, game, loader);
  metrics.menuPairs++;
  const termsToTest = terms || (overlap.includes(game) ? ['Minecraft ' + game, 'MC' + game] : [game]);
  for (const q of termsToTest) {
    const actual = page.searchFor(q);
    const label = route + '?q=' + q;
    assert.deepEqual(actual, menu, label + ' must match game / loader dropdowns');
    metrics.typed++;
    if (share) {
      const reopened = open(route, page.saved());
      assert.deepEqual(reopened.state(), menu, label + ' lost selection on reload');
      reopened.close();
      metrics.shared++;
    }
  }
  return menu;
}

const home = open();
assert.deepEqual(new Set(home.choices), games);
metrics.pages++;
for (const game of home.choices) {
  const results = compare(home, game);
  assert(results.length, 'Empty game menu for ' + game);
  for (const row of results) {
    for (const href of row.links) {
      if (!href.includes('/download/')) continue;
      const file = byUrl.get(href);
      assert(file && file.gameVersions.includes(game), 'Wrong game for ' + href + ' with ' + game);
      metrics.checkedDownloadLinks++;
    }
  }
}
const all = compare(home, '1.21.5', {terms:['1.21.5', 'mc1.21.5', 'Minecraft 1.21.5'], share:true});
assert.deepEqual(primaryIds(all).sort(), [9861689,10227132,9976106].sort());
for (const [text,loader,id] of [['cinder','Fabric',9861689], ['cinder','Paper',10227132],
  ['praseodymium','Fabric',9976106], ['ideas workshop','',null]]) {
  const q = [text, '1.21.5', loader].filter(Boolean).join(' ');
  const menu = compare(home,'1.21.5',{text,loader,terms:[q],share:true});
  assert.deepEqual(primaryIds(menu), id ? [id] : [], q);
}
for (const version of overlap) {
  const cinder = projects.find(p => p.slug === 'cinder-tyrant');
  const expected = cinder.files.filter(f => f.role === 'Primary' && f.name.startsWith('Cinder Tyrant ' + version + ' ')).map(f => f.id);
  assert(expected.length);
  for (const q of ['Cinder ' + version, 'Cinder Tyrant Fabric ' + version]) {
    assert.deepEqual(primaryIds(home.searchFor(q)).sort(), expected.slice().sort(), q);
    metrics.releases++;
  }
  compare(home, version, {loader:'Ornithe Fabric', terms:['Ornithe Fabric ' + version]});
}
for (const source of [false,true]) {
  const id = source ? 10018638 : 10018497;
  for (const q of [String(id), 'IDEAS Workshop 0.0.1.4.8 Fabric 1.21' + (source ? ' source' : ''),
                   'IDEAS Workshop 0.0.1.4.8-port.1.21.5' + (source ? ' source' : '')]) {
    const rows = home.searchFor(q);
    assert.deepEqual(rows.map(r => Number(r.row)), [id], q);
    metrics.releases++;
  }
}
home.close();

for (const route of [...projects.map(p => 'projects/' + p.slug + '/'), 'server-plugins/', 'resource-packs/']) {
  const page = open(route);
  metrics.pages++;
  for (const game of page.choices) compare(page, game, {route});
  if (route === 'projects/ideas-workshop/') {
    for (const q of ['1.21.5','1.21.5 source','Minecraft 1.21.5']) {
      assert.deepEqual(page.searchFor(q), [], route + ' must not show a 1.21 port for ' + q);
    }
  }
  page.close();
}
console.log(JSON.stringify(metrics));
