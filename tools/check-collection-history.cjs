// Check the curated list and deep links to every archived Complete JAR with local jsdom.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const site = 'https://mcmods.esmp.app';
const parent = '/projects/grand-workshop/';
const index = read('projects/grand-workshop/index.html');
const collection = read('collections/index.html');
const filter = read('assets/filter.js');
const guide = read('assets/collection-history.js');
const {builds} = JSON.parse(read('tools/collection-builds.json'));
const workshop = JSON.parse(read('catalog.json')).projects.find(p => p.id === 1700306);
const files = workshop.files.filter(f => f.role === 'Primary' && f.edition === 'Complete');
const visible = d => [...d.querySelectorAll('[data-record]')].filter(row => !row.closest('[hidden]'));
const ids = rows => rows.map(row => Number(row.id.slice(5)));
const matches = (game, loader) => files.filter(f =>
  (!game || f.gameVersions.includes(game)) && (!loader || f.loaders.includes(loader)));
const stats = {current:0, earlier:0, exactRoutes:0, pickerRoutes:0, filters:0, fullHistory:files.length};

function open(url, list = false) {
  const w = new JSDOM(list ? collection : index, {url:new URL(url, site).href, runScripts:'outside-only'}).window;
  w.eval(filter);
  if (list) {
    assert(w.document.querySelector('script[defer][src^="/assets/collection-history.js?v="]'));
    w.eval(guide);
  }
  return w;
}

function checkHistory(w, game, loader) {
  const d = w.document;
  const link = d.querySelector('[data-complete-history]');
  const u = new URL(link.href);
  const expected = matches(game, loader);
  assert.equal(u.pathname, parent);
  assert.equal(u.hash, '#files');
  assert.equal(u.searchParams.get('edition'), 'Complete');
  assert.equal(u.searchParams.get('role'), 'Primary');
  assert.equal(u.searchParams.get('game') || '', game);
  assert.equal(u.searchParams.get('loader') || '', loader);
  assert.equal(link.hidden, !expected.length);
  if (expected.length) {
    assert(link.textContent.includes(String(expected.length)));
    assert(link.textContent.includes(game) && link.textContent.includes(loader));
  }
  stats.filters++;
  return link.href;
}

function checkTarget(url, expected, target) {
  const w = open(url);
  try {
    const rows = visible(w.document);
    assert.deepEqual(ids(rows), expected.map(f => f.id), url);
    if (target) assert.equal(w.location.hash, '#file-' + target);
    for (const [i, row] of rows.entries()) {
      const file = expected[i];
      assert.equal(row.querySelector('a.button').href, file.downloadUrl);
      assert.equal(row.querySelector('.piece-guide a').href, site + '/workshop/?file=' + file.id);
    }
  } finally { w.close(); }
}

async function test() {
  const w = open('/collections/?game=1.21&loader=Quilt#file-10023312', true);
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const exact = checkHistory(w, '1.21', 'Quilt');
  const twin = new URL(exact);
  twin.hash = 'file-10023312';
  checkTarget(twin.href, matches('1.21','Quilt'), 10023312);
  form.reset();
  await new Promise(resolve => w.setTimeout(resolve, 10));
  const all = checkHistory(w, '', '');
  checkTarget(all, files);
  assert.deepEqual(ids(visible(d)), builds.map(b => b.id));
  for (const b of builds) {
    const row = d.getElementById('file-' + b.id);
    const status = b.current === false ? 'Earlier' : 'Current';
    assert.equal(row.querySelector('.kind').textContent, status + ' · #' + b.id);
    assert.equal(row.querySelector('.piece-guide a').href, site + '/workshop/?file=' + b.id);
    const file = files.find(f => f.id === b.id);
    assert.equal(row.querySelector('a.button').href, file.downloadUrl);
    const current = builds.find(x => x.game === b.game && x.loader === b.loader && x.current !== false);
    if (b.current === false) {
      assert.equal(row.querySelector('[data-current-file]').dataset.currentFile, String(current.id));
      stats.earlier++;
    } else {
      assert.equal(current.id, b.id);
      stats.current++;
    }
    stats.pickerRoutes++;
  }
  for (const game of ['', ...new Set(files.flatMap(f => f.gameVersions))]) {
    for (const loader of ['', ...new Set(files.flatMap(f => f.loaders))]) {
      form.elements.game.value = game;
      form.elements.loader.value = loader;
      form.dispatchEvent(new w.Event(stats.filters % 2 ? 'input' : 'change'));
      const href = checkHistory(w, game, loader);
      if (game === '1.21.1' && loader === 'Fabric') checkTarget(href, matches(game, loader));
    }
  }
  w.close();
  for (const f of files) {
    const params = new URLSearchParams({game:f.gameVersions[0],loader:f.loaders[0],edition:'Complete',role:'Primary',q:f.id});
    checkTarget(parent + '?' + params + '#file-' + f.id, [f], f.id);
    stats.exactRoutes++;
  }
  console.log(JSON.stringify(stats));
}
test().catch(error => { console.error(error); process.exitCode = 1; });
